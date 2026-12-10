import { today } from "@/lib/dates";
import type { WorkoutDraft } from "@/services/backendTypes";
import type { DateString, WorkoutWithExercises } from "@/types/database";

import { routineDayMuscleGroups } from "./splits";
import type { CustomRoutine, RoutineDay } from "./types";

/**
 * Which routine day is "today" for an active custom routine.
 * Advances by completed training sessions (same idea as the AI protocol),
 * wrapping across the routine's day count.
 */
export function activeRoutineDay(
  routine: CustomRoutine,
  recent: WorkoutWithExercises[],
  onDate: DateString = today(),
): RoutineDay {
  const completed = completedTrainingCount(recent, onDate);
  const index = routine.days.length > 0 ? completed % routine.days.length : 0;
  return routine.days[index] ?? emptyDay();
}

export function routineDayByNumber(routine: CustomRoutine, dayNumber: number): RoutineDay | null {
  return routine.days.find((day) => day.day === dayNumber) ?? null;
}

export function routineToWorkoutDraft(day: RoutineDay, date: DateString = today()): WorkoutDraft {
  return {
    type: "Workout",
    status: "Pending",
    date,
    exercises: day.exercises.map((exercise) => ({
      exercise_name: exercise.name,
      sets: exercise.sets,
      reps: parseReps(exercise.reps),
      weight_used: exercise.weightKg ?? undefined,
      target_muscles: [...exercise.target_muscles],
    })),
  };
}

export function matchingRoutineDay(
  workout: WorkoutWithExercises,
  routine: CustomRoutine,
): RoutineDay | null {
  if (workout.type !== "Workout") return null;
  const pendingFp = fingerprint(workout.exercises.map((exercise) => exercise.exercise_name));
  if (!pendingFp) return null;
  return (
    routine.days.find(
      (day) => fingerprint(day.exercises.map((exercise) => exercise.name)) === pendingFp,
    ) ?? null
  );
}

export { routineDayMuscleGroups };
export { shouldApplyActiveRoutineToday } from "./applyToday";

function completedTrainingCount(recent: WorkoutWithExercises[], before: DateString): number {
  const dates = new Set<DateString>();
  for (const workout of recent) {
    if (workout.status === "Completed" && workout.type === "Workout" && workout.date < before) {
      dates.add(workout.date);
    }
  }
  return dates.size;
}

function fingerprint(names: readonly string[]): string {
  return names
    .map((name) => name.trim().toLowerCase())
    .filter(Boolean)
    .sort()
    .join("|");
}

function parseReps(reps: string): number {
  const match = /(\d+)/.exec(reps);
  return match ? Number.parseInt(match[1]!, 10) : 8;
}

function emptyDay(): RoutineDay {
  return { id: "empty", day: 1, name: "Día 1", focus: "", exercises: [] };
}
