import { daysBetween, endOfLocalWeek, startOfLocalWeek } from "@/lib/calendar";
import type { DateString, WorkoutWithExercises } from "@/types/database";

export type StrengthChange = {
  name: string;
  previous: string;
  current: string;
  direction: "up" | "down" | "same";
};

export type SessionRecap = {
  completed: boolean;
  isRecovery: boolean;
  liftCount: number;
  loggedSetCount: number;
  volumeKg: number | null;
  durationMin: number | null;
  durationKind: "timed" | "estimated" | "unknown";
  strength: StrengthChange[];
  nextStep: string;
  nextStepKey: string;
  nextStepParams?: Record<string, string | number>;
  notes: string[];
};

export type WeekRecap = {
  from: DateString;
  to: DateString;
  completedSessions: number;
  trainingSessions: number;
  restSessions: number;
  partialLogs: number;
  strength: StrengthChange[];
  nextStep: string;
  nextStepKey: string;
  nextStepParams?: Record<string, string | number>;
  notes: string[];
};

type RecapExercise = {
  exercise_name: string;
  sets?: number | null;
  reps?: number | null;
  weight_used?: number | null;
  time_minutes?: number | null;
};

/**
 * Local week: Sunday through Saturday, matching the Progress calendar.
 */
export { startOfLocalWeek, endOfLocalWeek } from "@/lib/calendar";

export function recapAfterSession(input: {
  workout: WorkoutWithExercises;
  history: WorkoutWithExercises[];
  nextProtocolTitle?: string | null;
}): SessionRecap {
  const { workout, history } = input;
  const isRecovery = workout.type === "Active Recovery";
  const lifts = workout.exercises;
  const loggedSetCount = lifts.reduce((sum, exercise) => sum + (exercise.sets ?? 0), 0);
  const volumeKg = roundOrNull(
    lifts.reduce((sum, exercise) => sum + liftTonnage(exercise), 0),
  );
  const timed = lifts.reduce((sum, exercise) => sum + (exercise.time_minutes ?? 0), 0);
  const durationMin = timed > 0 ? timed : null;
  const missingWeight = lifts.some(
    (exercise) =>
      (exercise.sets ?? 0) > 0 &&
      (exercise.reps ?? 0) > 0 &&
      (exercise.weight_used == null || exercise.weight_used <= 0),
  );

  const notes: string[] = [];
  if (missingWeight && !isRecovery) {
    notes.push("recap.noteMissingWeight");
  }
  if (durationMin == null && !isRecovery) {
    notes.push("recap.noteNoDuration");
  }

  const strength = isRecovery
    ? []
    : comparableStrength(lifts, priorCompleted(history, workout));

  let nextStep = "This log is a baseline. Next step: open Today and run the next protocol day. No improvement is claimed yet.";
  let nextStepKey = "recap.nextBaseline";
  let nextStepParams: Record<string, string | number> | undefined;
  if (input.nextProtocolTitle) {
    nextStep = `Next protocol day: ${input.nextProtocolTitle}.`;
    nextStepKey = "recap.nextNamed";
    nextStepParams = { title: input.nextProtocolTitle };
  } else if (isRecovery) {
    nextStep = "Rest is logged. Train when the next protocol day is queued.";
    nextStepKey = "recap.nextAfterRest";
  } else if (strength.length > 0) {
    nextStep = "Next session follows the protocol when you open Today.";
    nextStepKey = "recap.nextProtocol";
  }

  return {
    completed: workout.status === "Completed",
    isRecovery,
    liftCount: lifts.length,
    loggedSetCount,
    volumeKg,
    durationMin,
    durationKind: timed > 0 ? "timed" : "unknown",
    strength,
    nextStep,
    nextStepKey,
    nextStepParams,
    notes,
  };
}

export function recapWeek(input: {
  onDate: DateString;
  workouts: WorkoutWithExercises[];
  nextProtocolTitle?: string | null;
}): WeekRecap {
  const from = startOfLocalWeek(input.onDate);
  const to = endOfLocalWeek(input.onDate);
  const inWeek = input.workouts.filter(
    (workout) => workout.date >= from && workout.date <= to,
  );
  const completed = inWeek.filter((workout) => workout.status === "Completed");
  const training = completed.filter((workout) => workout.type === "Workout");
  const rest = completed.filter((workout) => workout.type === "Active Recovery");
  const partialLogs = completed.filter((workout) =>
    workout.exercises.some(
      (exercise) =>
        (exercise.sets ?? 0) > 0 &&
        (exercise.reps ?? 0) > 0 &&
        (exercise.weight_used == null || exercise.weight_used <= 0),
    ),
  ).length;

  const notes: string[] = [];
  if (completed.length === 0) {
    notes.push("recap.noteNoWeekSessions");
  }
  if (training.length < 2) {
    notes.push("recap.noteNeedTwoLifts");
  }

  const strength = compareWeekStrength(training);

  let nextStep = "Log a session on Today. Rest still counts when you check in. This is not an improvement claim.";
  let nextStepKey = "recap.weekStart";
  let nextStepParams: Record<string, string | number> | undefined;
  if (completed.length === 0) {
    nextStepKey = "recap.weekStart";
  } else if (input.nextProtocolTitle) {
    nextStep = `Next step: ${input.nextProtocolTitle} on Today.`;
    nextStepKey = "recap.nextNamed";
    nextStepParams = { title: input.nextProtocolTitle };
  } else if (training.length < 2) {
    nextStep =
      "Need another logged training session before load can be compared. Next step: complete the queued protocol day on Today.";
    nextStepKey = "recap.weekNeedData";
  } else {
    nextStep = "Keep logging the next protocol day. This recap only uses finished sessions.";
    nextStepKey = "recap.weekKeep";
  }

  return {
    from,
    to,
    completedSessions: completed.length,
    trainingSessions: training.length,
    restSessions: rest.length,
    partialLogs,
    strength,
    nextStep,
    nextStepKey,
    nextStepParams,
    notes,
  };
}

function priorCompleted(
  history: WorkoutWithExercises[],
  current: WorkoutWithExercises,
): WorkoutWithExercises[] {
  return history.filter(
    (workout) =>
      workout.id !== current.id &&
      workout.status === "Completed" &&
      workout.date <= current.date,
  );
}

function comparableStrength(
  current: RecapExercise[],
  history: WorkoutWithExercises[],
): StrengthChange[] {
  const changes: StrengthChange[] = [];
  for (const exercise of current) {
    if ((exercise.weight_used ?? 0) <= 0 || (exercise.reps ?? 0) <= 0) continue;
    const previous = lastSameLift(history, exercise.exercise_name);
    if (!previous || (previous.weight_used ?? 0) <= 0 || (previous.reps ?? 0) <= 0) {
      continue;
    }
    changes.push(describeChange(exercise.exercise_name, previous, exercise));
  }
  return changes;
}

function compareWeekStrength(sessions: WorkoutWithExercises[]): StrengthChange[] {
  const byName = new Map<string, RecapExercise[]>();
  const chronological = [...sessions].sort((a, b) => a.date.localeCompare(b.date));
  for (const workout of chronological) {
    for (const exercise of workout.exercises) {
      const key = exercise.exercise_name.trim().toLowerCase();
      if (!key) continue;
      const list = byName.get(key) ?? [];
      list.push(exercise);
      byName.set(key, list);
    }
  }
  const changes: StrengthChange[] = [];
  for (const [name, rows] of byName) {
    const usable = rows.filter(
      (row) => (row.weight_used ?? 0) > 0 && (row.reps ?? 0) > 0,
    );
    if (usable.length < 2) continue;
    const first = usable[0]!;
    const last = usable[usable.length - 1]!;
    if (first === last) continue;
    changes.push(describeChange(rows[0]?.exercise_name ?? name, first, last));
  }
  return changes;
}

function lastSameLift(
  history: WorkoutWithExercises[],
  name: string,
): RecapExercise | null {
  const needle = name.trim().toLowerCase();
  const ordered = [...history].sort((a, b) => b.date.localeCompare(a.date));
  for (const workout of ordered) {
    const match = workout.exercises.find(
      (exercise) => exercise.exercise_name.trim().toLowerCase() === needle,
    );
    if (match && (match.weight_used ?? 0) > 0) return match;
  }
  return null;
}

function describeChange(
  name: string,
  previous: RecapExercise,
  current: RecapExercise,
): StrengthChange {
  const prevScore = (previous.weight_used ?? 0) * (previous.reps ?? 0);
  const nextScore = (current.weight_used ?? 0) * (current.reps ?? 0);
  const direction: StrengthChange["direction"] =
    nextScore > prevScore ? "up" : nextScore < prevScore ? "down" : "same";
  return {
    name,
    previous: formatLift(previous),
    current: formatLift(current),
    direction,
  };
}

function formatLift(exercise: RecapExercise): string {
  const sets = exercise.sets;
  const reps = exercise.reps;
  const weight = exercise.weight_used;
  if (sets && reps && weight != null) return `${sets}×${reps} @ ${weight} kg`;
  if (reps && weight != null) return `${reps} @ ${weight} kg`;
  if (exercise.time_minutes) return `${exercise.time_minutes} min`;
  return "logged";
}

function liftTonnage(exercise: RecapExercise): number {
  const sets = exercise.sets ?? 0;
  const reps = exercise.reps ?? 0;
  const weight = exercise.weight_used;
  if (sets <= 0 || reps <= 0 || weight == null || weight <= 0) return 0;
  return sets * reps * weight;
}

function roundOrNull(value: number): number | null {
  if (!Number.isFinite(value) || value <= 0) return null;
  return Math.round(value);
}

export function daysSinceLastCompleted(
  workouts: WorkoutWithExercises[],
  onDate: DateString,
): number | null {
  const dates = workouts
    .filter((workout) => workout.status === "Completed" && workout.date <= onDate)
    .map((workout) => workout.date)
    .sort();
  const last = dates[dates.length - 1];
  if (!last) return null;
  return daysBetween(last, onDate);
}
