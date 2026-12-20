import { addDays } from "@/lib/calendar";
import { isVerifiedItem } from "@/lib/macroIntelligence/trust";
import { weekBounds } from "@/lib/macroIntelligence/weeks";
import { activeMeals, type LiveMeal } from "@/lib/macroIntelligence/meals";
import { orderedEvents } from "@/lib/macroIntelligence/ledger";
import type {
  DailyMacroRow,
  LedgerEvent,
  MacroTotals,
  WindowAverage,
} from "@/lib/macroIntelligence/types";
import type { DateString } from "@/types/database";

export function emptyTotals(): MacroTotals {
  return { calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0 };
}

export function addTotals(a: MacroTotals, b: MacroTotals): MacroTotals {
  return {
    calories: a.calories + b.calories,
    protein_g: a.protein_g + b.protein_g,
    carbs_g: a.carbs_g + b.carbs_g,
    fat_g: a.fat_g + b.fat_g,
  };
}

export function scaleTotals(totals: MacroTotals, factor: number): MacroTotals {
  return {
    calories: round1(totals.calories * factor),
    protein_g: round1(totals.protein_g * factor),
    carbs_g: round1(totals.carbs_g * factor),
    fat_g: round1(totals.fat_g * factor),
  };
}

export function totalsFromMeals(
  meals: readonly LiveMeal[],
  verified: boolean,
): MacroTotals {
  const totals = emptyTotals();
  for (const meal of meals) {
    for (const item of meal.items) {
      if (isVerifiedItem(item) !== verified) continue;
      totals.calories += item.calories;
      totals.protein_g += item.protein_g;
      totals.carbs_g += item.carbs_g;
      totals.fat_g += item.fat_g;
    }
  }
  return totals;
}

export function dailyRow(
  localDate: DateString,
  meals: readonly LiveMeal[],
): DailyMacroRow {
  const onDay = meals.filter((meal) => meal.local_date === localDate);
  const confirmed_item_count = onDay.reduce(
    (sum, meal) => sum + meal.items.filter(isVerifiedItem).length,
    0,
  );
  const unconfirmed_item_count = onDay.reduce(
    (sum, meal) =>
      sum + meal.items.filter((item) => item.confirmation_state === "unconfirmed").length,
    0,
  );
  return {
    local_date: localDate,
    verified: totalsFromMeals(onDay, true),
    flagged: totalsFromMeals(onDay, false),
    logged_meal_count: onDay.length,
    confirmed_item_count,
    unconfirmed_item_count,
    has_confirmed_intake: confirmed_item_count > 0,
    day_trust:
      confirmed_item_count + unconfirmed_item_count === 0
        ? 0
        : confirmed_item_count / (confirmed_item_count + unconfirmed_item_count),
  };
}

export function dailyRows(
  events: readonly LedgerEvent[],
  from: DateString,
  to: DateString,
  asOf?: Date | string,
): DailyMacroRow[] {
  const meals = activeMeals(events, asOf);
  const rows: DailyMacroRow[] = [];
  let cursor = from;
  while (cursor <= to) {
    rows.push(dailyRow(cursor, meals));
    cursor = addDays(cursor, 1);
  }
  return rows;
}

/**
 * 7-day rolling window ending on `onDate`, computed on read.
 * Missing days stay in the denominator (honest empty days).
 */
export function rolling7d(
  events: readonly LedgerEvent[],
  onDate: DateString,
  asOf?: Date | string,
): WindowAverage {
  const from = addDays(onDate, -6);
  return averageWindow(events, from, onDate, asOf);
}

/** Sunday–Saturday week containing `onDate`, computed on read. */
export function weeklyAverage(
  events: readonly LedgerEvent[],
  onDate: DateString,
  asOf?: Date | string,
): WindowAverage {
  const week = weekBounds(onDate);
  return averageWindow(events, week.from, week.to, asOf);
}

export function averageWindow(
  events: readonly LedgerEvent[],
  from: DateString,
  to: DateString,
  asOf?: Date | string,
): WindowAverage {
  const rows = dailyRows(events, from, to, asOf);
  const days = rows.length;
  const logged_days = rows.filter((row) => row.logged_meal_count > 0).length;
  const confirmed_days = rows.filter((row) => row.has_confirmed_intake).length;
  const sum = rows.reduce((acc, row) => addTotals(acc, row.verified), emptyTotals());
  const factor = days > 0 ? 1 / days : 0;
  return {
    from,
    to,
    days,
    logged_days,
    confirmed_days,
    average_verified: scaleTotals(sum, factor),
  };
}

export function latestTarget(
  events: readonly LedgerEvent[],
  onDate: DateString,
  asOf?: Date | string,
): MacroTotals | null {
  const ordered = orderedEvents(events, asOf);
  let latest: MacroTotals | null = null;
  let latestDate = "";
  let latestSeq = -1;
  for (const event of ordered) {
    if (event.event_type !== "macro_target_set") continue;
    const effective = event.payload.effective_local_date;
    if (effective > onDate) continue;
    if (
      effective > latestDate ||
      (effective === latestDate && event.seq >= latestSeq)
    ) {
      latestDate = effective;
      latestSeq = event.seq;
      latest = {
        calories: event.payload.calories,
        protein_g: event.payload.protein_g,
        carbs_g: event.payload.carbs_g,
        fat_g: event.payload.fat_g,
      };
    }
  }
  return latest;
}

export function liveWeighIns(
  events: readonly LedgerEvent[],
  from: DateString,
  to: DateString,
  asOf?: Date | string,
): Array<{ local_date: DateString; weight_kg: number }> {
  const ordered = orderedEvents(events, asOf);
  const byDate = new Map<DateString, { local_date: DateString; weight_kg: number; seq: number }>();
  for (const event of ordered) {
    if (event.event_type !== "weigh_in_logged") continue;
    if (event.local_date < from || event.local_date > to) continue;
    const existing = byDate.get(event.local_date);
    if (!existing || event.seq >= existing.seq) {
      byDate.set(event.local_date, {
        local_date: event.local_date,
        weight_kg: event.payload.weight_kg,
        seq: event.seq,
      });
    }
  }
  return [...byDate.values()]
    .sort((a, b) => a.local_date.localeCompare(b.local_date))
    .map(({ local_date, weight_kg }) => ({ local_date, weight_kg }));
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}
