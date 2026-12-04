/**
 * "¡Macros completados!" reward: calories land in the target window and
 * protein reaches its goal. Shown once per local day. Pure for tests.
 */

export const CALORIE_WINDOW = { min: 0.95, max: 1.1 } as const;
export const PROTEIN_MIN = 0.95;

export type MacroEaten = { calories: number; protein: number; carbs: number; fat: number };
export type MacroTarget = { calories: number; protein_g: number; carbs_g: number; fat_g: number };

export type MacroRing = {
  key: "calories" | "protein" | "carbs" | "fat";
  value: number;
  target: number;
  unit: "kcal" | "g";
  progress: number;
};

export function macrosComplete(eaten: MacroEaten, target: MacroTarget | null | undefined): boolean {
  if (!target || !(target.calories > 0) || !(target.protein_g > 0)) return false;
  const kcal = eaten.calories / target.calories;
  return kcal >= CALORIE_WINDOW.min && kcal <= CALORIE_WINDOW.max && eaten.protein / target.protein_g >= PROTEIN_MIN;
}

export function shouldShowMacroComplete(input: {
  complete: boolean;
  today: string;
  shownOn: string | null;
}): boolean {
  return input.complete && input.shownOn !== input.today;
}

export function macroRings(eaten: MacroEaten, target: MacroTarget): MacroRing[] {
  const ring = (key: MacroRing["key"], value: number, goal: number, unit: MacroRing["unit"]): MacroRing => ({
    key,
    value: Math.round(value),
    target: Math.round(goal),
    unit,
    progress: goal > 0 ? Math.min(1, Math.max(0, value / goal)) : 0,
  });
  return [
    ring("calories", eaten.calories, target.calories, "kcal"),
    ring("protein", eaten.protein, target.protein_g, "g"),
    ring("carbs", eaten.carbs, target.carbs_g, "g"),
    ring("fat", eaten.fat, target.fat_g, "g"),
  ];
}
