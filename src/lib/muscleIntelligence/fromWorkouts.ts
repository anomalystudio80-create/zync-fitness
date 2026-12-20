import {
  CLASSIFICATION_VERSION,
  DEFAULT_TIMEZONE,
  RULE_SET_VERSION,
} from "@/lib/muscleIntelligence/versions";
import {
  identityOverrideEvent,
  setLoggedEvent,
  workoutCompletedEvent,
  type Ledger,
  emptyLedger,
  appendEvent,
  nextSeq,
} from "@/lib/muscleIntelligence/ledger";
import { isSetType } from "@/lib/muscleIntelligence/evidence";
import type {
  LedgerEvent,
  LedgerSource,
  SetSide,
  SetType,
} from "@/lib/muscleIntelligence/types";
import type {
  DateString,
  WorkoutSet,
  WorkoutSetConfirmationState,
  WorkoutSetSource,
  WorkoutWithExercises,
} from "@/types/database";

export type SetLike = Pick<
  WorkoutSet,
  | "id"
  | "workout_id"
  | "workout_exercise_id"
  | "set_index"
  | "reps"
  | "weight_kg"
  | "rir"
  | "side"
  | "created_at"
> & {
  /** Phase 3 field. Absent on legacy `workout_sets` rows (PD-5). */
  set_type?: SetType | null;
  source?: LedgerSource | WorkoutSetSource | null;
  confirmation_state?: WorkoutSetConfirmationState | null;
  confirmed_at?: string | null;
  voided?: boolean;
};

export type AdaptOptions = {
  userId: string;
  timezone?: string;
  asOf?: Date;
  /**
   * PD-2 default: only rows that already carry `set_type` + player source
   * become completed volume. Never invent those fields from a summary.
   */
};

function isExplicitlyUnconfirmed(set: SetLike): boolean {
  return set.confirmation_state === "unconfirmed";
}

function hasConfirmationEvidence(set: SetLike): boolean {
  if (isExplicitlyUnconfirmed(set)) return false;
  if (set.confirmation_state === "confirmed") return true;
  if (set.source === "player" || set.source === "player_confirmed") {
    return isSetType(set.set_type);
  }
  // Adapter tests / Phase 3 rows that already carry `set_type` without a
  // confirmation column still count. Missing both stays legacy (PD-5).
  return isSetType(set.set_type) && set.source == null;
}

function ledgerSide(side: SetLike["side"]): SetSide | null {
  if (side === "left" || side === "right" || side === "unknown") return side;
  return null;
}

function sourceOf(set: SetLike): LedgerSource {
  const raw = set.source;
  if (
    raw === "coach" ||
    raw === "import" ||
    raw === "legacy" ||
    raw === "ai" ||
    raw === "system"
  ) {
    return raw;
  }
  if (raw === "player" || raw === "player_confirmed") {
    return hasConfirmationEvidence(set) ? "player_confirmed" : "legacy";
  }
  return hasConfirmationEvidence(set) ? "player_confirmed" : "legacy";
}

/**
 * Project existing workouts / `workout_sets` into ledger events.
 *
 * Legacy rows (no `set_type`, no completion evidence) are still recorded so
 * replay is honest, but {@link isCompletedVolumeSet} rejects them. Summary
 * rows on `workout_exercises` are never turned into working-set volume.
 */
export function eventsFromWorkouts(
  workouts: readonly WorkoutWithExercises[],
  sets: readonly SetLike[],
  options: AdaptOptions,
): LedgerEvent[] {
  const timezone = options.timezone ?? DEFAULT_TIMEZONE;
  const asOf = options.asOf ?? new Date();
  let ledger: Ledger = emptyLedger();
  const setsByWorkout = new Map<string, SetLike[]>();
  for (const set of sets) {
    const list = setsByWorkout.get(set.workout_id) ?? [];
    list.push(set);
    setsByWorkout.set(set.workout_id, list);
  }

  const sorted = [...workouts].sort((a, b) =>
    a.date === b.date ? a.id.localeCompare(b.id) : a.date.localeCompare(b.date),
  );

  for (const workout of sorted) {
    const localDate: DateString = workout.date;
    const recordedAt = workoutStamp(workout.date, asOf);
    const workoutSets = setsByWorkout.get(workout.id) ?? [];

    for (const exercise of workout.exercises) {
      const ofExercise = workoutSets.filter(
        (set) => set.workout_exercise_id === exercise.id,
      );
      for (const set of ofExercise) {
        const src = sourceOf(set);
        const setType = isSetType(set.set_type) ? set.set_type : null;
        const confirmed = src === "player_confirmed" && setType != null && hasConfirmationEvidence(set);
        const capturedAt = set.confirmed_at || set.created_at || recordedAt;
        const event = setLoggedEvent({
          user_id: options.userId,
          recorded_at: set.created_at || recordedAt,
          seq: nextSeq(ledger.events),
          idempotency_key: `set:${exercise.id}:${set.set_index}:${set.side ?? "both"}:1`,
          local_date: localDate,
          timezone,
          source: src,
          payload: {
            workout_id: workout.id,
            workout_exercise_id: exercise.id,
            exercise_instance_id: exercise.id,
            exercise_name: exercise.exercise_name,
            set_index: set.set_index,
            set_type: setType,
            reps: set.reps,
            weight_kg: set.weight_kg,
            time_seconds: null,
            effort:
              set.rir != null ? { kind: "rir", value: set.rir } : { kind: "none" },
            side: ledgerSide(set.side),
            rule_set_version: RULE_SET_VERSION,
            classification_version: CLASSIFICATION_VERSION,
            completion_evidence: confirmed
              ? { confirmed: true, captured_at: capturedAt }
              : null,
          },
        });
        const appended = appendEvent(ledger, event);
        ledger = appended.ledger;
      }
    }

    if (workout.status === "Completed") {
      const done = workoutCompletedEvent({
        user_id: options.userId,
        recorded_at: recordedAt,
        seq: nextSeq(ledger.events),
        idempotency_key: `workout_completed:${workout.id}`,
        local_date: localDate,
        timezone,
        source: "player_confirmed",
        payload: {
          workout_id: workout.id,
          type: workout.type,
          rule_set_version: RULE_SET_VERSION,
          user_feedback: workout.user_feedback,
        },
      });
      ledger = appendEvent(ledger, done).ledger;
    }
  }

  return ledger.events;
}

function workoutStamp(date: DateString, asOf: Date): string {
  const parsed = Date.parse(`${date}T12:00:00.000Z`);
  if (!Number.isFinite(parsed)) return asOf.toISOString();
  const stamp = new Date(parsed);
  if (stamp.getTime() > asOf.getTime()) return asOf.toISOString();
  return stamp.toISOString();
}

export function pinIdentityOverride(input: {
  userId: string;
  instanceId: string;
  localDate: DateString;
  recordedAt: string;
  seq: number;
  timezone?: string;
  payload: Parameters<typeof identityOverrideEvent>[0]["payload"];
}): ReturnType<typeof identityOverrideEvent> {
  return identityOverrideEvent({
    user_id: input.userId,
    recorded_at: input.recordedAt,
    seq: input.seq,
    idempotency_key: `identity:${input.instanceId}:${input.payload.classification_version}`,
    local_date: input.localDate,
    timezone: input.timezone ?? DEFAULT_TIMEZONE,
    source: "player_confirmed",
    payload: input.payload,
  });
}
