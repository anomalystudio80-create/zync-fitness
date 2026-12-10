/**
 * Bounds match `workout_exercises` / `workout_sets` checks in
 * `supabase/migrations/0001_init.sql` and `20261210224100_workout_sets.sql`.
 * Weight has no SQL upper bound; 500kg is a sanity cap for the log fields.
 */
export const EXERCISE_LIMITS = {
  sets: { min: 0, max: 30 },
  reps: { min: 0, max: 500 },
  weight: { min: 0, max: 500 },
  time: { min: 0, max: 600 },
  rir: { min: 0, max: 10 },
} as const;

export type ExerciseLog = {
  id: string;
  sets: number | null;
  reps: number | null;
  weight_used: number | null;
  time_minutes: number | null;
};

export function isTimedExercise(exercise: {
  sets?: number | null;
  reps?: number | null;
  time_minutes?: number | null;
}): boolean {
  const hasLift = (exercise.sets ?? 0) > 0 || (exercise.reps ?? 0) > 0;
  return !hasLift && (exercise.time_minutes ?? 0) > 0;
}

export function formatExerciseVolume(exercise: {
  sets?: number | null;
  reps?: number | null;
  weight_used?: number | null;
  time_minutes?: number | null;
}): string {
  const sets = exercise.sets;
  const reps = exercise.reps;
  const weight = exercise.weight_used;
  const minutes = exercise.time_minutes;

  if (sets != null && sets > 0 && reps != null && reps > 0) {
    const load = weight != null ? ` @ ${formatWeight(weight)} kg` : "";
    return `${sets} × ${reps}${load}`;
  }
  if (minutes != null && minutes > 0) return `${minutes} min`;
  if (sets != null && sets > 0) return `${sets} sets`;
  return "—";
}

export function formatWeight(value: number): string {
  if (Number.isInteger(value)) return String(value);
  return String(Math.round(value * 10) / 10);
}

export function clampExerciseValue(
  value: number | null,
  limits: { min: number; max: number },
  precision = 0,
): number | null {
  if (value === null || Number.isNaN(value)) return null;
  const factor = 10 ** precision;
  return Math.round(Math.min(limits.max, Math.max(limits.min, value)) * factor) / factor;
}
