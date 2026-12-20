import { orderedEvents } from "@/lib/macroIntelligence/ledger";
import type {
  LedgerEvent,
  MealItem,
  MealPortion,
  SourceType,
} from "@/lib/macroIntelligence/types";
import type { DateString, FuelSlot } from "@/types/database";

export type LiveMeal = {
  meal_id: string;
  local_date: DateString;
  timezone: string;
  slot: FuelSlot | null;
  raw_input: string;
  portion: MealPortion;
  items: MealItem[];
  voided: boolean;
};

/**
 * Soft-void + RF-1 snapshot fold. Hard deletes are never applied.
 * A later `meal_corrected` replaces the entire effective `items[]`.
 */
export function liveMeals(
  events: readonly LedgerEvent[],
  asOf?: Date | string,
): LiveMeal[] {
  const ordered = orderedEvents(events, asOf);
  const meals = new Map<string, LiveMeal>();
  const voided = new Set<string>();

  for (const event of ordered) {
    if (event.event_type === "meal_voided") {
      voided.add(event.payload.meal_id);
      const existing = meals.get(event.payload.meal_id);
      if (existing) existing.voided = true;
      continue;
    }

    if (event.event_type === "meal_logged") {
      meals.set(event.payload.meal_id, {
        meal_id: event.payload.meal_id,
        local_date: event.local_date,
        timezone: event.timezone,
        slot: event.payload.slot,
        raw_input: event.payload.raw_input,
        portion: event.payload.portion,
        items: cloneItems(event.payload.items),
        voided: voided.has(event.payload.meal_id),
      });
      continue;
    }

    if (event.event_type === "meal_corrected") {
      const existing = meals.get(event.payload.meal_id);
      if (existing) {
        existing.items = cloneItems(event.payload.items);
        existing.portion = { ...event.payload.portion };
      } else {
        meals.set(event.payload.meal_id, {
          meal_id: event.payload.meal_id,
          local_date: event.local_date,
          timezone: event.timezone,
          slot: null,
          raw_input: "",
          portion: { ...event.payload.portion },
          items: cloneItems(event.payload.items),
          voided: voided.has(event.payload.meal_id),
        });
      }
    }
  }

  return [...meals.values()].sort((a, b) => {
    if (a.local_date !== b.local_date) return a.local_date.localeCompare(b.local_date);
    return a.meal_id.localeCompare(b.meal_id);
  });
}

export function activeMeals(
  events: readonly LedgerEvent[],
  asOf?: Date | string,
): LiveMeal[] {
  return liveMeals(events, asOf).filter((meal) => !meal.voided);
}

export function flaggedMeals(
  events: readonly LedgerEvent[],
  asOf?: Date | string,
): Array<{
  meal_id: string;
  local_date: DateString;
  unconfirmed_item_count: number;
  source_types: SourceType[];
}> {
  const out: Array<{
    meal_id: string;
    local_date: DateString;
    unconfirmed_item_count: number;
    source_types: SourceType[];
  }> = [];
  for (const meal of activeMeals(events, asOf)) {
    const unconfirmed = meal.items.filter((item) => item.confirmation_state === "unconfirmed");
    if (unconfirmed.length === 0) continue;
    const source_types = [...new Set(unconfirmed.map((item) => item.source_type))];
    out.push({
      meal_id: meal.meal_id,
      local_date: meal.local_date,
      unconfirmed_item_count: unconfirmed.length,
      source_types,
    });
  }
  return out;
}

function cloneItems(items: readonly MealItem[]): MealItem[] {
  return items.map((item) => ({ ...item }));
}
