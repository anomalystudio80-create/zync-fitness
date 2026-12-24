import { hidesCalories } from "@/lib/nutritionIntelligence/calorieVisibility";
import type { CalorieVisibilityMode } from "@/lib/nutritionIntelligence/types";

/** Nutrition notifications must not leak hidden calorie figures. */
export function nutritionNotificationBody(input: {
  mode: CalorieVisibilityMode;
  headline: string;
  hiddenCopy: string;
}): string {
  if (hidesCalories(input.mode)) return input.hiddenCopy;
  return input.headline;
}
