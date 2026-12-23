import type { NutritionRuleSetVersionV11 } from "@/lib/nutritionIntelligence/versions";

export const EVIDENCE_CLASSES = [
  "E1_reference_weighed",
  "E2_reference_household",
  "E3_ai_confirmed",
  "E4_unconfirmed_estimate",
] as const;
export type EvidenceClass = (typeof EVIDENCE_CLASSES)[number];

export const PREPARATION_METHODS = [
  "raw",
  "boiled",
  "steamed",
  "grilled",
  "baked",
  "air_fried",
  "pan_fried",
  "deep_fried",
  "stewed",
  "unknown",
] as const;
export type PreparationMethod = (typeof PREPARATION_METHODS)[number];

export const N1_SOURCE_TYPES = [
  "nutrition_db",
  "barcode_verified",
  "zync_recipe",
  "packaged_label_user",
  "ai_photo",
  "ai_text",
  "user_manual",
  "legacy_unsourced_catalog",
] as const;
export type N1SourceType = (typeof N1_SOURCE_TYPES)[number];

export const CONFIRMATION_STATES_V1 = [
  "unconfirmed",
  "user_confirmed",
  "user_corrected",
] as const;
export type ConfirmationStateV1 = (typeof CONFIRMATION_STATES_V1)[number];

export const MEASUREMENT_PRECISIONS = [
  "weighed_gram_ml",
  "household_unit",
  "visual_estimate",
  "unknown",
] as const;
export type MeasurementPrecision = (typeof MEASUREMENT_PRECISIONS)[number];

export const ITEM_COMPLETENESS = [
  "full_macros",
  "calories_only_missing_macros",
] as const;
export type ItemCompleteness = (typeof ITEM_COMPLETENESS)[number];

export const LICENSE_TAGS = [
  "usda_cc0",
  "public_domain_cc0",
  "icbf_authorized",
  "zync_recipe_cc0",
  "zync_decomposed_cc0",
  "user_transcribed_label",
] as const;
export type LicenseTag = (typeof LICENSE_TAGS)[number];

export const AUTHORIZED_E1_LICENSES: readonly LicenseTag[] = [
  "usda_cc0",
  "public_domain_cc0",
  "icbf_authorized",
  "zync_recipe_cc0",
  "zync_decomposed_cc0",
];

export const N1_LEDGER_EVENT_TYPES = [
  "meal_logged",
  "meal_corrected",
  "meal_voided",
  "meal_restored",
  "macro_target_set",
  "weigh_in_logged",
  "day_status_marked",
] as const;
export type N1LedgerEventType = (typeof N1_LEDGER_EVENT_TYPES)[number];

export const DAY_NUTRITION_STATUSES = [
  "complete_confirmed",
  "incomplete_marked",
  "fasted",
  "status_cleared",
] as const;
export type DayNutritionStatus = (typeof DAY_NUTRITION_STATUSES)[number];

export const TARGET_SOURCES = ["formula_v1", "user_custom"] as const;
export type TargetSource = (typeof TARGET_SOURCES)[number];

export const CALORIE_VISIBILITY_MODES = ["standard", "macros_only", "qualitative"] as const;
export type CalorieVisibilityMode = (typeof CALORIE_VISIBILITY_MODES)[number];

export const MEAL_SLOTS_V1 = [
  "breakfast",
  "lunch",
  "dinner",
  "snack",
  "pre_workout",
  "post_workout",
] as const;
export type MealSlotV1 = (typeof MEAL_SLOTS_V1)[number];

export type MealItemV1 = {
  item_id: string;
  food_id: string | null;
  name: string;
  display_qty: number | null;
  display_unit: string | null;
  grams: number | null;
  ml: number | null;
  preparation_method: PreparationMethod;
  calories: number;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  catalog_version?: string | null;
  source_type: N1SourceType;
  composition_source: string;
  confirmation_state: ConfirmationStateV1;
  measurement_precision: MeasurementPrecision;
  item_completeness: ItemCompleteness;
  /** SERVER-COMPUTED ONLY. Client input is ignored (NDI-04b). */
  evidence_class?: EvidenceClass;
  scanner_confidence?: "high" | "medium" | "low" | null;
};

export type ScanProvenanceV1 = {
  scan_id: string;
  scanner_model_version: string;
  scanner_prompt_version: string;
  raw_input: Array<{
    raw_index: number;
    name: string;
    portion: string;
    grams: number | null;
    calories: number;
    protein_g: number | null;
    carbs_g: number | null;
    fat_g: number | null;
    confidence: "high" | "medium" | "low";
  }>;
  item_user_actions: Array<{
    raw_index: number;
    action: "confirmed" | "corrected" | "replaced" | "removed";
  }>;
};

export type MealEventPayloadV1 = {
  meal_id: string;
  expected_revision?: number | null;
  local_date: string;
  recorded_timezone: string;
  eaten_at: string | null;
  slot: MealSlotV1;
  items: MealItemV1[];
  meal_memory_id?: string | null;
  duplicated_from_meal_id?: string | null;
  scan_provenance?: ScanProvenanceV1 | null;
  idempotency_key: string;
};

export type NutritionTargetPayloadV1 = {
  calories?: number | null;
  protein_g?: number | null;
  carbs_g?: number | null;
  fat_g?: number | null;
  target_source: TargetSource;
  objective?: string | null;
  activity_factor?: number | null;
  delta?: number | null;
  effective_local_date: string;
  local_date: string;
  recorded_timezone: string;
  idempotency_key: string;
};

export type WriteRpcResult = {
  event_id: string;
  meal_id?: string;
  meal_revision?: number;
  recorded_at: string;
  seq: number;
  idempotent_replay: boolean;
  already_voided?: boolean;
  day_status_conflict?: string | null;
};

export type RestrictiveTargetBlocked = {
  error: "restrictive_target_blocked";
  reason: "rd_review_pending" | "vulnerable_or_minor" | "age_unknown";
  non_restrictive_options: string[];
};

export type NutritionRuleSetRow = {
  version: NutritionRuleSetVersionV11;
  snapshot_schema_version: number;
  min_weekly_sufficient_days: number;
  min_daily_kcal_floor: number;
  bmr_floor_factor: number;
  restrictive_targets_rd_approved: boolean;
  rd_signoff_ref: string | null;
};
