import type { DateString } from "@/types/database";
import type { DayNutritionStatus, MealItemV1, MealSlotV1, N1LedgerEventType } from "@/lib/nutritionIntelligence/types";

export type NutritionLedgerEventV1 = {
  event_id: string;
  user_id: string;
  event_type: N1LedgerEventType;
  recorded_at: string;
  seq: number;
  idempotency_key: string;
  local_date: DateString;
  timezone?: string | null;
  meal_id?: string | null;
  meal_revision?: number | null;
  payload: Record<string, unknown>;
};

export type ActiveMealV1 = {
  meal_id: string;
  meal_revision: number;
  local_date: DateString;
  timezone: string;
  slot: MealSlotV1 | null;
  eaten_at: string | null;
  items: MealItemV1[];
  live: boolean;
  last_event_type: N1LedgerEventType;
  last_event_id: string;
  last_seq: number;
};

export type MacroTargetSetV1 = {
  event_id: string;
  seq: number;
  recorded_at: string;
  effective_local_date: DateString;
  calories: number;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  target_source: "formula_v1" | "user_custom";
  objective_at_set?: string | null;
};

export type DayStatusMarkV1 = {
  local_date: DateString;
  status: DayNutritionStatus;
  seq: number;
  recorded_at: string;
};

function asOfMs(asOf?: Date | string): number {
  if (asOf == null) return Number.POSITIVE_INFINITY;
  const t = typeof asOf === "string" ? Date.parse(asOf) : asOf.getTime();
  return Number.isFinite(t) ? t : Number.POSITIVE_INFINITY;
}

export function orderedNutritionEvents(
  events: readonly NutritionLedgerEventV1[],
  asOf?: Date | string,
): NutritionLedgerEventV1[] {
  const cutoff = asOfMs(asOf);
  return events
    .filter((event) => Date.parse(event.recorded_at) <= cutoff)
    .slice()
    .sort((a, b) => {
      const ta = Date.parse(a.recorded_at);
      const tb = Date.parse(b.recorded_at);
      if (ta !== tb) return ta - tb;
      return a.seq - b.seq;
    });
}

function cloneItems(items: unknown): MealItemV1[] {
  if (!Array.isArray(items)) return [];
  return items.map((item) => ({ ...(item as MealItemV1) }));
}

function payloadLocalDate(event: NutritionLedgerEventV1): DateString {
  const fromPayload = event.payload.local_date;
  if (typeof fromPayload === "string" && /^\d{4}-\d{2}-\d{2}$/.test(fromPayload)) {
    return fromPayload;
  }
  return event.local_date;
}

function payloadSlot(payload: Record<string, unknown>): MealSlotV1 | null {
  const slot = payload.slot;
  if (
    slot === "breakfast" ||
    slot === "lunch" ||
    slot === "dinner" ||
    slot === "snack" ||
    slot === "pre_workout" ||
    slot === "post_workout"
  ) {
    return slot;
  }
  return null;
}

/**
 * Fold append-only meal lifecycle in (recorded_at, seq) order.
 * meal_restored uses the restored pre-void snapshot in payload.items.
 */
export function projectActiveMeals(
  events: readonly NutritionLedgerEventV1[],
  asOf?: Date | string,
): ActiveMealV1[] {
  const ordered = orderedNutritionEvents(events, asOf);
  const meals = new Map<string, ActiveMealV1>();

  for (const event of ordered) {
    if (
      event.event_type !== "meal_logged" &&
      event.event_type !== "meal_corrected" &&
      event.event_type !== "meal_voided" &&
      event.event_type !== "meal_restored"
    ) {
      continue;
    }
    const mealId = event.meal_id ?? (typeof event.payload.meal_id === "string" ? event.payload.meal_id : null);
    if (!mealId) continue;
    const existing = meals.get(mealId);
    const revision = event.meal_revision ?? (existing ? existing.meal_revision + 1 : 1);
    const items = cloneItems(event.payload.items);
    const localDate = payloadLocalDate(event);
    const timezone =
      (typeof event.payload.recorded_timezone === "string" && event.payload.recorded_timezone) ||
      event.timezone ||
      "America/Bogota";
    const eatenAt = typeof event.payload.eaten_at === "string" ? event.payload.eaten_at : null;
    const slot = payloadSlot(event.payload);

    if (event.event_type === "meal_voided") {
      if (existing) {
        existing.live = false;
        existing.meal_revision = revision;
        existing.last_event_type = event.event_type;
        existing.last_event_id = event.event_id;
        existing.last_seq = event.seq;
      }
      continue;
    }

    if (event.event_type === "meal_logged") {
      meals.set(mealId, {
        meal_id: mealId,
        meal_revision: revision,
        local_date: localDate,
        timezone,
        slot,
        eaten_at: eatenAt,
        items,
        live: true,
        last_event_type: event.event_type,
        last_event_id: event.event_id,
        last_seq: event.seq,
      });
      continue;
    }

    if (event.event_type === "meal_corrected" || event.event_type === "meal_restored") {
      const snapshotItems = items.length > 0 ? items : existing?.items ?? [];
      meals.set(mealId, {
        meal_id: mealId,
        meal_revision: revision,
        local_date: localDate,
        timezone,
        slot: slot ?? existing?.slot ?? null,
        eaten_at: eatenAt ?? existing?.eaten_at ?? null,
        items: snapshotItems,
        live: true,
        last_event_type: event.event_type,
        last_event_id: event.event_id,
        last_seq: event.seq,
      });
    }
  }

  return [...meals.values()]
    .filter((meal) => meal.live)
    .sort((a, b) => {
      if (a.local_date !== b.local_date) return a.local_date.localeCompare(b.local_date);
      return a.meal_id.localeCompare(b.meal_id);
    });
}

export function projectDayStatuses(
  events: readonly NutritionLedgerEventV1[],
  asOf?: Date | string,
): Map<DateString, DayStatusMarkV1> {
  const ordered = orderedNutritionEvents(events, asOf);
  const latest = new Map<DateString, DayStatusMarkV1>();
  for (const event of ordered) {
    if (event.event_type !== "day_status_marked") continue;
    const status = event.payload.status;
    if (
      status !== "complete_confirmed" &&
      status !== "incomplete_marked" &&
      status !== "fasted" &&
      status !== "status_cleared"
    ) {
      continue;
    }
    const localDate = payloadLocalDate(event);
    latest.set(localDate, {
      local_date: localDate,
      status,
      seq: event.seq,
      recorded_at: event.recorded_at,
    });
  }
  return latest;
}

export function effectiveDayStatus(
  marks: Map<DateString, DayStatusMarkV1>,
  localDate: DateString,
): Exclude<DayNutritionStatus, "status_cleared"> | null {
  const mark = marks.get(localDate);
  if (!mark || mark.status === "status_cleared") return null;
  return mark.status;
}

export function projectTargetHistory(
  events: readonly NutritionLedgerEventV1[],
  asOf?: Date | string,
): MacroTargetSetV1[] {
  const ordered = orderedNutritionEvents(events, asOf);
  const targets: MacroTargetSetV1[] = [];
  for (const event of ordered) {
    if (event.event_type !== "macro_target_set") continue;
    const calories = Number(event.payload.calories);
    if (!Number.isFinite(calories)) continue;
    const effective =
      typeof event.payload.effective_local_date === "string"
        ? event.payload.effective_local_date
        : event.local_date;
    const source = event.payload.target_source === "formula_v1" ? "formula_v1" : "user_custom";
    targets.push({
      event_id: event.event_id,
      seq: event.seq,
      recorded_at: event.recorded_at,
      effective_local_date: effective as DateString,
      calories,
      protein_g: event.payload.protein_g == null ? null : Number(event.payload.protein_g),
      carbs_g: event.payload.carbs_g == null ? null : Number(event.payload.carbs_g),
      fat_g: event.payload.fat_g == null ? null : Number(event.payload.fat_g),
      target_source: source,
      objective_at_set: typeof event.payload.objective_at_set === "string" ? event.payload.objective_at_set : null,
    });
  }
  return targets;
}

/**
 * Immutable point-in-time target for local date D: latest macro_target_set
 * with effective_local_date <= D. Changing today's target never rewrites D.
 */
export function targetAsOfDate(
  targets: readonly MacroTargetSetV1[],
  localDate: DateString,
): MacroTargetSetV1 | null {
  let best: MacroTargetSetV1 | null = null;
  for (const target of targets) {
    if (target.effective_local_date > localDate) continue;
    if (
      !best ||
      target.effective_local_date > best.effective_local_date ||
      (target.effective_local_date === best.effective_local_date &&
        (Date.parse(target.recorded_at) > Date.parse(best.recorded_at) ||
          (target.recorded_at === best.recorded_at && target.seq > best.seq)))
    ) {
      best = target;
    }
  }
  return best;
}

export function maxSeq(events: readonly NutritionLedgerEventV1[], asOf?: Date | string): number {
  const ordered = orderedNutritionEvents(events, asOf);
  if (ordered.length === 0) return 0;
  return ordered[ordered.length - 1]!.seq;
}
