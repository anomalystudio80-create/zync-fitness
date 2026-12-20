import { createId } from "@/lib/id";
import { DEFAULT_TIMEZONE } from "@/lib/macroIntelligence/versions";
import type {
  LedgerEvent,
  LedgerEventType,
  LedgerSource,
  MacroTargetSetEvent,
  MealCorrectedEvent,
  MealLoggedEvent,
  MealVoidedEvent,
  WeighInLoggedEvent,
} from "@/lib/macroIntelligence/types";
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
  source: LedgerSource;
  payload: P;
} {
  return {
    event_id: input.event_id ?? createId(),
    user_id: input.user_id,
    event_type: input.event_type,
    recorded_at: input.recorded_at,
    seq: input.seq,
    idempotency_key: input.idempotency_key,
    local_date: input.local_date,
    timezone: input.timezone ?? DEFAULT_TIMEZONE,
    source: input.source,
    payload: input.payload,
  };
}

type EventDraft<T extends LedgerEvent> = Omit<T, "event_type" | "event_id"> & {
  event_type?: T["event_type"];
  event_id?: string;
};

export function mealLoggedEvent(input: EventDraft<MealLoggedEvent>): MealLoggedEvent {
  return envelope({ ...input, event_type: "meal_logged" }) as MealLoggedEvent;
}

export function mealCorrectedEvent(
  input: EventDraft<MealCorrectedEvent>,
): MealCorrectedEvent {
  return envelope({ ...input, event_type: "meal_corrected" }) as MealCorrectedEvent;
}

export function mealVoidedEvent(input: EventDraft<MealVoidedEvent>): MealVoidedEvent {
  return envelope({ ...input, event_type: "meal_voided" }) as MealVoidedEvent;
}

export function macroTargetSetEvent(
  input: EventDraft<MacroTargetSetEvent>,
): MacroTargetSetEvent {
  return envelope({ ...input, event_type: "macro_target_set" }) as MacroTargetSetEvent;
}

export function weighInLoggedEvent(
  input: EventDraft<WeighInLoggedEvent>,
): WeighInLoggedEvent {
  return envelope({ ...input, event_type: "weigh_in_logged" }) as WeighInLoggedEvent;
}
