import { addDays } from "@/lib/calendar";
import {
  dailyRow,
  dailyRows,
  liveWeighIns,
  rolling7d,
  weeklyAverage,
} from "@/lib/macroIntelligence/averages";
import { activeMeals, flaggedMeals } from "@/lib/macroIntelligence/meals";
import { adaptiveTdee, tdeeRecommendations } from "@/lib/macroIntelligence/tdee";
import {
  NUTRITION_RULE_SET_VERSION,
  SNAPSHOT_SCHEMA_VERSION,
  TREND_WINDOW_DAYS,
} from "@/lib/macroIntelligence/versions";
import { localDateInZone, resolveTimezone, weekBounds } from "@/lib/macroIntelligence/weeks";
import { eventsFromFuel, type FuelAdaptOptions } from "@/lib/macroIntelligence/fromFuel";
import type { LedgerEvent, MacroIntelligenceSnapshot } from "@/lib/macroIntelligence/types";
import type { FuelEntry, FuelTarget, Objective } from "@/types/database";
import type { TdeeProfile } from "@/lib/macroIntelligence/tdee";

export type SnapshotInput = {
  events: readonly LedgerEvent[];
  now?: Date;
  timezone?: string;
  objective?: Objective | null;
  profile?: TdeeProfile | null;
};

export function intelligenceFromFuelLogs(input: {
  userId: string;
  entries: readonly FuelEntry[];
  target?: FuelTarget | null;
  now?: Date;
  timezone?: string;
  objective?: Objective | null;
  profile?: TdeeProfile | null;
}): MacroIntelligenceSnapshot {
  const now = input.now ?? new Date();
  const events = eventsFromFuel(input.entries, input.target ?? null, {
    userId: input.userId,
    timezone: input.timezone,
    asOf: now,
  } satisfies FuelAdaptOptions);
  return buildMacroIntelligence({
    events,
    now,
    timezone: input.timezone,
    objective: input.objective,
    profile: input.profile,
  });
}

/**
 * Single source of truth for Fuel intelligence + Coach. Pure: same
 * events + same `as of` + same `ruleset_version` → byte-identical JSON.
 */
export function buildMacroIntelligence(input: SnapshotInput): MacroIntelligenceSnapshot {
  const tz = resolveTimezone(input.timezone);
  const timezone = tz.timezone;
  const now = input.now ?? new Date();
  const asOf = now.toISOString();
  const localDate = localDateInZone(now, timezone);
  const week = weekBounds(localDate);
  const from14 = addDays(localDate, -(TREND_WINDOW_DAYS - 1));
  const meals = activeMeals(input.events, now);
  const today = dailyRow(localDate, meals);
  const days = dailyRows(input.events, from14, localDate, now);
  const tdee = adaptiveTdee({
    events: input.events,
    onDate: localDate,
    asOf: now,
    objective: input.objective ?? null,
    // B3: pass profile so the calorie floor is max(1400, BMR * 1.1)
    // instead of always falling back to 1400.
    profile: input.profile ?? null,
  });

  return {
    schema_version: SNAPSHOT_SCHEMA_VERSION,
    ruleset_version: NUTRITION_RULE_SET_VERSION,
    as_of: asOf,
    local_date: localDate,
    timezone,
    timezone_fallback: tz.timezone_fallback,
    week,
    profile: { objective: input.objective ?? null },
    today,
    days,
    rolling_7d: rolling7d(input.events, localDate, now),
    weekly: weeklyAverage(input.events, localDate, now),
    weigh_ins: liveWeighIns(input.events, from14, localDate, now),
    flagged_meals: flaggedMeals(input.events, now),
    tdee,
    recommendations: tdeeRecommendations(tdee),
    coach_rules: {
      numbers_source: "engine_only",
      may_write_nutrition_ledger: false,
    },
  };
}

/** Stable JSON for determinism tests. */
export function snapshotJson(snapshot: MacroIntelligenceSnapshot): string {
  return `${JSON.stringify(snapshot, replacer)}\n`;
}

function replacer(_key: string, value: unknown): unknown {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value as object).sort()) {
      sorted[key] = (value as Record<string, unknown>)[key];
    }
    return sorted;
  }
  return value;
}
