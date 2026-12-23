import { createId } from "@/lib/id";
import {
  CLASSIFICATION_VERSION,
  RULE_SET_VERSION,
} from "@/lib/muscleIntelligence/versions";
import {
  appendEvent,
  emptyLedger,
  nextSeq,
  pendingResolutionEvent,
  pendingClearedByOverrideEvent,
  resolutionAppliedEvent,
  resolutionNotAppliedEvent,
  setLoggedEvent,
  setVoidedEvent,
  workoutIdOf,
  type Ledger,
} from "@/lib/muscleIntelligence/ledger";
import { eventsFromWorkouts, type AdaptOptions, type SetLike } from "@/lib/muscleIntelligence/fromWorkouts";
import { isSetType } from "@/lib/muscleIntelligence/evidence";
import { resolveTimezone } from "@/lib/muscleIntelligence/weeks";
import type {
  LedgerEvent,
  LedgerSource,
  PendingClearedByOverridePayload,
  PendingResolutionPayload,
  ResolutionAppliedPayload,
  ResolutionNotAppliedPayload,
  SetLoggedPayload,
  SetSide,
  SetType,
  SetVoidedPayload,
} from "@/lib/muscleIntelligence/types";
import type { MuscleGroup } from "@/lib/muscles";
import type {
  DateString,
  TimestampString,
  WorkoutSetConfirmationState,
  WorkoutSetDraft,
  WorkoutSetValueOrigin,
  WorkoutStatus,
  WorkoutWithExercises,
} from "@/types/database";

export const WRITE_ERROR_CODES = [
  "AS-64",
  "INVALID_CONFIRMATION",
  "NOT_OWNER",
  "NOT_AUTHENTICATED",
] as const;
export type WriteErrorCode = (typeof WRITE_ERROR_CODES)[number];

export class WorkoutWriteError extends Error {
  readonly code: WriteErrorCode;
  constructor(code: WriteErrorCode, message: string) {
    super(message);
    this.name = "WorkoutWriteError";
    this.code = code;
  }
}

export const CONFIRM_RPC_NAME = "confirm_workout_sets";
export const VOID_RPC_NAME = "void_workout_set";
export const APPEND_EVENT_RPC_NAME = "append_muscle_intelligence_event";

/**
 * Event types `append_muscle_intelligence_event` will accept.
 * `set_logged` is not on this list — confirmed sets go through
 * `confirm_workout_sets`.
 */
export const APPEND_RPC_EVENT_TYPES = [
  "set_voided",
  "workout_completed",
  "workout_voided",
  "identity_override",
  "pending_resolution",
  "resolution_applied",
  "resolution_not_applied",
  "pending_cleared_by_override",
] as const;
export type AppendRpcEventType = (typeof APPEND_RPC_EVENT_TYPES)[number];

/**
 * v1.0-rc5 post-save events allowed on a Completed / locked workout.
 * K-2 laterality/identity resolution after the session is saved.
 * These never mutate `workout_sets` and never unlock the workout.
 *
 * Refused on a locked workout (AS-64): `set_logged` / set_confirmed,
 * `set_voided`, `workout_completed`, `workout_voided`, and anything else.
 */
export const POST_LOCK_APPEND_EVENT_TYPES = [
  "identity_override",
  "pending_resolution",
  "resolution_applied",
  "resolution_not_applied",
  "pending_cleared_by_override",
] as const;
export type PostLockAppendEventType = (typeof POST_LOCK_APPEND_EVENT_TYPES)[number];

export function isAppendRpcEventType(value: string): value is AppendRpcEventType {
  return (APPEND_RPC_EVENT_TYPES as readonly string[]).includes(value);
}

export function isPostLockAppendEventType(
  value: string,
): value is PostLockAppendEventType {
  return (POST_LOCK_APPEND_EVENT_TYPES as readonly string[]).includes(value);
}

/**
 * Unique identity for a `workout_sets` row. Mirrors
 * `UNIQUE (workout_exercise_id, set_index, COALESCE(side, ''))`.
 * Left and right at the same `set_index` are distinct; a retry of the
 * exact same triple dedupes.
 */
export function workoutSetConflictKey(row: {
  workout_exercise_id: string;
  set_index: number;
  side?: string | null;
}): string {
  return `${row.workout_exercise_id}:${row.set_index}:${row.side ?? ""}`;
}

export type WorkoutSetLookup = {
  id: string;
  user_id: string;
  workout_id: string;
};

/**
 * Resolve the workout a ledger append refers to. `payload.workout_id`
 * wins when present; otherwise `set_id` / `workout_set_id` is looked up
 * on `workout_sets`.
 */
export function resolveAppendWorkoutId(input: {
  payload?: Record<string, unknown> | null;
  setId?: string | null;
  sets?: readonly WorkoutSetLookup[];
}): { workoutId: string | null; setId: string | null; fromSet: WorkoutSetLookup | null } {
  const payload = input.payload ?? {};
  const fromPayload =
    typeof payload.workout_id === "string" && payload.workout_id !== ""
      ? payload.workout_id
      : null;
  const setId =
    (typeof input.setId === "string" && input.setId !== "" ? input.setId : null) ??
    (typeof payload.set_id === "string" && payload.set_id !== ""
      ? payload.set_id
      : null) ??
    (typeof payload.workout_set_id === "string" && payload.workout_set_id !== ""
      ? payload.workout_set_id
      : null);
  const fromSet = setId
    ? (input.sets ?? []).find((row) => row.id === setId) ?? null
    : null;
  return {
    workoutId: fromPayload ?? fromSet?.workout_id ?? null,
    setId,
    fromSet,
  };
}

export function assertAppendMuscleIntelligenceEvent(input: {
  uid: string | null | undefined;
  eventType: string;
  payload?: Record<string, unknown> | null;
  setId?: string | null;
  workouts?: readonly WorkoutLockState[];
  sets?: readonly WorkoutSetLookup[];
}): { workoutId: string | null } {
  if (input.uid == null || input.uid === "") {
    throw new WorkoutWriteError("NOT_AUTHENTICATED", "NOT_AUTHENTICATED: sign in required");
  }
  if (!isAppendRpcEventType(input.eventType)) {
    throw new WorkoutWriteError(
      "INVALID_CONFIRMATION",
      `INVALID_CONFIRMATION: event_type ${input.eventType} is not writable here`,
    );
  }

  const resolved = resolveAppendWorkoutId({
    payload: input.payload,
    setId: input.setId,
    sets: input.sets,
  });

  if (resolved.setId) {
    if (!resolved.fromSet || resolved.fromSet.user_id !== input.uid) {
      throw new WorkoutWriteError(
        "NOT_OWNER",
        "NOT_OWNER: set does not belong to the signed-in user",
      );
    }
    const payloadWorkout =
      typeof input.payload?.workout_id === "string" && input.payload.workout_id !== ""
        ? input.payload.workout_id
        : null;
    if (payloadWorkout && payloadWorkout !== resolved.fromSet.workout_id) {
      throw new WorkoutWriteError(
        "INVALID_CONFIRMATION",
        "INVALID_CONFIRMATION: workout_id does not match set",
      );
    }
  }

  const workoutId = resolved.workoutId;
  if (
    (input.eventType === "set_voided" ||
      input.eventType === "workout_completed" ||
      input.eventType === "workout_voided") &&
    !workoutId
  ) {
    throw new WorkoutWriteError(
      "INVALID_CONFIRMATION",
      "INVALID_CONFIRMATION: workout_id is required",
    );
  }

  if (workoutId) {
    const workout = (input.workouts ?? []).find((row) => row.id === workoutId);
    if (!workout || workout.user_id !== input.uid) {
      throw new WorkoutWriteError(
        "NOT_OWNER",
        "NOT_OWNER: workout does not belong to the signed-in user",
      );
    }
    if (isWorkoutLocked(workout) && !isPostLockAppendEventType(input.eventType)) {
      throw new WorkoutWriteError(
        "AS-64",
        "AS-64: completed workouts cannot be modified or deleted",
      );
    }
  }

  return { workoutId };
}

/** RF-2: refuse unlocking or rewriting `locked_at` on a Completed workout. */
export function assertWorkoutLockFieldsImmutable(
  current: WorkoutLockState,
  patch: { status?: WorkoutStatus; locked_at?: TimestampString | null },
): void {
  if (!isWorkoutLocked(current)) return;
  if (patch.status != null && patch.status !== "Completed") {
    throw new WorkoutWriteError(
      "AS-64",
      "AS-64: completed workouts cannot be modified or deleted",
    );
  }
  if (
    patch.locked_at !== undefined &&
    current.locked_at != null &&
    patch.locked_at !== current.locked_at
  ) {
    throw new WorkoutWriteError(
      "AS-64",
      "AS-64: completed workouts cannot be modified or deleted",
    );
  }
}

const VALUE_ORIGINS: readonly WorkoutSetValueOrigin[] = [
  "typed",
  "edited",
  "accepted_prefill",
];

export function isValueOrigin(value: unknown): value is WorkoutSetValueOrigin {
  return (
    typeof value === "string" &&
    (VALUE_ORIGINS as readonly string[]).includes(value)
  );
}

export type WorkoutLockState = {
  id: string;
  user_id: string;
  status: WorkoutStatus;
  locked_at?: TimestampString | null;
};

/** RF-2: a saved/completed workout cannot take post-save set mutations. */
export function isWorkoutLocked(workout: WorkoutLockState | null | undefined): boolean {
  if (!workout) return false;
  if (workout.locked_at != null && workout.locked_at !== "") return true;
  return workout.status === "Completed";
}

export function assertWorkoutUnlocked(workout: WorkoutLockState | null | undefined): void {
  if (isWorkoutLocked(workout)) {
    throw new WorkoutWriteError(
      "AS-64",
      "AS-64: completed workouts cannot be edited",
    );
  }
}

export type ConfirmSetInput = {
  id?: string;
  workout_id: string;
  workout_exercise_id: string;
  exercise_instance_id?: string;
  exercise_name: string;
  set_index: number;
  reps?: number | null;
  weight_kg?: number | null;
  rir?: number | null;
  side?: SetSide | null;
  set_type: SetType | null;
  source?: string | null;
  confirmation_state: WorkoutSetConfirmationState | null;
  confirmed_by: string | null;
  value_origin: WorkoutSetValueOrigin | null;
  load_convention?: string | null;
  assistance_kg?: number | null;
  confirmed_at?: TimestampString | null;
  idempotency_key?: string;
  local_date: DateString;
  timezone?: string;
  rule_set_version?: string;
  classification_version?: string;
  /** Custom-name primary. Catalog confirms omit this. */
  primary_muscle?: MuscleGroup | null;
};

export type ValidatedConfirmSet = ConfirmSetInput & {
  set_type: SetType;
  confirmation_state: "confirmed";
  confirmed_by: "player";
  value_origin: WorkoutSetValueOrigin;
  idempotency_key: string;
};

function setIdempotencyKey(input: ConfirmSetInput): string {
  return (
    input.idempotency_key ??
    `set:${input.workout_exercise_id}:${input.set_index}:${input.side ?? "both"}:1`
  );
}

/**
 * PD-2 / PRIN-11: no inference. Missing confirmation evidence is a hard
 * reject — never filled from `set_type` or `source`.
 */
export function validateConfirmSet(input: ConfirmSetInput): ValidatedConfirmSet {
  if (input.confirmation_state !== "confirmed") {
    throw new WorkoutWriteError(
      "INVALID_CONFIRMATION",
      "confirmation_state must be confirmed",
    );
  }
  if (input.confirmed_by !== "player") {
    throw new WorkoutWriteError(
      "INVALID_CONFIRMATION",
      "confirmed_by must be player",
    );
  }
  if (!isValueOrigin(input.value_origin)) {
    throw new WorkoutWriteError(
      "INVALID_CONFIRMATION",
      "value_origin must be typed | edited | accepted_prefill",
    );
  }
  if (!isSetType(input.set_type)) {
    throw new WorkoutWriteError(
      "INVALID_CONFIRMATION",
      "set_type is required for a confirmed set",
    );
  }
  if (input.source != null && input.source !== "player" && input.source !== "player_confirmed") {
    throw new WorkoutWriteError(
      "INVALID_CONFIRMATION",
      "confirmed sets must be sourced from the player",
    );
  }
  return {
    ...input,
    set_type: input.set_type,
    confirmation_state: "confirmed",
    confirmed_by: "player",
    value_origin: input.value_origin,
    idempotency_key: setIdempotencyKey(input),
  };
}

export type ConfirmSetRpcItem = {
  id: string;
  workout_id: string;
  workout_exercise_id: string;
  exercise_instance_id: string;
  exercise_name: string;
  set_index: number;
  reps: number | null;
  weight_kg: number | null;
  rir: number | null;
  side: SetSide | null;
  set_type: SetType;
  source: "player";
  confirmation_state: "confirmed";
  confirmed_by: "player";
  value_origin: WorkoutSetValueOrigin;
  load_convention: string | null;
  assistance_kg: number | null;
  confirmed_at: TimestampString | null;
  idempotency_key: string;
  local_date: DateString;
  timezone: string;
  rule_set_version: string;
  classification_version: string;
  primary_muscle?: MuscleGroup | null;
};

export function confirmSetRpcItem(
  input: ConfirmSetInput,
  timezone?: string,
): ConfirmSetRpcItem {
  const valid = validateConfirmSet(input);
  const tz = resolveTimezone(timezone ?? input.timezone);
  return {
    id: input.id ?? createId(),
    workout_id: valid.workout_id,
    workout_exercise_id: valid.workout_exercise_id,
    exercise_instance_id: valid.exercise_instance_id ?? valid.workout_exercise_id,
    exercise_name: valid.exercise_name,
    set_index: valid.set_index,
    reps: valid.reps ?? null,
    weight_kg: valid.weight_kg ?? null,
    rir: valid.rir ?? null,
    side: valid.side ?? null,
    set_type: valid.set_type,
    source: "player",
    confirmation_state: "confirmed",
    confirmed_by: "player",
    value_origin: valid.value_origin,
    load_convention: valid.load_convention ?? null,
    assistance_kg: valid.assistance_kg ?? null,
    confirmed_at: valid.confirmed_at ?? null,
    idempotency_key: valid.idempotency_key,
    local_date: valid.local_date,
    timezone: tz.timezone,
    rule_set_version: valid.rule_set_version ?? RULE_SET_VERSION,
    classification_version: valid.classification_version ?? CLASSIFICATION_VERSION,
    ...(valid.primary_muscle ? { primary_muscle: valid.primary_muscle } : {}),
  };
}

export type ConfirmSetsPayload = { sets: ConfirmSetRpcItem[] };

export function confirmSetsRpcPayload(
  inputs: readonly ConfirmSetInput[],
  timezone?: string,
): ConfirmSetsPayload {
  return { sets: inputs.map((input) => confirmSetRpcItem(input, timezone)) };
}

export function draftToConfirmInput(
  draft: WorkoutSetDraft,
  workout: { id: string; date: DateString },
  exerciseName: string,
): ConfirmSetInput {
  return {
    workout_id: workout.id,
    workout_exercise_id: draft.workout_exercise_id,
    exercise_instance_id: draft.workout_exercise_id,
    exercise_name: exerciseName,
    set_index: draft.set_index,
    reps: draft.reps ?? null,
    weight_kg: draft.weight_kg ?? null,
    rir: draft.rir ?? null,
    side: draft.side ?? null,
    set_type: isSetType(draft.set_type) ? draft.set_type : null,
    source: draft.source ?? null,
    confirmation_state: draft.confirmation_state ?? null,
    confirmed_by: draft.confirmed_by ?? null,
    value_origin: draft.value_origin ?? null,
    load_convention: draft.load_convention ?? null,
    assistance_kg: draft.assistance_kg ?? null,
    confirmed_at: draft.confirmed_at ?? null,
    local_date: workout.date,
  };
}

export type PersistConfirmResult =
  | { kind: "appended"; event: LedgerEvent; ledger: Ledger; recorded_at: TimestampString }
  | { kind: "duplicate"; event: LedgerEvent; ledger: Ledger; recorded_at: TimestampString };

/**
 * Server-write projection: `recorded_at` is the supplied server clock, never
 * a client `confirmed_at`.
 */
export function persistConfirmedSet(input: {
  ledger: Ledger;
  userId: string;
  item: ConfirmSetRpcItem;
  /** Server `now()`. Client clocks are ignored. */
  recordedAt: TimestampString;
}): PersistConfirmResult {
  const tz = resolveTimezone(input.item.timezone);
  const capturedAt = input.item.confirmed_at;
  const payload: SetLoggedPayload = {
    workout_id: input.item.workout_id,
    workout_exercise_id: input.item.workout_exercise_id,
    exercise_instance_id: input.item.exercise_instance_id,
    exercise_name: input.item.exercise_name,
    set_index: input.item.set_index,
    set_type: input.item.set_type,
    reps: input.item.reps,
    weight_kg: input.item.weight_kg,
    time_seconds: null,
    effort:
      input.item.rir != null ? { kind: "rir", value: input.item.rir } : { kind: "none" },
    side: input.item.side,
    rule_set_version: RULE_SET_VERSION,
    classification_version: CLASSIFICATION_VERSION,
    completion_evidence:
      capturedAt != null && capturedAt !== ""
        ? { confirmed: true, captured_at: capturedAt }
        : { confirmed: true, captured_at: input.recordedAt },
    ...(input.item.primary_muscle ? { primary_muscle: input.item.primary_muscle } : {}),
  };
  const event = setLoggedEvent({
    event_id: input.item.id,
    user_id: input.userId,
    recorded_at: input.recordedAt,
    seq: nextSeq(input.ledger.events),
    idempotency_key: input.item.idempotency_key,
    local_date: input.item.local_date,
    timezone: tz.timezone,
    timezone_fallback: tz.timezone_fallback,
    source: "player_confirmed" satisfies LedgerSource,
    payload,
  });
  const result = appendEvent(input.ledger, event);
  return {
    kind: result.kind,
    event: result.event,
    ledger: result.ledger,
    recorded_at: result.event.recorded_at,
  };
}

export function persistSetVoid(input: {
  ledger: Ledger;
  userId: string;
  payload: SetVoidedPayload;
  localDate: DateString;
  timezone?: string;
  recordedAt: TimestampString;
  idempotency_key: string;
  eventId?: string;
}): PersistConfirmResult {
  const tz = resolveTimezone(input.timezone);
  const event = setVoidedEvent({
    event_id: input.eventId,
    user_id: input.userId,
    recorded_at: input.recordedAt,
    seq: nextSeq(input.ledger.events),
    idempotency_key: input.idempotency_key,
    local_date: input.localDate,
    timezone: tz.timezone,
    timezone_fallback: tz.timezone_fallback,
    source: "player_confirmed",
    payload: input.payload,
  });
  const result = appendEvent(input.ledger, event);
  return {
    kind: result.kind,
    event: result.event,
    ledger: result.ledger,
    recorded_at: result.event.recorded_at,
  };
}

export function persistPendingResolution(input: {
  ledger: Ledger;
  userId: string;
  payload: PendingResolutionPayload;
  localDate: DateString;
  timezone?: string;
  recordedAt: TimestampString;
  idempotency_key: string;
  eventId?: string;
}): PersistConfirmResult {
  const tz = resolveTimezone(input.timezone);
  const event = pendingResolutionEvent({
    event_id: input.eventId,
    user_id: input.userId,
    recorded_at: input.recordedAt,
    seq: nextSeq(input.ledger.events),
    idempotency_key: input.idempotency_key,
    local_date: input.localDate,
    timezone: tz.timezone,
    timezone_fallback: tz.timezone_fallback,
    source: "player_confirmed",
    payload: input.payload,
  });
  const result = appendEvent(input.ledger, event);
  return {
    kind: result.kind,
    event: result.event,
    ledger: result.ledger,
    recorded_at: result.event.recorded_at,
  };
}

export function persistResolutionApplied(input: {
  ledger: Ledger;
  userId: string;
  payload: ResolutionAppliedPayload;
  localDate: DateString;
  timezone?: string;
  recordedAt: TimestampString;
  idempotency_key: string;
  eventId?: string;
}): PersistConfirmResult {
  const tz = resolveTimezone(input.timezone);
  const event = resolutionAppliedEvent({
    event_id: input.eventId,
    user_id: input.userId,
    recorded_at: input.recordedAt,
    seq: nextSeq(input.ledger.events),
    idempotency_key: input.idempotency_key,
    local_date: input.localDate,
    timezone: tz.timezone,
    timezone_fallback: tz.timezone_fallback,
    source: "player_confirmed",
    payload: input.payload,
  });
  const result = appendEvent(input.ledger, event);
  return {
    kind: result.kind,
    event: result.event,
    ledger: result.ledger,
    recorded_at: result.event.recorded_at,
  };
}

export function persistResolutionNotApplied(input: {
  ledger: Ledger;
  userId: string;
  payload: ResolutionNotAppliedPayload;
  localDate: DateString;
  timezone?: string;
  recordedAt: TimestampString;
  idempotency_key: string;
  eventId?: string;
}): PersistConfirmResult {
  const tz = resolveTimezone(input.timezone);
  const event = resolutionNotAppliedEvent({
    event_id: input.eventId,
    user_id: input.userId,
    recorded_at: input.recordedAt,
    seq: nextSeq(input.ledger.events),
    idempotency_key: input.idempotency_key,
    local_date: input.localDate,
    timezone: tz.timezone,
    timezone_fallback: tz.timezone_fallback,
    source: "player_confirmed",
    payload: input.payload,
  });
  const result = appendEvent(input.ledger, event);
  return {
    kind: result.kind,
    event: result.event,
    ledger: result.ledger,
    recorded_at: result.event.recorded_at,
  };
}

export function persistPendingClearedByOverride(input: {
  ledger: Ledger;
  userId: string;
  payload: PendingClearedByOverridePayload;
  localDate: DateString;
  timezone?: string;
  recordedAt: TimestampString;
  idempotency_key: string;
  eventId?: string;
}): PersistConfirmResult {
  const tz = resolveTimezone(input.timezone);
  const event = pendingClearedByOverrideEvent({
    event_id: input.eventId,
    user_id: input.userId,
    recorded_at: input.recordedAt,
    seq: nextSeq(input.ledger.events),
    idempotency_key: input.idempotency_key,
    local_date: input.localDate,
    timezone: tz.timezone,
    timezone_fallback: tz.timezone_fallback,
    source: "player_confirmed",
    payload: input.payload,
  });
  const result = appendEvent(input.ledger, event);
  return {
    kind: result.kind,
    event: result.event,
    ledger: result.ledger,
    recorded_at: result.event.recorded_at,
  };
}

/**
 * Per-workout merge: persisted ledger events win. Workouts with no
 * persisted set/workout events still project from `workout_sets` so
 * legacy logs stay readable.
 */
export function eventsFromPersistedOrWorkouts(
  workouts: readonly WorkoutWithExercises[],
  sets: readonly SetLike[],
  persisted: readonly LedgerEvent[],
  options: AdaptOptions,
): LedgerEvent[] {
  const covered = new Set<string>();
  for (const event of persisted) {
    const id = workoutIdOf(event);
    if (id) covered.add(id);
  }
  const legacy = workouts.filter((workout) => !covered.has(workout.id));
  const projected =
    legacy.length === 0 ? [] : eventsFromWorkouts(legacy, sets, options);
  return [...persisted, ...projected];
}

export function emptyWriteLedger(): Ledger {
  return emptyLedger();
}

const MISSING_RPC = /could not find the function|PGRST202|42883|schema cache|does not exist/i;
const UNIQUE_SET =
  /23505|duplicate key|unique constraint|workout_sets_exercise_set_index/i;

export function isMissingRpcError(error: unknown): boolean {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "object" && error != null && "message" in error
        ? String((error as { message: unknown }).message)
        : String(error);
  const code =
    typeof error === "object" && error != null && "code" in error
      ? String((error as { code: unknown }).code)
      : "";
  return MISSING_RPC.test(message) || code === "PGRST202" || code === "42883";
}

/**
 * Idempotent retry against
 * `UNIQUE (workout_exercise_id, set_index, COALESCE(side, ''))`.
 * A conflict means the set (and its MI event) already landed.
 */
export function isUniqueSetConflictError(error: unknown): boolean {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "object" && error != null && "message" in error
        ? String((error as { message: unknown }).message)
        : String(error);
  const code =
    typeof error === "object" && error != null && "code" in error
      ? String((error as { code: unknown }).code)
      : "";
  return code === "23505" || UNIQUE_SET.test(message);
}

export function writeErrorFromRpc(error: unknown): WorkoutWriteError | null {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "object" && error != null && "message" in error
        ? String((error as { message: unknown }).message)
        : String(error);
  if (
    /AS-64|WORKOUT_LOCKED|completed workouts cannot be (edited|modified or deleted)/i.test(
      message,
    )
  ) {
    const locked =
      /modified or deleted/i.test(message)
        ? "AS-64: completed workouts cannot be modified or deleted"
        : "AS-64: completed workouts cannot be edited";
    return new WorkoutWriteError("AS-64", locked);
  }
  if (/INVALID_CONFIRMATION/i.test(message)) {
    return new WorkoutWriteError("INVALID_CONFIRMATION", message);
  }
  if (/NOT_OWNER/i.test(message)) {
    return new WorkoutWriteError("NOT_OWNER", message);
  }
  if (/NOT_AUTHENTICATED/i.test(message)) {
    return new WorkoutWriteError("NOT_AUTHENTICATED", message);
  }
  return null;
}

export type MuscleIntelligenceEventRow = {
  event_id: string;
  user_id: string;
  event_type: string;
  recorded_at: string;
  seq: number;
  idempotency_key: string;
  local_date: string;
  timezone: string;
  source: string;
  rule_set_version?: string | null;
  classification_version?: string | null;
  payload: Record<string, unknown>;
};

export function ledgerEventFromRow(
  row: MuscleIntelligenceEventRow,
): LedgerEvent | null {
  const tz = resolveTimezone(row.timezone);
  const envelope = {
    event_id: row.event_id,
    user_id: row.user_id,
    recorded_at: row.recorded_at,
    seq: Number(row.seq),
    idempotency_key: row.idempotency_key,
    local_date: row.local_date,
    timezone: tz.timezone,
    timezone_fallback: tz.timezone_fallback,
    source: row.source,
    payload: row.payload,
  };
  switch (row.event_type) {
    case "set_logged":
    case "set_voided":
    case "workout_completed":
    case "workout_voided":
    case "identity_override":
    case "pending_resolution":
    case "resolution_applied":
    case "resolution_not_applied":
    case "pending_cleared_by_override":
      return { ...envelope, event_type: row.event_type } as LedgerEvent;
    default:
      return null;
  }
}
