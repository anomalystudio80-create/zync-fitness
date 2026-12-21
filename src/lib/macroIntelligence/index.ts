export {
  NUTRITION_RULE_SET_VERSION,
  SNAPSHOT_SCHEMA_VERSION,
  DEFAULT_TIMEZONE,
  KCAL_PER_KG,
  TREND_WINDOW_DAYS,
  MIN_WEIGH_INS,
  MIN_WEIGH_IN_SPAN_DAYS,
  MIN_CONFIRMED_LOG_DAYS,
  MIN_LOGGING_DAYS_PER_WEEK,
  MIN_AVG_DAY_TRUST,
  MIN_ADHERENCE_7D,
  MAX_WEEKLY_KCAL_STEP,
  WEEKLY_STEP_PCT,
  WEEKLY_STEP_HARD_PCT,
  TDEE_HOLD_BAND_KCAL,
  ADHERENCE_PROTEIN_WEIGHT,
  ADHERENCE_CALORIE_WEIGHT,
  ADHERENCE_PROTEIN_THRESHOLD,
  ADHERENCE_PARTIAL_MISS_SPAN,
  ADHERENCE_KCAL_HIT_BAND,
  PROTEIN_FLOOR_G_PER_KG,
  PROTEIN_FLOOR_GENERAL_G_PER_KG,
  MIN_DAILY_KCAL,
  BMR_FLOOR_FACTOR,
  MIN_TDEE_KCAL,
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

export {
  adaptiveTdee,
  tdeeRecommendations,
  proteinFloorPerKg,
  calorieFloorKcal,
  weeklyStepCap,
  mifflinBmr,
  objectiveTrendBand,
  adherenceScore7d,
  kcalWeightedDayTrust,
} from "@/lib/macroIntelligence/tdee";

export {
  eventsFromFuel,
  sourceTypeOf,
  confirmationOf,
  isUnconfirmedPhotoEstimate,
} from "@/lib/macroIntelligence/fromFuel";
export type { FuelAdaptOptions } from "@/lib/macroIntelligence/fromFuel";

export {
  buildMacroIntelligence,
  intelligenceFromFuelLogs,
  snapshotJson,
} from "@/lib/macroIntelligence/snapshot";

export { formatMacroIntelligence } from "@/lib/macroIntelligence/coach";

export { formatCombinedIntelligence, combinedCoachInsight } from "@/lib/macroIntelligence/combined";

export {
  localDateInZone,
  weekBounds,
  inLocalWeek,
  resolveTimezone,
} from "@/lib/macroIntelligence/weeks";

export type {
  LedgerEvent,
  MacroIntelligenceSnapshot,
  AdjustmentBlockedReason,
  TdeeAdjustment,
  MealItem,
  DailyMacroRow,
} from "@/lib/macroIntelligence/types";
export { CONFIRMATION_STATES } from "@/lib/macroIntelligence/types";
