import { isTimedExercise } from "@/lib/exerciseLog";

const WORK_SECONDS = 45;
const REST_SECONDS = 90;

export type DurationEstimate = {
  minutes: number;
  /** timed = summed time_minutes. estimated = sets × work + 90s rest. */
  kind: "timed" | "estimated";
};

type DurationExercise = {
  sets?: number | null;
  reps?: number | null;
  time_minutes?: number | null;
};

/**
 * Honest session length. Never treats the profile's preferred session_minutes
 * as a measured duration.
 */
export function estimateWorkoutDuration(
  exercises: DurationExercise[],
  restSeconds = REST_SECONDS,
): DurationEstimate {
  if (exercises.length === 0) return { minutes: 0, kind: "estimated" };

  const allTimed = exercises.every((exercise) => isTimedExercise(exercise));
  if (allTimed) {
    const minutes = exercises.reduce(
      (sum, exercise) => sum + (exercise.time_minutes ?? 0),
      0,
    );
    return { minutes, kind: "timed" };
  }

  let seconds = 0;
  for (const exercise of exercises) {
    if (isTimedExercise(exercise)) {
      seconds += (exercise.time_minutes ?? 0) * 60;
      continue;
    }
    const sets = Math.max(1, exercise.sets ?? 3);
    seconds += sets * WORK_SECONDS + Math.max(0, sets - 1) * restSeconds;
  }
  return { minutes: Math.max(1, Math.round(seconds / 60)), kind: "estimated" };
}

/**
 * Cut volume so a proposal fits a minute budget. Never adds sets or exercises.
 * Timed sessions are scaled; lifting sessions keep the first compounds and drop accessories.
 */
export function trimExercisesToMinutes<T extends DurationExercise>(
  exercises: T[],
  targetMinutes: number,
): T[] {
  if (exercises.length === 0) return exercises;
  if (!Number.isFinite(targetMinutes) || targetMinutes < 5) return exercises;
  const cap = Math.min(240, Math.round(targetMinutes));
  if (estimateWorkoutDuration(exercises).minutes <= cap) return exercises;

  const allTimed = exercises.every((exercise) => isTimedExercise(exercise));
  if (allTimed) {
    const total = exercises.reduce((sum, exercise) => sum + (exercise.time_minutes ?? 0), 0);
    if (total <= 0) return exercises;
    const scale = cap / total;
    return exercises.map((exercise) => ({
      ...exercise,
      time_minutes: Math.max(3, Math.round((exercise.time_minutes ?? 0) * scale)),
    }));
  }

  let kept = exercises.slice(0, Math.min(3, exercises.length)).map((exercise) => ({
    ...exercise,
    sets: exercise.sets == null ? exercise.sets : Math.max(1, Math.min(exercise.sets, 2)),
  }));
  while (kept.length > 1 && estimateWorkoutDuration(kept).minutes > cap) {
    kept = kept.slice(0, -1);
  }
  return kept;
}

