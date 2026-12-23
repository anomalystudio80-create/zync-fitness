import { today } from "@/lib/dates";
import { restSecondsFromRoutineDay } from "@/lib/workoutRunner";
import type { WorkoutDraft } from "@/services/backendTypes";
import type { DateString, WorkoutWithExercises } from "@/types/database";

import { defaultDayName } from "./crud";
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
      target_muscles: exercise.primaryMuscle
        ? [exercise.primaryMuscle, ...exercise.target_muscles.filter((muscle) => muscle !== exercise.primaryMuscle)]
        : [...exercise.target_muscles],
      ...(exercise.primaryMuscle ? { primaryMuscle: exercise.primaryMuscle } : {}),
    })),
  };
}

export function matchingRoutineDay(
  workout: WorkoutWithExercises,
  routine: CustomRoutine,
): RoutineDay | null {
  if (workout.type !== "Workout") return null;
  return routine.days.find((day) => pendingMatchesRoutineDay(workout, day)) ?? null;
}

/**
 * Ordered plan match (names + sets + parsed reps). Used to decide whether
 * Today's pending row is already the saved routine day — name-only matching
 * would miss set/rep edits and keep a stale pre-workout card.
 */
export function pendingMatchesRoutineDay(
  workout: Pick<WorkoutWithExercises, "type" | "exercises"> | null | undefined,
  day: RoutineDay,
): boolean {
  if (!workout || workout.type !== "Workout") return false;
  const planned = day.exercises.filter((exercise) => exercise.name.trim());
  const actual = workout.exercises.filter((exercise) => exercise.exercise_name.trim());
  if (planned.length === 0 || planned.length !== actual.length) return false;
  return planned.every((exercise, index) => {
    const row = actual[index];
    if (!row) return false;
    if (exercise.name.trim().toLowerCase() !== row.exercise_name.trim().toLowerCase()) return false;
    if (row.sets != null && row.sets !== exercise.sets) return false;
    if (row.reps != null && row.reps !== parseReps(exercise.reps)) return false;
    return true;
  });
}

/**
 * Which routine day should replace a stale pending workout.
 * Prefer the day the pending row already mapped to (keep the athlete's chip),
 * else the selected day, else the auto-advanced slot.
 */
export function routineDayForPendingSync(
  routine: CustomRoutine,
  pending: WorkoutWithExercises | null,
  selectedDayNumber: number,
  recent: WorkoutWithExercises[],
): RoutineDay {
  const match = pending ? matchingRoutineDay(pending, routine) : null;
  if (match) return routineDayByNumber(routine, match.day) ?? match;
  return routineDayByNumber(routine, selectedDayNumber) ?? activeRoutineDay(routine, recent);
}

/**
 * Title for Today / pre-workout when a custom routine drives the board.
 * Never falls through to the AI protocol name — that's how a stale pending
 * row showed "Empuje · fuerza" after the athlete saved Pecho + espalda.
 */
export function customSessionTitle(
  workout: WorkoutWithExercises | null,
  routine: CustomRoutine,
  selectedDayNumber: number,
  recent: WorkoutWithExercises[],
): string {
  if (workout?.type === "Workout") {
    const match = matchingRoutineDay(workout, routine);
    if (match) return match.name;
  }
  return routineDayForPendingSync(routine, workout, selectedDayNumber, recent).name;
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

function parseReps(reps: string): number {
  const match = /(\d+)/.exec(reps);
  return match ? Number.parseInt(match[1]!, 10) : 8;
}

function emptyDay(): RoutineDay {
  return { id: "empty", day: 1, name: defaultDayName(1), focus: "", exercises: [] };
}

/**
 * Stamp each pending lift with the active routine day's restSeconds so the
 * player / RestTimer can honor per-exercise rest without a DB column.
 */
export function overlayRoutineRestSeconds(
  workout: WorkoutWithExercises,
  routine: CustomRoutine | null,
): WorkoutWithExercises {
  if (!routine) return workout;
  const day = matchingRoutineDay(workout, routine);
  if (!day) return workout;
  return {
    ...workout,
    exercises: workout.exercises.map((exercise, index) => {
      const planned = day.exercises[index];
      const named =
        planned && planned.name.trim().toLowerCase() === exercise.exercise_name.trim().toLowerCase()
          ? planned
          : day.exercises.find(
              (row) => row.name.trim().toLowerCase() === exercise.exercise_name.trim().toLowerCase(),
            );
      return {
        ...exercise,
        restSeconds: restSecondsFromRoutineDay(exercise.exercise_name, day, index),
        primaryMuscle: named?.primaryMuscle ?? exercise.primaryMuscle ?? null,
      };
    }),
  };
}
