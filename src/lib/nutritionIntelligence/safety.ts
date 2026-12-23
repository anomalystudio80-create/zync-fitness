import {
  BMR_FLOOR_FACTOR_V1_1,
  CUSTOM_KCAL_HARD_FLOOR,
  DEFAULT_ACTIVITY_FACTOR,
  FAT_ENERGY_HEADROOM,
  KCAL_MACRO_RECONCILE_TOLERANCE,
  MIN_DAILY_KCAL_FLOOR,
  PROTEIN_CAP_G,
  PROTEIN_ENERGY_CAP,
} from "@/lib/nutritionIntelligence/versions";
import type { TargetSource } from "@/lib/nutritionIntelligence/types";

export type SafetyProfile = {
  age: number | null;
  weight_kg: number | null;
  height_cm: number | null;
  biological_sex: "male" | "female" | null;
  nutrition_restrictive_ineligible: boolean;
};

export type TargetGate =
  | { ok: true }
  | {
      ok: false;
      error: "restrictive_target_blocked";
      reason: "rd_review_pending" | "vulnerable_or_minor" | "age_unknown";
      non_restrictive_options: string[];
    }
  | { ok: false; error: "custom_kcal_floor"; calories: number }
  | { ok: false; error: "infeasible_macros"; detail: string };

const NON_RESTRICTIVE_OPTIONS = [
  "non_restrictive_tracking",
  "maintenance_reference",
  "macros_only",
  "qualitative",
];

export function mifflinBmrV11(profile: SafetyProfile): number | null {
  if (profile.weight_kg == null || profile.height_cm == null || profile.age == null) return null;
  if (profile.weight_kg <= 0 || profile.height_cm <= 0 || profile.age <= 0) return null;
  const offset = profile.biological_sex === "female" ? -161 : 5;
  return 10 * profile.weight_kg + 6.25 * profile.height_cm - 5 * profile.age + offset;
}

export function roundTo10(n: number): number {
  return Math.round(n / 10) * 10;
}

export function maintenanceRefKcal(profile: SafetyProfile, activityFactor = DEFAULT_ACTIVITY_FACTOR): number | null {
  const bmr = mifflinBmrV11(profile);
  if (bmr == null) return null;
  const floor = Math.max(MIN_DAILY_KCAL_FLOOR, Math.round(bmr * BMR_FLOOR_FACTOR_V1_1));
  const baseline = bmr * activityFactor;
  return roundTo10(Math.max(floor, baseline));
}

export function formulaMacros(input: {
  calories: number;
  weight_kg: number;
  protein_target_per_kg: number;
  fat_share: number;
}): { protein_g: number; fat_g: number; carbs_g: number; reconciled_kcal: number } | { error: "infeasible_macros"; detail: string } {
  const { calories, weight_kg, protein_target_per_kg, fat_share } = input;
  const protein_g = Math.min(
    PROTEIN_CAP_G,
    Math.round(weight_kg * protein_target_per_kg),
    Math.floor((PROTEIN_ENERGY_CAP * calories) / 4),
  );
  const fat_g_raw = Math.max(Math.round(weight_kg * 0.6), Math.round((calories * fat_share) / 9));
  const fat_g = Math.min(fat_g_raw, Math.floor((0.9 * calories - 4 * protein_g) / 9));
  if (fat_g < 0) return { error: "infeasible_macros", detail: "fat_g would be negative" };
  let carbs_g = Math.max(0, Math.round((calories - 4 * protein_g - 9 * fat_g) / 4));
  let reconciled = 4 * protein_g + 4 * carbs_g + 9 * fat_g;
  if (Math.abs(reconciled - calories) > KCAL_MACRO_RECONCILE_TOLERANCE) {
    const delta = reconciled > calories ? -1 : 1;
    carbs_g = Math.max(0, carbs_g + delta);
    reconciled = 4 * protein_g + 4 * carbs_g + 9 * fat_g;
  }
  if (Math.abs(reconciled - calories) > KCAL_MACRO_RECONCILE_TOLERANCE) {
    return { error: "infeasible_macros", detail: "cannot reconcile within ±5 kcal" };
  }
  if (4 * protein_g + 9 * fat_g > calories * (1 - FAT_ENERGY_HEADROOM) + KCAL_MACRO_RECONCILE_TOLERANCE) {
    return { error: "infeasible_macros", detail: "insufficient carbohydrate headroom" };
  }
  return { protein_g, fat_g, carbs_g, reconciled_kcal: reconciled };
}

export function macrosReconcile(
  calories: number,
  protein_g: number,
  carbs_g: number,
  fat_g: number,
): boolean {
  return Math.abs(4 * protein_g + 4 * carbs_g + 9 * fat_g - calories) <= KCAL_MACRO_RECONCILE_TOLERANCE;
}

export function evaluateTargetGate(input: {
  profile: SafetyProfile;
  calories: number;
  target_source: TargetSource;
  delta?: number | null;
  restrictive_targets_rd_approved: boolean;
  protein_g?: number | null;
  carbs_g?: number | null;
  fat_g?: number | null;
}): TargetGate {
  if (input.calories < CUSTOM_KCAL_HARD_FLOOR && input.target_source === "user_custom") {
    return { ok: false, error: "custom_kcal_floor", calories: input.calories };
  }
  if (input.profile.age == null) {
    return {
      ok: false,
      error: "restrictive_target_blocked",
      reason: "age_unknown",
      non_restrictive_options: [...NON_RESTRICTIVE_OPTIONS],
    };
  }
  const maintenance = maintenanceRefKcal(input.profile);
  const isFormulaDeficit = input.target_source === "formula_v1" && (input.delta ?? 0) < 0;
  const isCustomDeficit =
    input.target_source === "user_custom" && (maintenance == null || input.calories < maintenance);
  const isRestrictive = isFormulaDeficit || isCustomDeficit;

  if (isRestrictive) {
    if (input.profile.age < 18 || input.profile.nutrition_restrictive_ineligible) {
      return {
        ok: false,
        error: "restrictive_target_blocked",
        reason: input.profile.age < 18 ? "vulnerable_or_minor" : "vulnerable_or_minor",
        non_restrictive_options: [...NON_RESTRICTIVE_OPTIONS],
      };
    }
    if (!input.restrictive_targets_rd_approved) {
      return {
        ok: false,
        error: "restrictive_target_blocked",
        reason: "rd_review_pending",
        non_restrictive_options: [...NON_RESTRICTIVE_OPTIONS],
      };
    }
  }

  if (
    input.target_source === "user_custom" &&
    input.protein_g != null &&
    input.carbs_g != null &&
    input.fat_g != null
  ) {
    if (input.protein_g < 0 || input.carbs_g < 0 || input.fat_g < 0) {
      return { ok: false, error: "infeasible_macros", detail: "negative macro values" };
    }
    if (!macrosReconcile(input.calories, input.protein_g, input.carbs_g, input.fat_g)) {
      return { ok: false, error: "infeasible_macros", detail: "calorie–macro combination does not reconcile within ±5 kcal" };
    }
    if (input.protein_g * 4 > input.calories * PROTEIN_ENERGY_CAP + KCAL_MACRO_RECONCILE_TOLERANCE) {
      return { ok: false, error: "infeasible_macros", detail: "protein exceeds 40% of energy" };
    }
    if (input.protein_g > PROTEIN_CAP_G) {
      return { ok: false, error: "infeasible_macros", detail: "protein exceeds 260 g cap" };
    }
  }

  return { ok: true };
}
