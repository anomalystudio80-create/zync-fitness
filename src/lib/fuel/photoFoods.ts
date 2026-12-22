import type { MealEstimate } from "@/lib/fuel/mealScan";
import type { ParsedFood } from "@/lib/fuel/parseMealText";

/** Photo estimate → editable rows. Marked "photo" so the sheet labels them as approximate. */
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
