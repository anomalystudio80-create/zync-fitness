export {
  NUTRITION_RULE_SET_VERSION,
  SNAPSHOT_SCHEMA_VERSION,
  DEFAULT_TIMEZONE,
  KCAL_PER_KG,
  TREND_WINDOW_DAYS,
  MIN_WEIGH_INS,
  MIN_WEIGH_IN_SPAN_DAYS,
  MIN_CONFIRMED_LOG_DAYS,
  MAX_WEEKLY_KCAL_STEP,
  TDEE_HOLD_BAND_KCAL,
  PROTEIN_FLOOR_G_PER_KG,
} from "@/lib/macroIntelligence/versions";

export {
  emptyLedger,
  appendEvent,
  orderedEvents,
  nextSeq,
  mealLoggedEvent,
  mealCorrectedEvent,
  mealVoidedEvent,
  macroTargetSetEvent,
  weighInLoggedEvent,
} from "@/lib/macroIntelligence/ledger";

export { isVerifiedItem, isFlaggedEstimate, describeRejectedItem } from "@/lib/macroIntelligence/trust";

export { liveMeals, activeMeals, flaggedMeals } from "@/lib/macroIntelligence/meals";

export {
  dailyRow,
  dailyRows,
  rolling7d,
  weeklyAverage,
  latestTarget,
  liveWeighIns,
  totalsFromMeals,
} from "@/lib/macroIntelligence/averages";

export { adaptiveTdee, tdeeRecommendations } from "@/lib/macroIntelligence/tdee";

export { eventsFromFuel, sourceTypeOf, confirmationOf } from "@/lib/macroIntelligence/fromFuel";
export type { FuelAdaptOptions } from "@/lib/macroIntelligence/fromFuel";

export {
  buildMacroIntelligence,
  intelligenceFromFuelLogs,
  snapshotJson,
} from "@/lib/macroIntelligence/snapshot";

export { formatMacroIntelligence } from "@/lib/macroIntelligence/coach";

export { formatCombinedIntelligence, combinedCoachInsight } from "@/lib/macroIntelligence/combined";

export { localDateInZone, weekBounds, inLocalWeek } from "@/lib/macroIntelligence/weeks";

export type {
  LedgerEvent,
  MacroIntelligenceSnapshot,
  AdjustmentBlockedReason,
  TdeeAdjustment,
  MealItem,
  DailyMacroRow,
} from "@/lib/macroIntelligence/types";
