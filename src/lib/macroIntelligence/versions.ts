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
/** Completeness gate: weigh-ins required inside the window. */
export const MIN_WEIGH_INS = 4 as const;
/** Completeness gate: first-to-last weigh-in span (days). */
export const MIN_WEIGH_IN_SPAN_DAYS = 7 as const;
/** Completeness gate: local days with confirmed (verified) intake. */
export const MIN_CONFIRMED_LOG_DAYS = 10 as const;
/** Max |Δkcal| applied to the current daily target in one weekly step. */
export const MAX_WEEKLY_KCAL_STEP = 200 as const;
/** Hold when |raw target − current| is inside this band. */
export const TDEE_HOLD_BAND_KCAL = 100 as const;
/** Hard protein floor. Never recommend below this g/kg. */
export const PROTEIN_FLOOR_G_PER_KG = 1.6 as const;
export const MIN_TDEE_KCAL = 1200 as const;
export const MAX_TDEE_KCAL = 6000 as const;

export type NutritionRuleSetVersion = typeof NUTRITION_RULE_SET_VERSION;
