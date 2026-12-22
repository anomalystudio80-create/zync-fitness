import {
  applyCalorieCorrection,
  mealReadyToSave,
  parseMealText,
} from "@/lib/fuel/parseMealText";
import { photoEstimateToFoods } from "@/lib/fuel/photoFoods";
import {
  entrySourceForFood,
  persistableMacros,
  sumFuelDay,
} from "@/lib/fuel/totals";
import { adherenceScore7d } from "@/lib/macroIntelligence";
import type { DailyMacroRow, MacroTotals } from "@/lib/macroIntelligence/types";
import type { FuelEntry } from "@/types/database";
import { expect, type ExamArea } from "../harness.ts";
import { excerpt, readSrc } from "../source.ts";

function entry(patch: Partial<FuelEntry> & Pick<FuelEntry, "name" | "calories">): FuelEntry {
  return {
    id: patch.id ?? patch.name,
    user_id: "exam-fuel",
    date: "2026-12-22",
    slot: patch.slot ?? "lunch",
    name: patch.name,
    calories: patch.calories,
    protein_g: patch.protein_g ?? 0,
    carbs_g: patch.carbs_g ?? 0,
    fat_g: patch.fat_g ?? 0,
    grams: patch.grams ?? 100,
    source: patch.source ?? "text",
    created_at: "2026-12-22T12:00:00.000Z",
  };
}

function day(patch: Partial<DailyMacroRow> & { calories: number; protein: number }): DailyMacroRow {
  const verified: MacroTotals = {
    calories: patch.calories,
    protein_g: patch.protein,
    carbs_g: 0,
    fat_g: 0,
  };
  return {
    local_date: patch.local_date ?? "2026-12-22",
    verified,
    flagged: { calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0 },
    logged_meal_count: 1,
    confirmed_item_count: 1,
    unconfirmed_item_count: 0,
    has_confirmed_intake: true,
    day_trust: 1,
    ...patch,
  };
}

export const fuelArea: ExamArea = {
  id: "4",
  name: "Fuel / Nutrition & Photo Meals",
  checks: [
    {
      id: "4.1",
      name: "Manual text log matches catalog foods (pollo, arroz) and is ready to save",
      run() {
        const foods = parseMealText("pollo, arroz");
        expect(foods.length === 2, `parsed ${foods.length} foods`);
        expect(foods[0]!.certainty === "catalog" && (foods[0]!.calories ?? 0) > 0, "pollo did not match catalog");
        expect(foods[1]!.certainty === "catalog" && (foods[1]!.calories ?? 0) > 0, "arroz did not match catalog");
        expect(mealReadyToSave(foods), "catalog meal is not ready to save");
        const unknown = parseMealText("xyzzyfood");
        expect(unknown[0]?.certainty === "unknown", "unknown token was treated as catalog");
        expect(!mealReadyToSave(unknown), "unknown meal must not save until kcal is entered");
      },
    },
    {
      id: "4.2",
      name: "Scanned photo meal persists source: 'photo' when calories are not edited",
      run() {
        const foods = photoEstimateToFoods({
          items: [
            {
              name: "Arepa with cheese",
              kcal: 280,
              protein_g: 10,
              carbs_g: 35,
              fat_g: 11,
              grams: 110,
              portion: "1 arepa",
            },
          ],
        } as never);
        expect(foods.length === 1 && foods[0]!.certainty === "photo", "photo estimate is not certainty=photo");
        expect(entrySourceForFood(foods[0]!, "text") === "photo", `unedited photo source is ${entrySourceForFood(foods[0]!, "text")}`);
        expect(persistableMacros(foods[0]!)?.calories === 280, "photo macros dropped");
      },
    },
    {
      id: "4.3",
      name: "Editing calories on a photo meal keeps source: 'photo'",
      run() {
        const [photo] = photoEstimateToFoods({
          items: [
            {
              name: "Bandeja paisa",
              kcal: 1350,
              protein_g: 60,
              carbs_g: 120,
              fat_g: 70,
              grams: 850,
              portion: "1 plate",
            },
          ],
        } as never);
        expect(photo, "missing photo food");
        const edited = applyCalorieCorrection(photo!, 1100);
        const source = entrySourceForFood(edited, "text");
        expect(
          source === "photo",
          `calorie edit changed certainty to '${edited.certainty}' and persisted source '${source}' instead of 'photo'.`,
        );
      },
    },
    {
      id: "4.4",
      name: "Multi-food save does not silently keep partial inserts on error",
      run() {
        const save = excerpt("app/(tabs)/fuel.tsx", /const saveFoods = async/, /const remove = async/);
        const batch = /await addFuelEntries/.test(save) && /fuelDraftsFromFoods/.test(save);
        expect(batch, "saveFoods is no longer a sequential addFuelEntry loop — update this check");
        expect(
          !/for \(const food of foods\)/.test(save),
          "saveFoods fell back to a sequential addFuelEntry loop, which can keep food 1 if food 2 throws",
        );
        const live = readSrc("src/services/supabaseBackend.ts");
        expect(
          /async addFuelEntries/.test(live) && /\.insert\(\s*drafts\.map/.test(live),
          "addFuelEntries must insert the whole meal in one statement so a failure keeps nothing",
        );
      },
    },
    {
      id: "4.5",
      name: "Day totals sum kcal + macros; kcal-only manual rows do not fake 0 macros",
      run() {
        const totals = sumFuelDay([
          entry({ name: "Chicken breast", calories: 165, protein_g: 31, carbs_g: 0, fat_g: 4, source: "text" }),
          entry({ name: "Rice", calories: 205, protein_g: 4, carbs_g: 45, fat_g: 0, source: "photo" }),
          entry({ name: "Guessed snack", calories: 200, protein_g: 0, carbs_g: 0, fat_g: 0, source: "manual" }),
        ]);
        expect(totals.calories === 570, `calories ${totals.calories}`);
        expect(totals.protein === 35, `protein included the kcal-only 0 (${totals.protein})`);
        expect(totals.carbs === 45, `carbs ${totals.carbs}`);
        expect(totals.incompleteCount === 1 && !totals.macrosComplete, "kcal-only row was treated as complete macros");
      },
    },
    {
      id: "4.6",
      name: "7-day adherence is 1 on target and drops when protein/kcal miss",
      run() {
        const target: MacroTotals = { calories: 2500, protein_g: 180, carbs_g: 250, fat_g: 70 };
        const hit = adherenceScore7d([day({ calories: 2500, protein: 180 })], target);
        expect(hit === 1, `on-target score is ${hit}`);
        const miss = adherenceScore7d([day({ calories: 1200, protein: 40 })], target);
        expect(miss < hit, `miss score ${miss} did not drop`);
        expect(adherenceScore7d([], target) === 0, "empty week should be 0");
      },
    },
    {
      id: "4.7",
      name: "Native photo source is allowed on persist (LIVE_FUEL_SOURCES includes photo)",
      run() {
        const totals = readSrc("src/lib/fuel/totals.ts");
        expect(/"photo"/.test(totals) && /LIVE_FUEL_SOURCES/.test(totals), "photo is not a live fuel source");
      },
    },
  ],
};
