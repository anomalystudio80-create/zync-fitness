/**
 * Pinned versions for Macro & Calorie Intelligence (nutrition-rules-1.0.0).
 *
 * Historical `as of` queries must replay with the version stored on the
 * event — never the latest engine code's defaults. Bump these only when
 * the rules themselves change, and keep the old branches callable so a
 * pinned meal / target does not silently recalculate.
 */
export const NUTRITION_RULE_SET_VERSION = "nutrition-rules-1.0.0" as const;
export const SNAPSHOT_SCHEMA_VERSION = 1 as const;

export const DEFAULT_TIMEZONE = "America/Bogota" as const;

/** kcal stored in 1 kg of body mass. Pinned for TDEE reconstruction. */
export const KCAL_PER_KG = 7700 as const;
/** Adaptive TDEE looks at this many local days ending on `as of`. */
export const TREND_WINDOW_DAYS = 14 as const;
/** Completeness gate: weigh-ins required in the last 14 local days. */
export const MIN_WEIGH_INS = 10 as const;
/** Completeness gate: first-to-last weigh-in span (days). */
export const MIN_WEIGH_IN_SPAN_DAYS = 7 as const;
/** Completeness gate: logged days required in each of the last 2 weeks. */
export const MIN_LOGGING_DAYS_PER_WEEK = 5 as const;
/** Completeness gate: average day trust over the 14-day window. */
export const MIN_AVG_DAY_TRUST = 0.7 as const;
/** Adaptive step requires 7-day adherence at least this. */
export const MIN_ADHERENCE_7D = 0.75 as const;
/** Completeness gate: local days with confirmed (verified) intake. */
export const MIN_CONFIRMED_LOG_DAYS = 10 as const;
/** Max |Δkcal| applied to the current daily target in one weekly step. */
export const MAX_WEEKLY_KCAL_STEP = 150 as const;
/** Objective trend / step band: ±5% of current target. */
export const WEEKLY_STEP_PCT = 0.05 as const;
/** Hard relative cap: step never exceeds 7% of current target. */
export const WEEKLY_STEP_HARD_PCT = 0.07 as const;
/** Hold when |raw target − current| is inside this band (energy-balance only). */
export const TDEE_HOLD_BAND_KCAL = 100 as const;
/** Frozen spec §3.5.2: protein-hit weight in the trust-weighted adherence score. */
export const ADHERENCE_PROTEIN_WEIGHT = 0.6 as const;
/** Frozen spec §3.5.2: calorie-hit weight in the trust-weighted adherence score. */
export const ADHERENCE_CALORIE_WEIGHT = 0.4 as const;
/** Frozen spec §3.5.2: protein full credit at ≥ 90% of the protein target. */
export const ADHERENCE_PROTEIN_THRESHOLD = 0.9 as const;
/** Frozen spec §3.5.2: partial credit reaches 0 at this relative miss. */
export const ADHERENCE_PARTIAL_MISS_SPAN = 0.5 as const;
/** @deprecated Binary ±10% calorie window. Adherence now uses partial credit. */
export const ADHERENCE_KCAL_HIT_BAND = 0.1 as const;
/** Protein floor for Hypertrophy / Strength / Fat Loss (§3.5). */
export const PROTEIN_FLOOR_G_PER_KG = 1.8 as const;
/** Protein floor for General Health / Marathon. */
export const PROTEIN_FLOOR_GENERAL_G_PER_KG = 1.6 as const;
/** Absolute calorie floor. Combined with BMR * 1.1. */
export const MIN_DAILY_KCAL = 1400 as const;
export const BMR_FLOOR_FACTOR = 1.1 as const;
/** @deprecated Use calorieFloorKcal. Kept as the absolute daily floor. */
export const MIN_TDEE_KCAL = MIN_DAILY_KCAL;
export const MAX_TDEE_KCAL = 6000 as const;

export type NutritionRuleSetVersion = typeof NUTRITION_RULE_SET_VERSION;
