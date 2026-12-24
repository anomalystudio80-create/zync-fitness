import type { DateString } from "@/types/database";
import { dailyRowsForRange, type DailyNutritionRow } from "@/lib/nutritionIntelligence/daily";
import { maxSeq, projectActiveMeals, type NutritionLedgerEventV1 } from "@/lib/nutritionIntelligence/ledger";
import { ADAPTIVE_TDEE_ENABLED, NUTRITION_RULE_SET_VERSION_V1_1 } from "@/lib/nutritionIntelligence/versions";
import { weeklyNutritionSummary, type WeeklyNutritionSummary } from "@/lib/nutritionIntelligence/weekly";

export type NutritionIntelligenceSnapshotV11 = {
  schema_version: 1;
  ruleset_version: typeof NUTRITION_RULE_SET_VERSION_V1_1;
  as_of: string;
  local_date: DateString;
  timezone: string;
  week: WeeklyNutritionSummary;
  today: DailyNutritionRow;
  live_meal_count: number;
  max_seq: number;
  adaptive_tdee_enabled: false;
  autonomous_calorie_prescription_enabled: false;
};

export function buildNutritionIntelligence(input: {
  events: readonly NutritionLedgerEventV1[];
  localDate: DateString;
  timezone?: string;
  asOf?: Date | string;
}): NutritionIntelligenceSnapshotV11 {
  const asOf = input.asOf ?? new Date();
  const asOfIso = typeof asOf === "string" ? asOf : asOf.toISOString();
  const week = weeklyNutritionSummary(input.events, input.localDate, asOf);
  const today = week.days.find((d) => d.local_date === input.localDate) ?? dailyRowsForRange(input.events, input.localDate, input.localDate, asOf)[0]!;
  void ADAPTIVE_TDEE_ENABLED;
  return {
    schema_version: 1,
    ruleset_version: NUTRITION_RULE_SET_VERSION_V1_1,
    as_of: asOfIso,
    local_date: input.localDate,
    timezone: input.timezone ?? "America/Bogota",
    week,
    today,
    live_meal_count: projectActiveMeals(input.events, asOf).length,
    max_seq: maxSeq(input.events, asOf),
    adaptive_tdee_enabled: false,
    autonomous_calorie_prescription_enabled: false,
  };
}
