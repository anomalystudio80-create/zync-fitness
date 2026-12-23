import { createId } from "@/lib/id";
import { resolveTimezone } from "@/lib/muscleIntelligence/weeks";
import type {
  IdentityOverrideEvent,
  LedgerEvent,
  LedgerEventType,
  LedgerSource,
  PendingClearedByOverrideEvent,
  PendingResolutionEvent,
  ResolutionAppliedEvent,
  ResolutionNotAppliedEvent,
  SetLoggedEvent,
  SetVoidedEvent,
  WorkoutCompletedEvent,
  WorkoutVoidedEvent,
} from "@/lib/muscleIntelligence/types";
import type { DateString, TimestampString } from "@/types/database";

export type Ledger = {
  events: LedgerEvent[];
};

export function emptyLedger(): Ledger {
  return { events: [] };
}

function sortKey(event: LedgerEvent): string {
  return `${event.recorded_at}\0${String(event.seq).padStart(16, "0")}\0${event.event_id}`;
}

/** Replay order: `(recorded_at, seq)`, then event_id for stability. */
export function orderedEvents(
  events: readonly LedgerEvent[],
  asOf?: Date | string,
): LedgerEvent[] {
  const cutoff =
    asOf == null
      ? null
      : typeof asOf === "string"
        ? asOf
        : asOf.toISOString();
  return [...events]
    .filter((event) => cutoff == null || event.recorded_at <= cutoff)
    .sort((a, b) => sortKey(a).localeCompare(sortKey(b)));
}

export function nextSeq(events: readonly LedgerEvent[]): number {
  let max = 0;
  for (const event of events) {
    if (event.seq > max) max = event.seq;
  }
  return max + 1;
}

export type AppendResult =
  | { kind: "appended"; event: LedgerEvent; ledger: Ledger }
  | { kind: "duplicate"; event: LedgerEvent; ledger: Ledger };

/**
 * Append-only write. A retry with the same `(user_id, idempotency_key)`
 * returns the stored event and does not bump `seq`.
 */
export function appendEvent(
  ledger: Ledger,
  event: LedgerEvent,
): AppendResult {
  const duplicate = ledger.events.find(
    (row) =>
      row.user_id === event.user_id &&
      row.idempotency_key === event.idempotency_key,
  );
  if (duplicate) return { kind: "duplicate", event: duplicate, ledger };
  return {
    kind: "appended",
    event,
    ledger: { events: [...ledger.events, event] },
  };
}

function envelope<T extends LedgerEventType, P>(input: {
  user_id: string;
  event_type: T;
  payload: P;
  local_date: DateString;
  timezone?: string;
  timezone_fallback?: boolean;
  source: LedgerSource;
  idempotency_key: string;
  recorded_at: TimestampString;
  seq: number;
  event_id?: string;
}): {
  event_id: string;
  user_id: string;
  event_type: T;
  recorded_at: TimestampString;
  seq: number;
  idempotency_key: string;
  local_date: DateString;
  timezone: string;
  timezone_fallback: boolean;
  source: LedgerSource;
  payload: P;
} {
  const tz = resolveTimezone(input.timezone);
  return {
    event_id: input.event_id ?? createId(),
    user_id: input.user_id,
    event_type: input.event_type,
    recorded_at: input.recorded_at,
    seq: input.seq,
    idempotency_key: input.idempotency_key,
    local_date: input.local_date,
    timezone: tz.timezone,
    timezone_fallback: input.timezone_fallback ?? tz.timezone_fallback,
    source: input.source,
    payload: input.payload,
  };
}

type EventDraft<T extends LedgerEvent> = Omit<
  T,
  "event_type" | "event_id" | "timezone" | "timezone_fallback"
> & {
  event_type?: T["event_type"];
  event_id?: string;
  timezone?: string;
  timezone_fallback?: boolean;
};

export function setLoggedEvent(input: EventDraft<SetLoggedEvent>): SetLoggedEvent {
  return envelope({ ...input, event_type: "set_logged" }) as SetLoggedEvent;
}

export function setVoidedEvent(input: EventDraft<SetVoidedEvent>): SetVoidedEvent {
  return envelope({ ...input, event_type: "set_voided" }) as SetVoidedEvent;
}

export function workoutCompletedEvent(
  input: EventDraft<WorkoutCompletedEvent>,
): WorkoutCompletedEvent {
  return envelope({ ...input, event_type: "workout_completed" }) as WorkoutCompletedEvent;
}

export function workoutVoidedEvent(
  input: EventDraft<WorkoutVoidedEvent>,
): WorkoutVoidedEvent {
  return envelope({ ...input, event_type: "workout_voided" }) as WorkoutVoidedEvent;
}

export function identityOverrideEvent(
  input: EventDraft<IdentityOverrideEvent>,
): IdentityOverrideEvent {
  return envelope({ ...input, event_type: "identity_override" }) as IdentityOverrideEvent;
}

export function pendingResolutionEvent(
  input: EventDraft<PendingResolutionEvent>,
): PendingResolutionEvent {
  return envelope({
    ...input,
    event_type: "pending_resolution",
  }) as PendingResolutionEvent;
}

export function resolutionAppliedEvent(
  input: EventDraft<ResolutionAppliedEvent>,
): ResolutionAppliedEvent {
  return envelope({
    ...input,
    event_type: "resolution_applied",
  }) as ResolutionAppliedEvent;
}

export function resolutionNotAppliedEvent(
  input: EventDraft<ResolutionNotAppliedEvent>,
): ResolutionNotAppliedEvent {
  return envelope({
    ...input,
    event_type: "resolution_not_applied",
  }) as ResolutionNotAppliedEvent;
}

export function pendingClearedByOverrideEvent(
  input: EventDraft<PendingClearedByOverrideEvent>,
): PendingClearedByOverrideEvent {
  return envelope({
    ...input,
    event_type: "pending_cleared_by_override",
  }) as PendingClearedByOverrideEvent;
}

export type PendingResolutionStatus =
  | "pending"
  | "applied"
  | "resolution_not_applied"
  | "cleared_by_override";

export type PendingResolutionState = {
  exercise_instance_id: string;
  pending_event_id: string;
  status: PendingResolutionStatus;
};

/**
 * K-2 reducer. `pending_resolution` is never folded into K-3
 * `conflict_unknown` — those event types stay independent.
 */
export function pendingResolutionState(
  events: readonly LedgerEvent[],
  instanceId: string,
  asOf?: Date | string,
): PendingResolutionState | null {
  const ordered = orderedEvents(events, asOf);
  let latest: PendingResolutionState | null = null;
  for (const event of ordered) {
    if (event.event_type === "pending_resolution") {
      if (event.payload.exercise_instance_id !== instanceId) continue;
      latest = {
        exercise_instance_id: instanceId,
        pending_event_id: event.event_id,
        status: "pending",
      };
    } else if (event.event_type === "resolution_applied") {
      if (event.payload.exercise_instance_id !== instanceId) continue;
      latest = {
        exercise_instance_id: instanceId,
        pending_event_id: event.payload.pending_event_id,
        status: "applied",
      };
    } else if (event.event_type === "resolution_not_applied") {
      if (event.payload.exercise_instance_id !== instanceId) continue;
      latest = {
        exercise_instance_id: instanceId,
        pending_event_id: event.payload.pending_event_id,
        status: "resolution_not_applied",
      };
    } else if (event.event_type === "pending_cleared_by_override") {
      if (event.payload.exercise_instance_id !== instanceId) continue;
      latest = {
        exercise_instance_id: instanceId,
        pending_event_id: event.payload.pending_event_id,
        status: "cleared_by_override",
      };
    }
  }
  return latest;
}

export function isPendingResolutionOpen(
  events: readonly LedgerEvent[],
  instanceId: string,
  asOf?: Date | string,
): boolean {
  return pendingResolutionState(events, instanceId, asOf)?.status === "pending";
}

export function workoutIdOf(event: LedgerEvent): string | null {
  const payload = event.payload as { workout_id?: unknown };
  return typeof payload.workout_id === "string" ? payload.workout_id : null;
}

export type LiveSet = SetLoggedEvent & { voided: boolean };

/**
 * Soft-void projection. Hard deletes are never applied — a `set_voided` or
 * `workout_voided` event only flags the original rows.
 */
export function liveSets(
  events: readonly LedgerEvent[],
  asOf?: Date | string,
): LiveSet[] {
  const ordered = orderedEvents(events, asOf);
  const voidedSets = new Set<string>();
  const voidedWorkouts = new Set<string>();
  for (const event of ordered) {
    if (event.event_type === "set_voided") {
      voidedSets.add(event.payload.voided_event_id);
    }
    if (event.event_type === "workout_voided") {
      voidedWorkouts.add(event.payload.workout_id);
    }
  }
  const live: LiveSet[] = [];
  for (const event of ordered) {
    if (event.event_type !== "set_logged") continue;
    const voided =
      voidedSets.has(event.event_id) ||
      voidedWorkouts.has(event.payload.workout_id);
    live.push({ ...event, voided });
  }
  return live;
}

export function latestOverride(
  events: readonly LedgerEvent[],
  instanceId: string,
  asOf?: Date | string,
): IdentityOverrideEvent | null {
  const ordered = orderedEvents(events, asOf);
  let latest: IdentityOverrideEvent | null = null;
  for (const event of ordered) {
    if (event.event_type !== "identity_override") continue;
    if (event.payload.exercise_instance_id !== instanceId) continue;
    latest = event;
  }
  return latest;
}

export function completedWorkoutIds(
  events: readonly LedgerEvent[],
  asOf?: Date | string,
): Set<string> {
  const ordered = orderedEvents(events, asOf);
  const voided = new Set<string>();
  const completed = new Set<string>();
  for (const event of ordered) {
    if (event.event_type === "workout_voided") {
      voided.add(event.payload.workout_id);
      completed.delete(event.payload.workout_id);
    }
    if (event.event_type === "workout_completed" && !voided.has(event.payload.workout_id)) {
      completed.add(event.payload.workout_id);
    }
  }
  return completed;
}
