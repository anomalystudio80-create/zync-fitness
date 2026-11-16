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
