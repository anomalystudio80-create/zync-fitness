import type { MealEstimate } from "@/lib/fuel/mealScan";
import type { ParsedFood } from "@/lib/fuel/parseMealText";
import { createId } from "@/lib/id";
import { groundMealScan, type GroundedScanResult } from "@/lib/nutritionIntelligence/scanner";
import { UntrustedInputError } from "@/lib/nutritionIntelligence/untrusted";

/** Photo estimate → editable rows. Marked "photo" so the sheet labels them as approximate. */
/** Ground a vision estimate through the catalog. Failures fall back to manual. */
export function groundPhotoEstimate(
  estimate: MealEstimate,
  region?: string | null,
): GroundedScanResult | { fallback: "manual"; reason: "untrusted" | "unavailable" } {
  try {
    return groundMealScan({
      source: "ai_photo",
      scan_id: createId(),
      scanner_model_version: "zync-meal-photo",
      scanner_prompt_version: "n4",
      region,
      ai_candidates: estimate.items.map((item, index) => ({
        raw_index: index,
        name: item.name,
        portion: item.portion,
        grams: item.grams,
        calories: item.kcal,
        protein_g: item.protein_g,
        carbs_g: item.carbs_g,
        fat_g: item.fat_g,
        confidence: item.confidence,
      })),
    });
  } catch (error) {
    if (error instanceof UntrustedInputError) return { fallback: "manual", reason: "untrusted" };
    return { fallback: "manual", reason: "unavailable" };
  }
}

export function photoEstimateToFoods(estimate: MealEstimate): ParsedFood[] {
  return estimate.items.map((item) => ({
    name: item.name,
    calories: item.kcal,
    protein_g: item.protein_g,
    carbs_g: item.carbs_g,
    fat_g: item.fat_g,
    grams: item.grams,
    matched: true,
    certainty: "photo",
    photoOrigin: true,
    note: item.portion || null,
    noteKey: null,
  }));
}

export type ScanFailure =
  | "premium-required"
  | "limit-daily"
  | "no-food"
  | "too-large"
  | "unavailable";

/** Map a zync-ai mealPhoto error (status + body code) to what the sheet shows. */
export function classifyScanError(status: number | null, code: unknown): ScanFailure {
  if (code === "premium-required" || status === 402) return "premium-required";
  if (code === "scan-daily-limit") return "limit-daily";
  if (code === "no-food" || status === 422) return "no-food";
  if (status === 413 || code === "image-too-large") return "too-large";
  return "unavailable";
}
