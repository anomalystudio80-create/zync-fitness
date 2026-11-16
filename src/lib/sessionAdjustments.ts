import { addDays } from "@/lib/calendar";
import { estimateWorkoutDuration } from "@/lib/sessionDuration";
import { pickSwapLift, liftFitsEquipment, type SwapGear } from "@/lib/liftSwaps";
import type { MuscleGroup } from "@/lib/muscles";
import type { ExerciseDraft, WorkoutDraft } from "@/services/backendTypes";
import type {
  DateString,
  Equipment,
  WorkoutWithExercises,
} from "@/types/database";

export type AdjustmentKind = "shorten" | "missed-reschedule" | "swap-equipment";

/** Two-date write for a missed session. Yesterday is skipped, never completed. */
export type MissedYesterdayPlan = {
  yesterdayDate: DateString;
  yesterdayId: string | null;
  yesterdayDraft: WorkoutDraft;
  todayDraft: WorkoutDraft | null;
};

export type AdjustmentPreview =
  | {
      ok: true;
      kind: "shorten" | "swap-equipment";
      draft: WorkoutDraft;
      summary: string;
      summaryKey: string;
      summaryParams?: Record<string, string | number>;
    }
  | {
      ok: true;
      kind: "missed-reschedule";
      draft: WorkoutDraft;
      plan: MissedYesterdayPlan;
      summary: string;
      summaryKey: string;
      summaryParams?: Record<string, string | number>;
    }
  | {
      ok: false;
      kind: AdjustmentKind;
      reason: string;
      reasonKey: string;
      reasonParams?: Record<string, string | number>;
    };

const TARGET_MINUTES = 20;

/** Drop accessories and extra sets so the pending session fits ~20 minutes. Never adds load. */
export function previewShortSession(
  workout: WorkoutWithExercises | null,
  targetMinutes = TARGET_MINUTES,
): AdjustmentPreview {
  if (!workout || workout.status !== "Pending") {
    return fail("shorten", "No pending session to shorten.", "adjust.noPending");
  }
  if (workout.type === "Active Recovery") {
    const timed = workout.exercises.map((exercise) => ({
      exercise_name: exercise.exercise_name,
      sets: null,
      reps: null,
      weight_used: null,
      time_minutes: Math.min(exercise.time_minutes ?? 12, Math.max(6, Math.round(targetMinutes / Math.max(1, workout.exercises.length)))),
      target_muscles: exercise.target_muscles,
    }));
    return ok("shorten", workout, timed, "Easy work cut to about {{minutes}} min.", "adjust.shortRest", {
      minutes: targetMinutes,
    });
  }

  const current = estimateWorkoutDuration(workout.exercises);
  if (current.minutes > 0 && current.minutes <= targetMinutes) {
    return fail(
      "shorten",
      `Already about ${current.minutes} min. Nothing to cut.`,
      "adjust.alreadyShort",
      { minutes: current.minutes },
    );
  }

  const compounds = workout.exercises.slice(0, 3).map((exercise) => ({
    exercise_name: exercise.exercise_name,
    sets: capSetsDown(exercise.sets),
    reps: exercise.reps,
    weight_used: exercise.weight_used,
    time_minutes: exercise.time_minutes,
    target_muscles: exercise.target_muscles,
  }));

  let kept = compounds;
  let estimate = estimateWorkoutDuration(kept);
  while (kept.length > 1 && estimate.minutes > targetMinutes) {
    kept = kept.slice(0, -1);
    estimate = estimateWorkoutDuration(kept);
  }
  if (estimate.minutes > targetMinutes && kept[0]) {
    kept = [
      {
        ...kept[0],
        sets: Math.min(kept[0].sets ?? 2, 2),
      },
    ];
    estimate = estimateWorkoutDuration(kept);
  }

  if (sameLoad(workout.exercises, kept)) {
    return fail(
      "shorten",
      "Can't cut further without dropping the session.",
      "adjust.cannotCut",
    );
  }

  return ok(
    "shorten",
    workout,
    kept,
    `About ${estimate.minutes} min: same lifts, fewer sets. Confirm to replace today's pending plan.`,
    "adjust.shortOk",
    { minutes: estimate.minutes },
  );
}

export function previewMissedYesterday(input: {
  today: DateString;
  todayWorkout: WorkoutWithExercises | null;
  yesterdayWorkout: WorkoutWithExercises | null;
  sessionStarted?: boolean;
}): AdjustmentPreview {
  const yesterday = addDays(input.today, -1);
  const prior = input.yesterdayWorkout;
  const todayWorkout = input.todayWorkout;

  if (prior?.status === "Completed") {
    return fail(
      "missed-reschedule",
      `Yesterday already has a ${prior.type === "Active Recovery" ? "rest" : "training"} log. Today's plan is unchanged.`,
      prior.type === "Active Recovery" ? "adjust.yesterdayRest" : "adjust.yesterdayTrained",
    );
  }

  if (todayWorkout?.status === "Completed") {
    return fail(
      "missed-reschedule",
      "Today is already logged. Yesterday stays as it is — we don't rewrite a finished day from here.",
      "adjust.todayAlreadyLogged",
    );
  }

  if (input.sessionStarted) {
    return fail(
      "missed-reschedule",
      "Today's session is already in progress. Finish or keep it — we don't stack yesterday on an active log.",
      "adjust.sessionInProgress",
    );
  }

  const yesterdayDraft = skipDraft(yesterday, prior);
  const missedLifts =
    prior &&
    prior.type === "Workout" &&
    hasLifts(prior) &&
    (prior.status === "Pending" || prior.status === "Skipped");

  if (missedLifts && prior) {
    const todayPending = todayWorkout?.status === "Pending" ? todayWorkout : null;
    const sameAsToday =
      Boolean(todayPending) &&
      fingerprintOf(todayPending!.exercises) === fingerprintOf(prior.exercises);

    if (sameAsToday) {
      return okMissed(
        {
          yesterdayDate: yesterday,
          yesterdayId: prior.id,
          yesterdayDraft,
          todayDraft: null,
        },
        "Yesterday is marked skipped, not completed. Today's queued session is already that remaining plan — it is not duplicated.",
        "adjust.missedKeepToday",
      );
    }

    const todayDraft: WorkoutDraft = {
      type: "Workout",
      status: "Pending",
      date: input.today,
      user_feedback: null,
      exercises: toDraftExercises(prior),
    };
    return okMissed(
      {
        yesterdayDate: yesterday,
        yesterdayId: prior.id,
        yesterdayDraft,
        todayDraft,
      },
      todayPending
        ? "Yesterday's session moves to today as pending. Today's current queue is replaced, not stacked. Yesterday is skipped, not completed."
        : "Yesterday's session moves to today as pending. Yesterday is skipped, not completed.",
      todayPending ? "adjust.missedRescheduleReplace" : "adjust.missedReschedule",
      { name: prior.exercises[0]?.exercise_name ?? "session" },
    );
  }

  if (prior?.type === "Active Recovery" && prior.status === "Pending") {
    return okMissed(
      {
        yesterdayDate: yesterday,
        yesterdayId: prior.id,
        yesterdayDraft,
        todayDraft: null,
      },
      "Yesterday's rest is marked skipped, not completed. Today's queued session stays. We do not invent a training log for the rest day.",
      "adjust.missedRestSkip",
    );
  }

  return okMissed(
    {
      yesterdayDate: yesterday,
      yesterdayId: prior?.id ?? null,
      yesterdayDraft,
      todayDraft: null,
    },
    "Yesterday had no saved session. Today's queued plan is still the remaining protocol day. Yesterday is marked skipped, not completed. We do not invent a makeup workout.",
    "adjust.missedEmptyYesterday",
  );
}

/**
 * Apply a confirmed missed-day plan to an in-memory log.
 * Preserves completed rows, never stacks two sessions on one date, never
 * marks a miss as completed. JSON-clone the result to simulate reload.
 */
export function applyMissedYesterdayToLog(
  log: WorkoutWithExercises[],
  plan: MissedYesterdayPlan,
  userId: string,
): WorkoutWithExercises[] {
  let next = cloneLog(log);

  const yesterdayRow = next.find((workout) => workout.date === plan.yesterdayDate) ?? null;
  if (yesterdayRow?.status === "Completed") return next;

  if (yesterdayRow) {
    next = next.map((workout) =>
      workout.id === yesterdayRow.id
        ? {
            ...workout,
            status: "Skipped",
            user_feedback: plan.yesterdayDraft.user_feedback ?? workout.user_feedback,
          }
        : workout,
    );
  } else {
    next.push(hydrateDraft(plan.yesterdayDraft, userId, `skip-${plan.yesterdayDate}`));
  }

  if (!plan.todayDraft) return next;

  const todayDate = plan.todayDraft.date;
  if (!todayDate) return next;
  const todayRow = next.find((workout) => workout.date === todayDate) ?? null;
  if (todayRow?.status === "Completed") return next;

  next = next.filter((workout) => workout.date !== todayDate);
  next.push(hydrateDraft(plan.todayDraft, userId, `today-${todayDate}`));
  return next;
}

export function previewEquipmentSwap(
  workout: WorkoutWithExercises | null,
  unavailableName: string,
  equipment: Equipment[],
): AdjustmentPreview {
  if (!workout || workout.status !== "Pending") {
    return fail("swap-equipment", "No pending session to change.", "adjust.noPending");
  }
  if (workout.type === "Active Recovery") {
    return fail(
      "swap-equipment",
      "Rest-day work doesn't need a machine swap.",
      "adjust.restNoSwap",
    );
  }

  const needle = unavailableName.trim().toLowerCase();
  const index = workout.exercises.findIndex(
    (exercise) => exercise.exercise_name.trim().toLowerCase() === needle,
  );
  if (index < 0) {
    return fail(
      "swap-equipment",
      "That lift isn't on today's pending plan.",
      "adjust.liftMissing",
    );
  }

  const current = workout.exercises[index]!;
  const used = new Set(
    workout.exercises.map((exercise) => exercise.exercise_name.toLowerCase()),
  );
  used.delete(current.exercise_name.toLowerCase());
  const avoid = new Set<MuscleGroup>();
  const swap = pickSwapLift(current.target_muscles, avoid, used, equipment);
  if (!swap || !liftFitsEquipment(swap.gear, equipment)) {
    return fail(
      "swap-equipment",
      `No listed alternative for ${current.exercise_name} with the current equipment.`,
      "adjust.noAlternative",
      { name: current.exercise_name },
    );
  }

  const exercises = workout.exercises.map((exercise, position) =>
    position === index
      ? {
          exercise_name: swap.exercise_name,
          sets: current.sets ?? swap.sets,
          reps: current.reps ?? swap.reps,
          weight_used: null,
          time_minutes: current.time_minutes,
          target_muscles: swap.target_muscles,
        }
      : {
          exercise_name: exercise.exercise_name,
          sets: exercise.sets,
          reps: exercise.reps,
          weight_used: exercise.weight_used,
          time_minutes: exercise.time_minutes,
          target_muscles: exercise.target_muscles,
        },
  );

  return ok(
    "swap-equipment",
    workout,
    exercises,
    `Replace ${current.exercise_name} with ${swap.exercise_name}. Previous load is not copied onto the new lift.`,
    "adjust.swapOk",
    { from: current.exercise_name, to: swap.exercise_name },
  );
}

export function gearForEquipment(equipment: Equipment[]): SwapGear {
  if (!equipment.length || equipment.includes("full_gym")) return "barbell";
  if (equipment.includes("dumbbells")) return "dumbbell";
  return "bodyweight";
}

function capSetsDown(sets: number | null | undefined): number {
  const current = sets ?? 3;
  return Math.max(1, Math.min(current, 2));
}

function sameLoad(
  before: WorkoutWithExercises["exercises"],
  after: ExerciseDraft[],
): boolean {
  if (before.length !== after.length) return false;
  return before.every((exercise, index) => {
    const next = after[index];
    return (
      next &&
      exercise.exercise_name === next.exercise_name &&
      (exercise.sets ?? null) === (next.sets ?? null) &&
      (exercise.reps ?? null) === (next.reps ?? null)
    );
  });
}

function ok(
  kind: "shorten" | "swap-equipment",
  workout: WorkoutWithExercises,
  exercises: ExerciseDraft[],
  summary: string,
  summaryKey: string,
  summaryParams?: Record<string, string | number>,
): AdjustmentPreview {
  return {
    ok: true,
    kind,
    draft: {
      type: workout.type,
      status: "Pending",
      date: workout.date,
      exercises,
    },
    summary,
    summaryKey,
    summaryParams,
  };
}

function fail(
  kind: AdjustmentKind,
  reason: string,
  reasonKey: string,
  reasonParams?: Record<string, string | number>,
): AdjustmentPreview {
  return { ok: false, kind, reason, reasonKey, reasonParams };
}

function okMissed(
  plan: MissedYesterdayPlan,
  summary: string,
  summaryKey: string,
  summaryParams?: Record<string, string | number>,
): AdjustmentPreview {
  return {
    ok: true,
    kind: "missed-reschedule",
    draft: plan.todayDraft ?? plan.yesterdayDraft,
    plan,
    summary,
    summaryKey,
    summaryParams,
  };
}

function toDraftExercises(workout: WorkoutWithExercises): ExerciseDraft[] {
  return workout.exercises.map((exercise) => ({
    exercise_name: exercise.exercise_name,
    sets: exercise.sets,
    reps: exercise.reps,
    weight_used: exercise.weight_used,
    time_minutes: exercise.time_minutes,
    target_muscles: exercise.target_muscles,
  }));
}

function skipDraft(date: DateString, source: WorkoutWithExercises | null): WorkoutDraft {
  return {
    type: source?.type ?? "Workout",
    status: "Skipped",
    date,
    user_feedback: "Missed — not completed",
    exercises: source ? toDraftExercises(source) : [],
  };
}

function hasLifts(workout: WorkoutWithExercises): boolean {
  return workout.exercises.some((exercise) => exercise.exercise_name.trim().length > 0);
}

function fingerprintOf(exercises: { exercise_name: string }[]): string {
  return exercises
    .map((exercise) => exercise.exercise_name.trim().toLowerCase())
    .filter(Boolean)
    .sort()
    .join("|");
}

function cloneLog(log: WorkoutWithExercises[]): WorkoutWithExercises[] {
  return log.map((workout) => ({
    ...workout,
    exercises: workout.exercises.map((exercise) => ({ ...exercise })),
  }));
}

function hydrateDraft(
  draft: WorkoutDraft,
  userId: string,
  id: string,
): WorkoutWithExercises {
  return {
    id,
    user_id: userId,
    type: draft.type,
    status: draft.status ?? "Pending",
    date: draft.date ?? "1970-01-01",
    user_feedback: draft.user_feedback ?? null,
    created_at: "2026-11-09T12:00:00.000Z",
    exercises: draft.exercises.map((exercise, index) => ({
      id: `${id}-${index}`,
      workout_id: id,
      exercise_name: exercise.exercise_name,
      sets: exercise.sets ?? null,
      reps: exercise.reps ?? null,
      weight_used: exercise.weight_used ?? null,
      time_minutes: exercise.time_minutes ?? null,
      target_muscles: exercise.target_muscles,
      position: index,
    })),
  };
}
