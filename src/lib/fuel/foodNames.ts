import { FOOD_CATALOG, foldFoodText, type CatalogFood } from "@/lib/fuel/foods";

export type FoodLanguage = "en" | "es";

/** Both the English and Spanish catalog names point at the same food. */
const BY_NAME = new Map<string, CatalogFood>();
for (const food of FOOD_CATALOG) {
  BY_NAME.set(foldFoodText(food.name), food);
  BY_NAME.set(foldFoodText(food.nameEs), food);
}

/** "2 × " and "150 g " prefixes written by the meal parser. */
const PORTION_PREFIX = /^(\d+(?:[.,]\d+)?\s*×\s*|\d+(?:[.,]\d+)?\s*g\s+)/i;

export function catalogFoodName(food: Pick<CatalogFood, "name" | "nameEs">, lang: FoodLanguage): string {
  return lang === "es" ? food.nameEs : food.name;
}

/**
 * Display name for a parsed or saved food. Entries keep the canonical English
 * name in the database; catalog names (with portion prefixes) are shown in the
 * app language, anything the athlete typed stays as typed.
 */
export function localizedFoodName(stored: string, lang: FoodLanguage): string {
  const prefix = stored.match(PORTION_PREFIX)?.[0] ?? "";
  const food = BY_NAME.get(foldFoodText(stored.slice(prefix.length)));
  if (!food) return stored;
  return `${prefix}${catalogFoodName(food, lang)}`;
}
