import { resolveIdentity } from "@/lib/muscleIntelligence/identity";
import { muscleLabel, type MuscleGroup } from "@/lib/muscles";
import type { WorkoutWithExercises } from "@/types/database";

export type MuscleVolume = {
  muscle: MuscleGroup;
  label: string;
  sets: number;
  /** sets × reps × kg, only where weight was logged. */
  loadKg: number;
};

/** Sets logged against each muscle on completed sessions. */
export function volumeByMuscle(
  workouts: WorkoutWithExercises[],
): MuscleVolume[] {
  const tally = new Map<MuscleGroup, { sets: number; loadKg: number }>();

  for (const workout of workouts) {
    if (workout.status !== "Completed") continue;
    for (const exercise of workout.exercises) {
      const sets = exercise.sets ?? 1;
      const loadKg = exerciseTonnage(exercise);
      const identity = resolveIdentity({
        name: exercise.exercise_name,
        storedMuscles: exercise.target_muscles,
        primaryMuscle: exercise.primaryMuscle,
        weightKg: exercise.weight_used,
      });
      const tagged = identity.primary
        ? [identity.primary, ...identity.secondary]
        : exercise.target_muscles;
      for (const muscle of tagged) {
        const current = tally.get(muscle) ?? { sets: 0, loadKg: 0 };
        current.sets += sets;
        current.loadKg += loadKg;
        tally.set(muscle, current);
      }
    }
  }

  return [...tally.entries()]
    .map(([muscle, entry]) => ({
      muscle,
      label: muscleLabel(muscle),
      sets: entry.sets,
      loadKg: entry.loadKg,
    }))
    .sort((a, b) => b.sets - a.sets);
}

/** Volume-load for a single movement. Zero when sets, reps, or kg are missing. */
export function exerciseTonnage(exercise: {
  sets?: number | null;
  reps?: number | null;
  weight_used?: number | null;
}): number {
  const sets = exercise.sets ?? 0;
  const reps = exercise.reps ?? 0;
  const weight = exercise.weight_used;
  if (sets <= 0 || reps <= 0 || weight == null || weight <= 0) return 0;
  return sets * reps * weight;
}

export function formatLoadKg(value: number): string {
  if (value <= 0) return "";
  const rounded = Math.round(value);
  if (rounded >= 1000) {
    return `${(rounded / 1000).toFixed(rounded >= 10_000 ? 0 : 1).replace(/\.0$/, "")}k kg`;
  }
  return `${rounded} kg`;
}

export function indexByDate(
  workouts: WorkoutWithExercises[],
): Map<string, WorkoutWithExercises> {
  const byDate = new Map<string, WorkoutWithExercises>();
  for (const workout of workouts) {
    const current = byDate.get(workout.date);
    if (!current) {
      byDate.set(workout.date, workout);
      continue;
    }
    if (current.status !== "Completed" && workout.status === "Completed") {
      byDate.set(workout.date, workout);
    }
  }
  return byDate;
}
