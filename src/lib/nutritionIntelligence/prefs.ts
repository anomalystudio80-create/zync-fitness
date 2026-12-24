import AsyncStorage from "@react-native-async-storage/async-storage";

import { calorieVisibilityKey } from "@/lib/nutritionIntelligence/isolation";
import { CALORIE_VISIBILITY_MODES, type CalorieVisibilityMode } from "@/lib/nutritionIntelligence/types";

export function isCalorieVisibilityMode(value: unknown): value is CalorieVisibilityMode {
  return typeof value === "string" && (CALORIE_VISIBILITY_MODES as readonly string[]).includes(value);
}

export async function readCalorieVisibility(userId: string): Promise<CalorieVisibilityMode> {
  if (!userId) return "standard";
  try {
    const raw = await AsyncStorage.getItem(calorieVisibilityKey(userId));
    if (isCalorieVisibilityMode(raw)) return raw;
  } catch {
    // Device storage is best-effort; default is calories visible.
  }
  return "standard";
}

export async function writeCalorieVisibility(
  userId: string,
  mode: CalorieVisibilityMode,
): Promise<CalorieVisibilityMode> {
  if (!userId) return mode;
  await AsyncStorage.setItem(calorieVisibilityKey(userId), mode);
  return mode;
}
