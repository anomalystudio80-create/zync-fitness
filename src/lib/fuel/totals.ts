import { macrosKnown, type ParsedFood } from "@/lib/fuel/parseMealText";
import { tagPhotoOriginName } from "@/lib/fuel/photoOrigin";
import type { FuelEntry, FuelSource } from "@/types/database";

export type FuelDayTotals = {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  /** False when any saved row is kcal-only (macros were never known). */
  macrosComplete: boolean;
  /**
   * Saved rows whose macros are unknown (kcal-only). Their kcal still count;
   * their macros are left out, so protein/carbs/fat are a known-foods sum.
   */
  incompleteCount: number;
  /** Saved rows always have known kcal; empty day is a known empty total. */
  caloriesComplete: boolean;
};

/**
 * Manual kcal-only corrections persist macros as 0 because fuel_entries has
 * no unknown column. That 0 is a sentinel, not a measured zero.
 */
export function isKcalOnlyEntry(entry: FuelEntry): boolean {
  return (
    entry.source === "manual" &&
    entry.protein_g === 0 &&
    entry.carbs_g === 0 &&
    entry.fat_g === 0
  );
}

export function sumFuelDay(entries: FuelEntry[]): FuelDayTotals {
  const kcalOnly = entries.filter(isKcalOnlyEntry);
  return {
    calories: entries.reduce((sum, entry) => sum + entry.calories, 0),
    protein: entries.reduce(
      (sum, entry) => sum + (isKcalOnlyEntry(entry) ? 0 : entry.protein_g),
      0,
    ),
    carbs: entries.reduce(
      (sum, entry) => sum + (isKcalOnlyEntry(entry) ? 0 : entry.carbs_g),
      0,
    ),
    fat: entries.reduce(
      (sum, entry) => sum + (isKcalOnlyEntry(entry) ? 0 : entry.fat_g),
      0,
    ),
    caloriesComplete: true,
    macrosComplete: kcalOnly.length === 0,
    incompleteCount: kcalOnly.length,
  };
}

/**
 * Live `fuel_entries_source_check` is still (`text | template | manual`).
 * Do not write `photo` until `20261220002000_macro_intelligence_ledger.sql`
 * is applied live. Photo certainty persists as `text` **plus** a name origin
 * tag so `fromFuel` never treats the row as `user_confirmed`.
 */
export const LIVE_FUEL_SOURCES = ["text", "template", "manual"] as const;
export type LiveFuelSource = (typeof LIVE_FUEL_SOURCES)[number];

export function persistableFuelSource(source: FuelSource): LiveFuelSource {
  if (source === "photo") return "text";
  return source;
}

export function persistableFuelName(food: ParsedFood): string {
  if (food.certainty === "photo") return tagPhotoOriginName(food.name);
  return food.name;
}

export function entrySourceForFood(food: ParsedFood, fallback: FuelSource): LiveFuelSource {
  if (food.certainty === "corrected" && !macrosKnown(food)) return "manual";
  if (food.certainty === "photo") return persistableFuelSource("photo");
  return persistableFuelSource(fallback);
}

export function persistableMacros(food: ParsedFood): {
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
} | null {
  if (food.calories == null) return null;
  return {
    calories: food.calories,
    protein_g: food.protein_g ?? 0,
    carbs_g: food.carbs_g ?? 0,
    fat_g: food.fat_g ?? 0,
  };
}
