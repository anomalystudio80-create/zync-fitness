import type { DateString, FuelSlot, Objective, TimestampString } from "@/types/database";
import type { NutritionRuleSetVersion } from "@/lib/macroIntelligence/versions";

/**
 * Who supplied the nutrition numbers. Unconfirmed `ai_estimate` is never
 * verified truth — it stays flagged until the athlete confirms.
 */
export const SOURCE_TYPES = [
  "barcode_verified",
  "nutrition_db",
  "user_manual",
  "ai_estimate",
] as const;
export type SourceType = (typeof SOURCE_TYPES)[number];

export const CONFIRMATION_STATES = [
  "unconfirmed",
  "user_confirmed",
  "user_corrected",
] as const;
export type ConfirmationState = (typeof CONFIRMATION_STATES)[number];

export const LEDGER_SOURCES = [
  "player_confirmed",
  "coach",
  "import",
  "legacy",
  "ai",
  "system",
] as const;
export type LedgerSource = (typeof LEDGER_SOURCES)[number];

export const LEDGER_EVENT_TYPES = [
  "meal_logged",
  "meal_corrected",
  "meal_voided",
  "macro_target_set",
  "weigh_in_logged",
] as const;
export type LedgerEventType = (typeof LEDGER_EVENT_TYPES)[number];

export const ADJUSTMENT_BLOCKED_REASONS = [
  "insufficient_weigh_ins",
  "insufficient_logged_days",
  "insufficient_confirmed_intake",
  "insufficient_trend_span",
  "low_adherence",
] as const;
export type AdjustmentBlockedReason = (typeof ADJUSTMENT_BLOCKED_REASONS)[number];

export const ENERGY_BALANCES = ["deficit", "maintenance", "surplus"] as const;
export type EnergyBalance = (typeof ENERGY_BALANCES)[number];

export type LedgerEnvelope<T extends LedgerEventType, P> = {
  event_id: string;
  user_id: string;
  event_type: T;
  /** When the server stored it. Replay order is `(recorded_at, seq)`. */
  recorded_at: TimestampString;
  /** Monotonic per user. Breaks ties when `recorded_at` collides. */
  seq: number;
  idempotency_key: string;
  local_date: DateString;
  timezone: string;
  source: LedgerSource;
  payload: P;
};

/** One food line. `meal_corrected` replaces the whole `items[]` (RF-1). */
export type MealItem = {
  name: string;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  grams: number | null;
  source_type: SourceType;
  confirmation_state: ConfirmationState;
};

export type MealPortion = {
  grams: number | null;
  confirmed: boolean;
};

export type MealLoggedPayload = {
  meal_id: string;
  slot: FuelSlot | null;
  /** Immutable raw input (typed text, barcode payload, or photo note). */
  raw_input: string;
  portion: MealPortion;
  items: MealItem[];
  nutrition_rule_set_version: NutritionRuleSetVersion;
};

/**
 * RF-1: full effective `items[]` snapshot, not a field diff. Folding `as of`
 * replaces the live meal's items with this array, the same way Muscle
 * Intelligence replaces identity with the latest override.
 */
export type MealCorrectedPayload = {
  meal_id: string;
  items: MealItem[];
  portion: MealPortion;
  reason: string;
  nutrition_rule_set_version: NutritionRuleSetVersion;
};

export type MealVoidedPayload = {
  meal_id: string;
  reason: string;
};

export type MacroTargetSetPayload = {
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  /** Applies from this local date forward until a later target. */
  effective_local_date: DateString;
  nutrition_rule_set_version: NutritionRuleSetVersion;
};

export type WeighInLoggedPayload = {
  weight_kg: number;
  nutrition_rule_set_version: NutritionRuleSetVersion;
};

export type MealLoggedEvent = LedgerEnvelope<"meal_logged", MealLoggedPayload>;
export type MealCorrectedEvent = LedgerEnvelope<"meal_corrected", MealCorrectedPayload>;
export type MealVoidedEvent = LedgerEnvelope<"meal_voided", MealVoidedPayload>;
export type MacroTargetSetEvent = LedgerEnvelope<"macro_target_set", MacroTargetSetPayload>;
export type WeighInLoggedEvent = LedgerEnvelope<"weigh_in_logged", WeighInLoggedPayload>;

export type LedgerEvent =
  | MealLoggedEvent
  | MealCorrectedEvent
  | MealVoidedEvent
  | MacroTargetSetEvent
  | WeighInLoggedEvent;

export type MacroTotals = {
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
};

export type DailyMacroRow = {
  local_date: DateString;
  verified: MacroTotals;
  flagged: MacroTotals;
  logged_meal_count: number;
  confirmed_item_count: number;
  unconfirmed_item_count: number;
  has_confirmed_intake: boolean;
  /** 0–1. confirmed items / all items; empty days are 0. */
  day_trust: number;
};

export type WindowAverage = {
  from: DateString;
  to: DateString;
  days: number;
  logged_days: number;
  confirmed_days: number;
  average_verified: MacroTotals;
};

export type NutritionExplain = {
  nutrition_rule_set_version: NutritionRuleSetVersion;
  source_window: { from: DateString; to: DateString; days: number };
  trigger_metric: string;
  recommended_delta_kcal: number;
  rationale_code: string;
};

export type TdeeAdjustment = {
  estimated_tdee_kcal: number | null;
  current_target: MacroTotals | null;
  recommended_target: MacroTotals | null;
  recommended_delta_kcal: number;
  energy_balance: EnergyBalance | null;
  weekly_weight_slope_kg: number | null;
  mean_confirmed_intake_kcal: number | null;
  protein_floor_g: number | null;
  protein_floor_applied: boolean;
  adjustment_blocked_reason: AdjustmentBlockedReason | null;
  explain: NutritionExplain;
};

export type EngineRecommendation = {
  recommendation_id: string;
  kind: "tdee_adjust" | "hold" | "protein_floor" | "blocked";
  rule_ids: string[];
  summary_es: string;
  requires_confirmation: true;
  state: "presented";
  explain: NutritionExplain;
};

export type MacroIntelligenceSnapshot = {
  schema_version: number;
  ruleset_version: NutritionRuleSetVersion;
  as_of: string;
  local_date: DateString;
  timezone: string;
  timezone_fallback: boolean;
  week: { from: DateString; to: DateString };
  profile: {
    objective: Objective | null;
  };
  today: DailyMacroRow;
  days: DailyMacroRow[];
  rolling_7d: WindowAverage;
  weekly: WindowAverage;
  weigh_ins: Array<{ local_date: DateString; weight_kg: number }>;
  flagged_meals: Array<{
    meal_id: string;
    local_date: DateString;
    unconfirmed_item_count: number;
    source_types: SourceType[];
  }>;
  tdee: TdeeAdjustment;
  recommendations: EngineRecommendation[];
  coach_rules: {
    numbers_source: "engine_only";
    may_write_nutrition_ledger: false;
  };
};
