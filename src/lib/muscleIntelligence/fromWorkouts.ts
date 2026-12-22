import {
  CLASSIFICATION_VERSION,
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
import { customPrimaryOf } from "@/lib/muscleIntelligence/identity";
import { resolveTimezone } from "@/lib/muscleIntelligence/weeks";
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
  WorkoutSetValueOrigin,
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
  confirmed_by?: string | null;
  value_origin?: WorkoutSetValueOrigin | null;
  voided?: boolean;
};

export type AdaptOptions = {
  userId: string;
  timezone?: string;
  asOf?: Date;
  /**
   * PD-2: only stored `confirmation_state === 'confirmed'` + non-null
   * `confirmed_at` (and `value_origin` when present) become completed volume.
   * Never invent those fields from `set_type` or `source`.
   */
};

const VALUE_ORIGINS: readonly WorkoutSetValueOrigin[] = [
  "typed",
  "edited",
  "accepted_prefill",
];

function isValueOrigin(value: unknown): value is WorkoutSetValueOrigin {
  return (
    typeof value === "string" &&
    (VALUE_ORIGINS as readonly string[]).includes(value)
  );
}

/**
 * PD-2 / PRIN-11 / AS-25: no inference. `set_type` / `source` never mint
 * `player_confirmed` or synthesize `completion_evidence`.
 */
function hasConfirmationEvidence(set: SetLike): boolean {
  if (set.confirmation_state !== "confirmed") return false;
  if (set.confirmed_at == null || set.confirmed_at === "") return false;
  if (set.confirmed_by != null && set.confirmed_by !== "player") return false;
  if (set.value_origin != null && !isValueOrigin(set.value_origin)) return false;
  return true;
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
  if (raw === "player_confirmed") {
    return hasConfirmationEvidence(set) ? "player_confirmed" : "legacy";
  }
  if (raw === "player") {
    return hasConfirmationEvidence(set) ? "player_confirmed" : "legacy";
  }
  return "legacy";
}

/** Deterministic marker when DB `created_at` is missing. Never client `asOf`. */
export const MISSING_SERVER_TIMESTAMP = "1970-01-01T00:00:00.000Z";

function serverRecordedAt(...values: Array<string | null | undefined>): string {
  for (const value of values) {
    if (value != null && value !== "") return value;
  }
  return MISSING_SERVER_TIMESTAMP;
}

function recordedAtOf(set: SetLike, workout: WorkoutWithExercises): string {
  // A6: server record time only (`created_at` / DB now()). Never client
  // `confirmed_at` and never the adapter's `asOf` clock.
  return serverRecordedAt(set.created_at, workout.created_at);
}

/**
 * Project existing workouts / `workout_sets` into ledger events.
 *
 * Legacy rows (no confirmation evidence) are still recorded so replay is
 * honest, but {@link isCompletedVolumeSet} rejects them. Summary rows on
 * `workout_exercises` are never turned into working-set volume.
 */
export function eventsFromWorkouts(
  workouts: readonly WorkoutWithExercises[],
  sets: readonly SetLike[],
  options: AdaptOptions,
): LedgerEvent[] {
  const { timezone } = resolveTimezone(options.timezone);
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
    const workoutRecordedAt = serverRecordedAt(workout.created_at);
    const workoutSets = setsByWorkout.get(workout.id) ?? [];

    for (const exercise of workout.exercises) {
      const ofExercise = workoutSets.filter(
        (set) => set.workout_exercise_id === exercise.id,
      );
      const customPrimary = customPrimaryOf({
        name: exercise.exercise_name,
        primaryMuscle: exercise.primaryMuscle,
        storedMuscles: exercise.target_muscles,
      });
      for (const set of ofExercise) {
        const src = sourceOf(set);
        const setType = isSetType(set.set_type) ? set.set_type : null;
        const confirmed = hasConfirmationEvidence(set);
        const capturedAt = set.confirmed_at ?? null;
        const event = setLoggedEvent({
          user_id: options.userId,
          recorded_at: recordedAtOf(set, workout),
          seq: nextSeq(ledger.events),
          idempotency_key: `set:${exercise.id}:${set.set_index}:${set.side ?? "both"}:1`,
          local_date: localDate,
          timezone,
          timezone_fallback: resolveTimezone(options.timezone).timezone_fallback,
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
            completion_evidence:
              confirmed && capturedAt != null
                ? { confirmed: true, captured_at: capturedAt }
                : null,
            ...(customPrimary ? { primary_muscle: customPrimary } : {}),
          },
        });
        const appended = appendEvent(ledger, event);
        ledger = appended.ledger;
      }
    }

    if (workout.status === "Completed") {
      const done = workoutCompletedEvent({
        user_id: options.userId,
        recorded_at: workoutRecordedAt,
        seq: nextSeq(ledger.events),
        idempotency_key: `workout_completed:${workout.id}`,
        local_date: localDate,
        timezone,
        timezone_fallback: resolveTimezone(options.timezone).timezone_fallback,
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

export function pinIdentityOverride(input: {
  userId: string;
  instanceId: string;
  localDate: DateString;
  recordedAt: string;
  seq: number;
  eventId?: string;
  timezone?: string;
  /** Stable client id for this override. Retries reuse it; a new pin does not. */
  clientOverrideId: string;
  idempotency_key?: string;
  payload: Parameters<typeof identityOverrideEvent>[0]["payload"];
}): ReturnType<typeof identityOverrideEvent> {
  const tz = resolveTimezone(input.timezone);
  // Offline-retry key: instance + classification version + target exercise +
  // client override id. Never seq or a random eventId (those break dedupe).
  const idempotency_key =
    input.idempotency_key ??
    `identity:${input.instanceId}:${input.payload.classification_version}:${input.payload.exercise_instance_id}:${input.clientOverrideId}`;
  return identityOverrideEvent({
    event_id: input.eventId,
    user_id: input.userId,
    recorded_at: input.recordedAt,
    seq: input.seq,
    idempotency_key,
    local_date: input.localDate,
    timezone: tz.timezone,
    timezone_fallback: tz.timezone_fallback,
    source: "player_confirmed",
    payload: input.payload,
  });
}
