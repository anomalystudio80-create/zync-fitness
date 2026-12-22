import type { WorkoutExercise, WorkoutWithExercises } from "../src/types/database.ts";

export function workout(
  patch: Partial<WorkoutWithExercises> & { exercises?: WorkoutExercise[] },
): WorkoutWithExercises {
  return {
    id: patch.id ?? "w1",
    user_id: "user-1",
    type: patch.type ?? "Workout",
    status: patch.status ?? "Pending",
    date: patch.date ?? "2026-11-09",
    user_feedback: patch.user_feedback ?? null,
    created_at: patch.created_at ?? "2026-11-09T12:00:00.000Z",
    locked_at: patch.locked_at,
    exercises: patch.exercises ?? [],
  };
}

export function lift(
  patch: Partial<WorkoutExercise> & { exercise_name: string },
): WorkoutExercise {
  return {
    id: patch.id ?? patch.exercise_name,
    workout_id: patch.workout_id ?? "w1",
    exercise_name: patch.exercise_name,
    sets: patch.sets ?? 3,
    reps: patch.reps ?? 8,
    weight_used: patch.weight_used ?? null,
    time_minutes: patch.time_minutes ?? null,
    target_muscles: patch.target_muscles ?? ["chest"],
    position: patch.position ?? 0,
    restSeconds: patch.restSeconds,
    primaryMuscle: patch.primaryMuscle,
  };
}
