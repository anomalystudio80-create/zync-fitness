/**
 * Pinned Nutrition Intelligence V1 rule-set (nutrition-rules-1.1.0).
 *
 * Independent of the existing client engine pin `nutrition-rules-1.0.0` in
 * `src/lib/macroIntelligence/versions.ts`. Historical ledger rows keep the
 * version stored on the event. Adaptive TDEE remains disabled in V1 (NPD-1).
 * Restrictive targets stay blocked until `restrictive_targets_rd_approved`
 * is recorded true with an RD sign-off (must remain false in this PR).
 */
export const NUTRITION_RULE_SET_VERSION_V1_1 = "nutrition-rules-1.1.0" as const;
export const NUTRITION_SNAPSHOT_SCHEMA_VERSION = 1 as const;
export const NUTRITION_CATALOG_VERSION = "latam-cat-1.0.0" as const;
export const DEFAULT_NUTRITION_TIMEZONE = "America/Bogota" as const;

export const MIN_DAILY_KCAL_FLOOR = 1400 as const;
export const CUSTOM_KCAL_HARD_FLOOR = 1200 as const;
export const BMR_FLOOR_FACTOR_V1_1 = 1.1 as const;
export const DEFAULT_ACTIVITY_FACTOR = 1.375 as const;
export const MIN_WEEKLY_SUFFICIENT_DAYS = 4 as const;
export const PROTEIN_CAP_G = 260 as const;
export const PROTEIN_ENERGY_CAP = 0.4 as const;
export const FAT_ENERGY_HEADROOM = 0.1 as const;
export const KCAL_MACRO_RECONCILE_TOLERANCE = 5 as const;
export const CATALOG_KCAL_ABS_TOLERANCE = 15 as const;
export const CATALOG_MACRO_REL_TOLERANCE = 0.1 as const;

export type NutritionRuleSetVersionV11 = typeof NUTRITION_RULE_SET_VERSION_V1_1;
