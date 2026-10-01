import { computeFuelTarget } from "@/lib/fuel/targets";
import { today } from "@/lib/dates";
import { fetchFuelEntries, fetchFuelTarget } from "@/services/database";
import type { FuelEntry, FuelSlot, UserProfile } from "@/types/database";

/** One logged food the coach is allowed to name. */
export type FuelPromptMeal = {
  slot: FuelSlot;
  name: string;
  protein_g: number;
};

/** Compact day log for the trainer. Null when nothing has been logged. */
export type FuelPrompt = {
  caloriesEaten: number;
  caloriesTarget: number;
  proteinEaten: number;
  proteinTarget: number;
  lastMealAt: string | null;
  preWorkoutLogged: boolean;
  meals: FuelPromptMeal[];
};

export async function loadFuelPrompt(profile: UserProfile): Promise<FuelPrompt | null> {
  try {
    const [saved, entries] = await Promise.all([
      fetchFuelTarget(profile.id),
      fetchFuelEntries(profile.id, today()),
    ]);
    if (entries.length === 0) return null;
    const target = saved ?? computeFuelTarget(profile);
    if (!target) return null;
    const eaten = sum(entries);
    const last = entries[entries.length - 1];
    return {
      caloriesEaten: eaten.calories,
      caloriesTarget: target.calories,
      proteinEaten: eaten.protein,
      proteinTarget: target.protein_g,
      lastMealAt: last?.created_at ?? null,
      preWorkoutLogged: entries.some((entry) => entry.slot === "pre_workout"),
      meals: entries.slice(0, 12).map((entry) => ({
        slot: entry.slot,
        name: entry.name,
        protein_g: entry.protein_g,
      })),
    };
  } catch {
    return null;
  }
}

function sum(entries: FuelEntry[]): { calories: number; protein: number } {
  return entries.reduce(
    (total, entry) => ({
      calories: total.calories + entry.calories,
      protein: total.protein + entry.protein_g,
    }),
    { calories: 0, protein: 0 },
  );
}
