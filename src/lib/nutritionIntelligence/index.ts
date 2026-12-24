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
  MIN_WEEKDAY_AFFIRMED_DAYS,
  MIN_WEEKEND_AFFIRMED_DAYS,
  ICBF_TCAC_2018_AUTHORIZED,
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
  REPEAT_MEAL_MEMORY_RPC,
  UPSERT_INSIGHT_ACK_RPC,
  SET_NUTRITION_SAFETY_ATTESTATION_RPC,
  N1_WRITE_RPCS,
  N3_WRITE_RPCS,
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

export { FOOD_CATALOG_SEED, CATALOG_SEED_FOOD_IDS } from "@/lib/nutritionIntelligence/catalogSeed";
export type { FoodCatalogSeedRow, HouseholdUnitV1 } from "@/lib/nutritionIntelligence/catalogSeed";
export { lookupCatalog, catalogById, scaleCatalogNutrients, assertSameFood } from "@/lib/nutritionIntelligence/catalog";
export {
  ICBF_PROHIBITION_ES,
  ICBFAuthorizationError,
  InvalidLicenseTagError,
  assertCatalogIngestAllowed,
  isIcbfAuthorized,
  looksLikeIcbf,
  foldProvenance,
  compactProvenance,
  AUTHORIZED_INGESTION_LICENSES,
} from "@/lib/nutritionIntelligence/license";
export { REGIONAL_VOCABULARY, resolveRegionalTerm } from "@/lib/nutritionIntelligence/vocabulary";
export { resolvePortion, parsePortionPhrase, pipelinePrecisionToMeal } from "@/lib/nutritionIntelligence/portions";
export type { PipelinePrecision } from "@/lib/nutritionIntelligence/portions";
export { groundMealScan, confirmGroundedItems, groundedToMealItems } from "@/lib/nutritionIntelligence/scanner";
export type { GroundedScanResult, GroundedItem, AiCandidate } from "@/lib/nutritionIntelligence/scanner";
export {
  MEAL_PHOTO_RETENTION,
  buildScanSessionMeta,
  assertNoPhotoBytesInLedger,
  redactPhotoLog,
  FORBIDDEN_PHOTO_KEYS,
} from "@/lib/nutritionIntelligence/privacy";
export { buildRepeatMealPayload, scaleMealMemoryItems, memoryStorageKey } from "@/lib/nutritionIntelligence/mealMemory";
export type { MealMemoryTemplateV1, RepeatMealMemoryRequest } from "@/lib/nutritionIntelligence/mealMemory";
export {
  enqueueOfflineOp,
  pendingOfflineOps,
  replayOfflineOp,
  memoryKv,
  outboxKey,
  NUTRITION_OUTBOX_PREFIX,
} from "@/lib/nutritionIntelligence/offlineQueue";
export type { OfflineQueueOp, OfflineKv } from "@/lib/nutritionIntelligence/offlineQueue";
export { applyConfirmationDecisions, payloadForLog } from "@/lib/nutritionIntelligence/confirmation";
export {
  flattenUntrustedText,
  assertUntrustedPayload,
  assertNoForbiddenModelKeys,
  containsInjectionMarker,
  FORBIDDEN_MODEL_KEYS,
  UntrustedInputError,
} from "@/lib/nutritionIntelligence/untrusted";
export { validateScannerModelOutput, validateCoachObservationOutput } from "@/lib/nutritionIntelligence/modelOutput";
export {
  verifiedObservationsForCoach,
  coachContextFromObservations,
  NUTRITION_COACH_PERMISSIONS,
} from "@/lib/nutritionIntelligence/coachObservations";
export type { VerifiedCoachObservation } from "@/lib/nutritionIntelligence/coachObservations";
export { buildNutritionDashboard, completenessCopyKey } from "@/lib/nutritionIntelligence/dashboard";
export type { NutritionDashboardModel, LedgerHonesty } from "@/lib/nutritionIntelligence/dashboard";
export { n1EventsFromFuel } from "@/lib/nutritionIntelligence/fromFuel";
export { hidesCalories, hidesMacros, assertNoCalorieLeak } from "@/lib/nutritionIntelligence/calorieVisibility";
export { readCalorieVisibility, writeCalorieVisibility, isCalorieVisibilityMode } from "@/lib/nutritionIntelligence/prefs";
export { userScopedKey, assertSameUser, calorieVisibilityKey } from "@/lib/nutritionIntelligence/isolation";
export { nutritionNotificationBody } from "@/lib/nutritionIntelligence/notify";
