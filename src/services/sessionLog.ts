import { today } from "@/lib/dates";
import type { ExerciseLog } from "@/lib/exerciseLog";
import { persistLoggedExercises } from "@/lib/persistWorkoutLogs";
import { stimulusPatches } from "@/lib/stimulus";
import {
  fetchFatigueSnapshot,
  fetchMuscleStates,
  fetchRecentWorkouts,
  insertWorkoutSets,
  patchMuscleStates,
  recordStreakCheckin,
  updateExercise,
  updateWorkout,
  type FatigueSnapshot,
} from "@/services/database";
import type { StreakResult } from "@/services/backendTypes";
import type { WorkoutSetDraft, WorkoutWithExercises } from "@/types/database";

export const SESSION_HISTORY_LIMIT = 20;

export type LoggedSession = {
  workout: WorkoutWithExercises;
  streak: StreakResult;
  snapshot: FatigueSnapshot;
  /** Persisted history after this write — Progress reads this, not a stale fetch. */
  history: WorkoutWithExercises[];
};

/**
 * Shared finish path for a training session *and* an active-recovery check-in.
 * Writes the per-exercise summary first (stimulus reads the in-memory exercises),
 * then confirmed sets via `confirm_workout_sets`. A failed confirm throws —
 * the workout stays Pending so the athlete can retry. Only then mark Completed,
 * patch fatigue, and re-read heatmap + history so Flex Card / Progress never
 * paint a pre-commit snapshot.
 */
export async function finishSession(
  userId: string,
  workout: WorkoutWithExercises,
  logs: ExerciseLog[] = [],
  feedback: string | null = null,
  setRows: WorkoutSetDraft[] = [],
): Promise<LoggedSession> {
  const alreadyDone = workout.status === "Completed";
  const exercises = alreadyDone
    ? workout.exercises
    : await persistLogs(workout, logs, setRows.length ? setRows : []);
  const resolved = {
    ...workout,
    exercises,
    user_feedback: feedback ?? workout.user_feedback,
  };

  if (!alreadyDone) {
    await updateWorkout(workout.id, {
      status: "Completed",
      user_feedback: resolved.user_feedback,
    });
    const decayed = await fetchMuscleStates(userId);
    const patches = stimulusPatches(decayed, resolved, setRows);
    if (patches.length > 0) {
      await patchMuscleStates(userId, patches);
    }
  }

  const streak = await recordStreakCheckin(userId, today());
  const [snapshot, history] = await Promise.all([
    fetchFatigueSnapshot(userId),
    fetchRecentWorkouts(userId, SESSION_HISTORY_LIMIT),
  ]);

  return {
    workout: { ...resolved, status: "Completed" },
    streak,
    snapshot,
    history,
  };
}

async function persistLogs(
  workout: WorkoutWithExercises,
  logs: ExerciseLog[],
  setRows: WorkoutSetDraft[],
): Promise<WorkoutWithExercises["exercises"]> {
  if (logs.length === 0) return workout.exercises;

  const updated = await persistLoggedExercises(logs, setRows, {
    writeSummary: (log) =>
      updateExercise(log.id, {
        sets: log.sets,
        reps: log.reps,
        weight_used: log.weight_used,
        time_minutes: log.time_minutes,
      }),
    writeSets: (rows) => insertWorkoutSets(workout.user_id, workout.id, rows),
  });
  const byId = new Map(updated.map((exercise) => [exercise.id, exercise]));
  return workout.exercises.map((exercise) => byId.get(exercise.id) ?? exercise);
}
