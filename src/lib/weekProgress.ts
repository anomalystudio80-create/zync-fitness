import { addDays, parseDateString } from "@/lib/calendar";
import { estimateWorkoutDuration } from "@/lib/sessionDuration";
import type { DateString, WorkoutWithExercises } from "@/types/database";

/**
 * Today-tab week card: weekly goal ring (training sessions done / target),
 * calories and active time from completed sessions, and the Mon–Sun circles.
 * Pure (no React Native, no i18n) so it is unit-tested.
 */

export const DEFAULT_WEEKLY_TARGET = 3;
const DEFAULT_WEIGHT_KG = 70;

/** Rough MET values (Compendium of Physical Activities). Shown as an estimate. */
const MET = { strength: 5.0, cardio: 7.0, recovery: 2.8 } as const;

export type WeekDay = {
  date: DateString;
  /** A workout or a checked-in rest day was completed on this date. */
  done: boolean;
  isToday: boolean;
  future: boolean;
};

export type WeekSummary = {
  days: WeekDay[];
  /** Training sessions completed this week (recovery check-ins don't fill the ring). */
  done: number;
  /** Same count without today's session: the ring's value before today's celebration. */
  doneBeforeToday: number;
  target: number;
  kcal: number;
  activeMinutes: number;
  completedToday: boolean;
};

/** Monday of the local week (the design's L M M J V S D strip). */
export function mondayOf(date: DateString): DateString {
  const offset = (parseDateString(date).getDay() + 6) % 7;
  return addDays(date, -offset);
}

export function workoutMinutes(workout: Pick<WorkoutWithExercises, "exercises">): number {
  return estimateWorkoutDuration(workout.exercises).minutes;
}

/** Estimated energy burn: MET × body weight (kg) × hours. */
export function workoutKcal(
  workout: Pick<WorkoutWithExercises, "exercises" | "type">,
  weightKg: number | null | undefined,
): number {
  const minutes = workoutMinutes(workout);
  if (minutes <= 0) return 0;
  const weight =
    typeof weightKg === "number" && Number.isFinite(weightKg) && weightKg > 0
      ? Math.min(250, Math.max(35, weightKg))
      : DEFAULT_WEIGHT_KG;
  const duration = estimateWorkoutDuration(workout.exercises);
  const met =
    workout.type === "Active Recovery" ? MET.recovery : duration.kind === "timed" ? MET.cardio : MET.strength;
  return Math.round((met * weight * minutes) / 60);
}

export function summarizeWeek(input: {
  history: readonly WorkoutWithExercises[];
  todaySession?: WorkoutWithExercises | null;
  today: DateString;
  weeklyTarget?: number | null;
  weightKg?: number | null;
}): WeekSummary {
  const start = mondayOf(input.today);
  const end = addDays(start, 6);
  const byId = new Map<string, WorkoutWithExercises>();
  for (const workout of input.history) byId.set(workout.id, workout);
  if (input.todaySession) byId.set(input.todaySession.id, input.todaySession);

  const completed = [...byId.values()].filter(
    (workout) => workout.status === "Completed" && workout.date >= start && workout.date <= end,
  );
  const training = completed.filter((workout) => workout.type !== "Active Recovery");
  const doneDates = new Set(completed.map((workout) => workout.date));
  const trainingToday = training.filter((workout) => workout.date === input.today).length;

  return {
    days: Array.from({ length: 7 }, (_, index) => {
      const date = addDays(start, index);
      return { date, done: doneDates.has(date), isToday: date === input.today, future: date > input.today };
    }),
    done: training.length,
    doneBeforeToday: training.length - trainingToday,
    target: Math.max(1, Math.round(input.weeklyTarget ?? DEFAULT_WEEKLY_TARGET)),
    kcal: completed.reduce((sum, workout) => sum + workoutKcal(workout, input.weightKg), 0),
    activeMinutes: completed.reduce((sum, workout) => sum + workoutMinutes(workout), 0),
    completedToday: completed.some((workout) => workout.date === input.today),
  };
}

/** Ring fill 0..1. */
export function ringProgress(done: number, target: number): number {
  if (!(target > 0)) return 0;
  return Math.min(1, Math.max(0, done / target));
}

export function splitMinutes(total: number): { hours: number; minutes: number } {
  const safe = Math.max(0, Math.round(total));
  return { hours: Math.floor(safe / 60), minutes: safe % 60 };
}

export type GreetingKey = "morning" | "afternoon" | "evening";

export function greetingFor(hour: number): GreetingKey {
  if (hour >= 5 && hour < 12) return "morning";
  if (hour >= 12 && hour < 19) return "afternoon";
  return "evening";
}

/** Today's first-view celebration runs once per local day, only after a completed check-in. */
export function shouldCelebrate(input: {
  completedToday: boolean;
  today: DateString;
  celebratedOn: DateString | null;
}): boolean {
  return input.completedToday && input.celebratedOn !== input.today;
}
