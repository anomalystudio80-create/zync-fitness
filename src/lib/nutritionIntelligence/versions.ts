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

/**
 * Unvalidated internal heuristic weights (NAS-07). Ordinal reliability
 * tiers, NOT empirically calibrated variance estimators.
 */
export const EVIDENCE_HEURISTIC_WEIGHTS = {
  E1_reference_weighed: 1.0,
  E2_reference_household: 0.85,
  E3_ai_confirmed: 0.6,
  E4_unconfirmed_estimate: 0.0,
} as const;

export const AI_ESTIMATED_SHARE_BADGE = 0.3 as const;
export const E4_AFFIRM_BLOCK_SHARE = 0.5 as const;
export const HEURISTIC_MIN_CONFIRMED_MEALS = 2 as const;
export const HEURISTIC_KCAL_FLOOR_WITHOUT_TARGET = 800 as const;
export const HEURISTIC_TARGET_KCAL_FRACTION = 0.5 as const;
export const MIN_WEEKLY_AFFIRMED_DAYS = 4 as const;
/**
 * Weekend vs weekday pattern floor (N3).
 * v1.0-rc3 gates weekly claims on `|S(W)| >= 4` affirmed_complete days
 * but does not name a per-subgroup weekend/weekday minimum. Without one,
 * 4 weekdays vs 0 weekend days would still compare. N3 requires at least
 * 2 affirmed weekdays AND 2 affirmed weekend days before emitting a
 * weekend_vs_weekday pattern.
 */
export const MIN_WEEKDAY_AFFIRMED_DAYS = 2 as const;
export const MIN_WEEKEND_AFFIRMED_DAYS = 2 as const;
/** ICBF TCAC 2018 written-authorization gate. MUST remain false (NPD-2). */
export const ICBF_TCAC_2018_AUTHORIZED = false as const;
export const ADHERENCE_PROTEIN_WEIGHT_V11 = 0.6 as const;
export const ADHERENCE_CALORIE_WEIGHT_V11 = 0.4 as const;
export const ADHERENCE_PROTEIN_HIT = 0.9 as const;
export const ADHERENCE_KCAL_HIT_BAND = 0.1 as const;
export const ADHERENCE_KCAL_MISS_SPAN = 0.4 as const;

/** Fingerprint quantization (N-1) pinned on nutrition-rules-1.1.0. */
export const FINGERPRINT_KCAL_BUCKET = 50 as const;
export const FINGERPRINT_GRAM_BUCKET = 5 as const;
export const FINGERPRINT_RATIO_BUCKET = 0.05 as const;

/** V1 invariant: adaptive TDEE and autonomous calorie prescriptions stay off. */
export const ADAPTIVE_TDEE_ENABLED = false as const;
export const AUTONOMOUS_CALORIE_PRESCRIPTION_ENABLED = false as const;

export type NutritionRuleSetVersionV11 = typeof NUTRITION_RULE_SET_VERSION_V1_1;
