import { clampFatigue, clampGrowth } from "@/lib/fatigue";
import type { MuscleGroup } from "@/lib/muscles";
import type { MuscleStatePatch } from "@/services/backendTypes";
import type { MuscleState, WorkoutExercise, WorkoutType } from "@/types/database";

/**
 * Turns a finished session into muscle-state patches. Callers must pass
 * *decayed* readings so we add load on top of today's recovered baseline,
 * then persist with a fresh `last_updated`.
 */
export function stimulusPatches(
  decayed: MuscleState[],
  workout: { type: WorkoutType; exercises: WorkoutExercise[] },
): MuscleStatePatch[] {
  const load = accumulateLoad(workout);
  if (load.size === 0) return [];

  const byMuscle = new Map(
    decayed.map((state) => [state.muscle_group, state]),
  );

  const patches: MuscleStatePatch[] = [];
  for (const [muscle, delta] of load) {
    const current = byMuscle.get(muscle);
    patches.push({
      muscle_group: muscle,
      fatigue_level: clampFatigue((current?.fatigue_level ?? 0) + delta.fatigue),
      growth_level: clampGrowth((current?.growth_level ?? 1) + delta.growth),
    });
  }
  return patches;
}

type Load = { fatigue: number; growth: number };

function accumulateLoad(workout: {
  type: WorkoutType;
  exercises: WorkoutExercise[];
}): Map<MuscleGroup, Load> {
  const byMuscle = new Map<MuscleGroup, Load>();
  const recovery = workout.type === "Active Recovery";

  for (const exercise of workout.exercises) {
    const fatigue = recovery ? recoveryFatigue(exercise) : workoutFatigue(exercise);
    const growth = recovery ? 0.004 : workoutGrowth(exercise);

    for (const muscle of exercise.target_muscles) {
      const current = byMuscle.get(muscle) ?? { fatigue: 0, growth: 0 };
      current.fatigue = Math.min(48, current.fatigue + fatigue);
      current.growth = Math.min(0.05, current.growth + growth);
      byMuscle.set(muscle, current);
    }
  }

  return byMuscle;
}

function workoutFatigue(exercise: WorkoutExercise): number {
  const sets = exercise.sets ?? 0;
  const factor = loadFactor(exercise.weight_used);
  if (sets > 0) return (8 + sets * 6) * factor;
  if (exercise.time_minutes) return Math.min(28, 8 + exercise.time_minutes * 0.7);
  return 12;
}

function workoutGrowth(exercise: WorkoutExercise): number {
  const sets = exercise.sets ?? 0;
  const factor = loadFactor(exercise.weight_used);
  if (sets > 0) return 0.006 * sets * factor;
  return 0.008;
}

/**
 * Empty or bodyweight work stays at 1.0. Load is judged against 40 kg so a
 * typical hypertrophy set sits near the old set-only numbers, heavy work cooks
 * more, and the factor cannot explode the heatmap caps.
 */
function loadFactor(weightKg: number | null | undefined): number {
  if (weightKg == null || weightKg <= 0) return 1;
  return Math.min(1.55, Math.max(0.75, weightKg / 40));
}

function recoveryFatigue(exercise: WorkoutExercise): number {
  const minutes = exercise.time_minutes ?? 8;
  return Math.min(12, 4 + minutes * 0.12);
}
