import {
  entrySourceForFood,
  persistableFuelName,
  persistableMacros,
} from "@/lib/fuel/totals";
import type { ParsedFood } from "@/lib/fuel/parseMealText";
import type { FuelEntryDraft } from "@/services/backendTypes";
import type { DateString, FuelSlot, FuelSource } from "@/types/database";

/** All-or-nothing drafts for a meal save. Foods without persistable macros are dropped. */
export function fuelDraftsFromFoods(input: {
  foods: readonly ParsedFood[];
  source: FuelSource;
  slot: FuelSlot;
  date: DateString;
}): FuelEntryDraft[] {
  const drafts: FuelEntryDraft[] = [];
  for (const food of input.foods) {
    const macros = persistableMacros(food);
    if (!macros) continue;
    drafts.push({
      date: input.date,
      slot: input.slot,
      name: persistableFuelName(food),
      calories: macros.calories,
      protein_g: macros.protein_g,
      carbs_g: macros.carbs_g,
      fat_g: macros.fat_g,
      grams: food.grams,
      source: entrySourceForFood(food, input.source),
    });
  }
  return drafts;
}
