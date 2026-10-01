import type { WorkoutDraft } from "@/services/backendTypes";
import type { WorkoutWithExercises } from "@/types/database";

/**
 * Same day, same lifts. Drops one set from the first exercise that has more
 * than one set. Null when every lift is already a single set.
 */
export function easePendingWorkout(
  workout: WorkoutWithExercises,
): WorkoutDraft | null {
  const index = workout.exercises.findIndex((exercise) => (exercise.sets ?? 0) > 1);
  if (index < 0) return null;

  return {
    type: workout.type,
    status: "Pending",
    date: workout.date,
    exercises: workout.exercises.map((exercise, position) => ({
      exercise_name: exercise.exercise_name,
      sets: position === index ? (exercise.sets ?? 0) - 1 : exercise.sets,
      reps: exercise.reps,
      weight_used: exercise.weight_used,
      time_minutes: exercise.time_minutes,
      target_muscles: exercise.target_muscles,
    })),
  };
}
