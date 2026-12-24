export {
  NUTRITION_RULE_SET_VERSION_V1_1,
  NUTRITION_SNAPSHOT_SCHEMA_VERSION,
  NUTRITION_CATALOG_VERSION,
  DEFAULT_NUTRITION_TIMEZONE,
  MIN_DAILY_KCAL_FLOOR,
  CUSTOM_KCAL_HARD_FLOOR,
  BMR_FLOOR_FACTOR_V1_1,
  DEFAULT_ACTIVITY_FACTOR,
  MIN_WEEKLY_SUFFICIENT_DAYS,
  PROTEIN_CAP_G,
  KCAL_MACRO_RECONCILE_TOLERANCE,
  EVIDENCE_HEURISTIC_WEIGHTS,
  ADAPTIVE_TDEE_ENABLED,
  AUTONOMOUS_CALORIE_PRESCRIPTION_ENABLED,
  MIN_WEEKLY_AFFIRMED_DAYS,
  FINGERPRINT_KCAL_BUCKET,
  FINGERPRINT_GRAM_BUCKET,
  FINGERPRINT_RATIO_BUCKET,
} from "@/lib/nutritionIntelligence/versions";

export {
  EVIDENCE_CLASSES,
  N1_LEDGER_EVENT_TYPES,
  DAY_NUTRITION_STATUSES,
  TARGET_SOURCES,
  CALORIE_VISIBILITY_MODES,
  LICENSE_TAGS,
  AUTHORIZED_E1_LICENSES,
  N1_SOURCE_TYPES,
} from "@/lib/nutritionIntelligence/types";
export type {
  EvidenceClass,
  MealItemV1,
  MealEventPayloadV1,
  ScanProvenanceV1,
  NutritionTargetPayloadV1,
  DayNutritionStatus,
  WriteRpcResult,
  RestrictiveTargetBlocked,
  CalorieVisibilityMode,
  LicenseTag,
} from "@/lib/nutritionIntelligence/types";

export {
  deriveEvidenceClass,
  ignoreClientEvidenceClass,
  atwaterHolds,
  catalogToleranceHolds,
  itemCompleteness,
} from "@/lib/nutritionIntelligence/evidence";

export {
  evaluateTargetGate,
  maintenanceRefKcal,
  mifflinBmrV11,
  formulaMacros,
  macrosReconcile,
  roundTo10,
} from "@/lib/nutritionIntelligence/safety";
export type { SafetyProfile, TargetGate } from "@/lib/nutritionIntelligence/safety";

export {
  LOG_MEAL_EVENT_RPC,
  CORRECT_MEAL_EVENT_RPC,
  VOID_MEAL_EVENT_RPC,
  RESTORE_MEAL_EVENT_RPC,
  SET_NUTRITION_TARGET_RPC,
  LOG_BODYWEIGHT_RPC,
  MARK_DAY_NUTRITION_STATUS_RPC,
  UPSERT_MEAL_MEMORY_RPC,
  ARCHIVE_MEAL_MEMORY_RPC,
  UPSERT_INSIGHT_ACK_RPC,
  SET_NUTRITION_SAFETY_ATTESTATION_RPC,
  N1_WRITE_RPCS,
  mealLoggedKey,
  mealCorrectedKey,
  mealVoidedKey,
  mealRestoredKey,
  dayStatusKey,
  mealPayloadForRpc,
} from "@/lib/nutritionIntelligence/rpc";

export {
  projectActiveMeals,
  projectDayStatuses,
  projectTargetHistory,
  targetAsOfDate,
  orderedNutritionEvents,
  maxSeq,
} from "@/lib/nutritionIntelligence/ledger";
export type {
  NutritionLedgerEventV1,
  ActiveMealV1,
  MacroTargetSetV1,
} from "@/lib/nutritionIntelligence/ledger";

export {
  dailyNutritionForDate,
  dailyRowsForRange,
  classifyCompleteness,
  sunSatWeekDates,
} from "@/lib/nutritionIntelligence/daily";
export type { DailyNutritionRow, DayCompleteness, NutrientSeries } from "@/lib/nutritionIntelligence/daily";

export { weeklyNutritionSummary, dayAdherence } from "@/lib/nutritionIntelligence/weekly";
export type { WeeklyNutritionSummary, WeeklyCoverageStatus } from "@/lib/nutritionIntelligence/weekly";

export { computeNutritionInsights, hydrateAcknowledgement, insightHasSeventeenFields } from "@/lib/nutritionIntelligence/insights";
export { evidenceFingerprint, fingerprintForInsight, canonicalJson, bucketMetric } from "@/lib/nutritionIntelligence/fingerprint";
export { sha256Hex } from "@/lib/nutritionIntelligence/sha256";
export {
  stripCalorieFields,
  stripInsightsForCoach,
  filterCoachOutput,
  coachPayloadForVisibility,
  CALORIE_FIELD_NAMES,
} from "@/lib/nutritionIntelligence/calorieVisibility";
export {
  computeCrossDomainInsights,
  muscleReadModelFromSnapshot,
  muscleReadModelFromInsights,
} from "@/lib/nutritionIntelligence/muscleBridge";
export type { MuscleReadModel } from "@/lib/nutritionIntelligence/muscleBridge";
export { buildNutritionIntelligence } from "@/lib/nutritionIntelligence/snapshot";
export type { NutritionIntelligenceSnapshotV11 } from "@/lib/nutritionIntelligence/snapshot";
