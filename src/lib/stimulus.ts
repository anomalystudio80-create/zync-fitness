import { clampFatigue, clampGrowth } from "@/lib/fatigue";
import { resolveIdentity } from "@/lib/muscleIntelligence/identity";
import { PRIMARY_CREDIT, SECONDARY_CREDIT } from "@/lib/muscleIntelligence/credit";
import { isSetType } from "@/lib/muscleIntelligence/evidence";
import type { MuscleGroup } from "@/lib/muscles";
import type { MuscleStatePatch } from "@/services/backendTypes";
import type { MuscleState, WorkoutExercise, WorkoutType } from "@/types/database";

export type StimulusSetRow = {
  workout_exercise_id: string;
  reps?: number | null;
  weight_kg?: number | null;
  set_type?: string | null;
};

/**
 * Turns a finished session into muscle-state patches. Callers must pass
 * *decayed* readings so we add load on top of today's recovered baseline,
 * then persist with a fresh `last_updated`.
 *
 * Acute fatigue still runs when `workout_sets` is empty (summary fallback)
 * so the Body Map does not go blank. Completed-volume accounting lives in
 * Muscle Intelligence and does not use this path.
 */
export function stimulusPatches(
  decayed: MuscleState[],
  workout: { type: WorkoutType; exercises: WorkoutExercise[] },
  setRows: readonly StimulusSetRow[] = [],
): MuscleStatePatch[] {
  const load = accumulateLoad(workout, setRows);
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

function accumulateLoad(
  workout: {
    type: WorkoutType;
    exercises: WorkoutExercise[];
  },
  setRows: readonly StimulusSetRow[],
): Map<MuscleGroup, Load> {
  const byMuscle = new Map<MuscleGroup, Load>();
  const recovery = workout.type === "Active Recovery";
  const setsByExercise = new Map<string, StimulusSetRow[]>();
  for (const row of setRows) {
    const list = setsByExercise.get(row.workout_exercise_id) ?? [];
    list.push(row);
    setsByExercise.set(row.workout_exercise_id, list);
  }

  for (const exercise of workout.exercises) {
    const counted = countableSets(setsByExercise.get(exercise.id) ?? []);
    const view = counted.length > 0 ? withSetVolume(exercise, counted) : exercise;
    if (counted.length === 0 && !hasSummaryVolume(view)) continue;
    const fatigue = recovery ? recoveryFatigue(view) : workoutFatigue(view);
    const growth = recovery ? 0.004 : workoutGrowth(view);
    const identity = resolveIdentity({
      name: exercise.exercise_name,
      storedMuscles: exercise.target_muscles,
      primaryMuscle: exercise.primaryMuscle,
      weightKg: view.weight_used,
    });
    if (!identity.primary) continue;

    addLoad(byMuscle, identity.primary, fatigue * PRIMARY_CREDIT, growth * PRIMARY_CREDIT);
    for (const muscle of identity.secondary) {
      if (muscle === identity.primary) continue;
      addLoad(byMuscle, muscle, fatigue * SECONDARY_CREDIT, growth * SECONDARY_CREDIT);
    }
  }

  return byMuscle;
}

function hasSummaryVolume(exercise: WorkoutExercise): boolean {
  return (exercise.sets ?? 0) > 0 || (exercise.time_minutes ?? 0) > 0;
}

function countableSets(rows: readonly StimulusSetRow[]): StimulusSetRow[] {
  // Acute fatigue may use confirmed working sets when Phase 3 `set_type`
  // is present. Rows without it fall back to the exercise summary (PD-5).
  const typed = rows.filter((row) => isSetType(row.set_type) && row.set_type === "working");
  return typed;
}

function withSetVolume(
  exercise: WorkoutExercise,
  sets: readonly StimulusSetRow[],
): WorkoutExercise {
  const weights = sets
    .map((set) => set.weight_kg)
    .filter((kg): kg is number => kg != null && kg > 0);
  const mean =
    weights.length > 0
      ? weights.reduce((sum, kg) => sum + kg, 0) / weights.length
      : exercise.weight_used;
  return {
    ...exercise,
    sets: sets.length,
    weight_used: mean ?? exercise.weight_used,
  };
}

function addLoad(
  byMuscle: Map<MuscleGroup, Load>,
  muscle: MuscleGroup,
  fatigue: number,
  growth: number,
): void {
  const current = byMuscle.get(muscle) ?? { fatigue: 0, growth: 0 };
  current.fatigue = Math.min(48, current.fatigue + fatigue);
  current.growth = Math.min(0.05, current.growth + growth);
  byMuscle.set(muscle, current);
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
