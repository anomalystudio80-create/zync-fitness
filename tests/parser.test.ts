import assert from "node:assert/strict";
import { test } from "node:test";

import {
  applyCalorieCorrection,
  foodReadyToSave,
  mealReadyToSave,
  parseMealText,
} from "../src/lib/fuel/parseMealText.ts";
import { isKcalOnlyEntry, persistableMacros, sumFuelDay } from "../src/lib/fuel/totals.ts";
import type { FuelEntry } from "../src/types/database.ts";

function entry(patch: Partial<FuelEntry> & { name: string; calories: number }): FuelEntry {
  return {
    id: patch.id ?? patch.name,
    user_id: "user-1",
    date: "2026-11-09",
    slot: patch.slot ?? "lunch",
    name: patch.name,
    calories: patch.calories,
    protein_g: patch.protein_g ?? 0,
    carbs_g: patch.carbs_g ?? 0,
    fat_g: patch.fat_g ?? 0,
    grams: patch.grams ?? null,
    source: patch.source ?? "text",
    created_at: "2026-11-09T12:00:00.000Z",
  };
}

test("catalog match is an estimate, not a precise invented value", () => {
  const [chicken] = parseMealText("chicken");
  assert.equal(chicken?.certainty, "catalog");
  assert.equal(chicken?.matched, true);
  assert.ok((chicken?.calories ?? 0) > 0);
  assert.equal(chicken?.noteKey, "fuel.catalogNote");
  assert.equal(foodReadyToSave(chicken!), true);
});

test("Spanish aliases resolve without fabricating unknown foods", () => {
  const foods = parseMealText("pollo, arroz, huevo");
  assert.equal(foods.length, 3);
  assert.ok(foods.every((food) => food.certainty === "catalog"));
  assert.equal(foods[0]?.name, "Chicken breast");
});

test("wholly unknown meals are null nutrition, not a known zero, and cannot save", () => {
  const [mystery] = parseMealText("açaí bowl deluxe");
  assert.equal(mystery?.matched, false);
  assert.equal(mystery?.certainty, "unknown");
  assert.equal(mystery?.calories, null);
  assert.equal(mystery?.protein_g, null);
  assert.equal(mystery?.noteKey, "fuel.unknownNote");
  assert.equal(foodReadyToSave(mystery!), false);
  assert.equal(mealReadyToSave([mystery!]), false);
  assert.equal(persistableMacros(mystery!), null);
});

test("mixed meals stay blocked until the unknown part is corrected", () => {
  const foods = parseMealText("chicken, mystery stew");
  assert.equal(foods.length, 2);
  assert.equal(foods[0]?.certainty, "catalog");
  assert.equal(foods[1]?.certainty, "unknown");
  assert.equal(foods[1]?.calories, null);
  assert.equal(mealReadyToSave(foods), false);

  const corrected = foods.map((food, index) =>
    index === 1 ? applyCalorieCorrection(food, 400) : food,
  );
  assert.equal(corrected[1]?.certainty, "corrected");
  assert.equal(corrected[1]?.calories, 400);
  assert.equal(corrected[1]?.protein_g, null);
  assert.equal(mealReadyToSave(corrected), true);
});

test("ambiguous portions in EN and ES are not saved as zero", () => {
  const [en] = parseMealText("some chicken");
  assert.equal(en?.certainty, "ambiguous");
  assert.equal(en?.calories, null);
  assert.equal(foodReadyToSave(en!), false);

  const [es] = parseMealText("un poco de pollo");
  assert.equal(es?.certainty, "ambiguous");
  assert.equal(es?.calories, null);
  assert.equal(es?.name, "Chicken breast");

  const fixedEn = applyCalorieCorrection(en!, 180);
  const fixedEs = applyCalorieCorrection(es!, 180);
  assert.equal(fixedEn.certainty, "corrected");
  assert.equal(fixedEs.certainty, "corrected");
  assert.equal(fixedEn.calories, 180);
  assert.equal(fixedEs.calories, 180);
  assert.equal(mealReadyToSave([fixedEn]), true);
  assert.equal(mealReadyToSave([fixedEs]), true);
});

test("manual correction of 0 on an unknown food is a known zero, not an unsaved unknown", () => {
  const [mystery] = parseMealText("diet soda mystery");
  assert.equal(mystery?.calories, null);
  const zero = applyCalorieCorrection(mystery!, 0);
  assert.equal(zero.certainty, "corrected");
  assert.equal(zero.calories, 0);
  assert.equal(foodReadyToSave(zero), true);
  assert.deepEqual(persistableMacros(zero), {
    calories: 0,
    protein_g: 0,
    carbs_g: 0,
    fat_g: 0,
  });
});

test("valid catalog zero (water) can save; coffee stays a known 5", () => {
  const [water] = parseMealText("water");
  assert.equal(water?.certainty, "catalog");
  assert.equal(water?.calories, 0);
  assert.equal(water?.noteKey, "fuel.knownZero");
  assert.equal(foodReadyToSave(water!), true);

  const [agua] = parseMealText("agua");
  assert.equal(agua?.name, "Water");
  assert.equal(agua?.calories, 0);
  assert.equal(foodReadyToSave(agua!), true);

  const [coffee] = parseMealText("coffee");
  assert.equal(coffee?.calories, 5);
  assert.equal(coffee?.certainty, "catalog");
  assert.notEqual(coffee?.calories, null);
});

test("clearing a correction returns unknown foods to null, not 0", () => {
  const [mystery] = parseMealText("açaí bowl deluxe");
  const filled = applyCalorieCorrection(mystery!, 250);
  assert.equal(filled.calories, 250);
  const cleared = applyCalorieCorrection(filled, null);
  assert.equal(cleared.calories, null);
  assert.equal(cleared.certainty, "unknown");
  assert.equal(foodReadyToSave(cleared), false);
});

test("gram portions scale the catalog serving instead of assuming one plate", () => {
  const [rice] = parseMealText("300g arroz");
  assert.equal(rice?.certainty, "catalog");
  assert.equal(rice?.name, "300 g Rice");
  assert.ok((rice?.calories ?? 0) > 205);
});

test("daily totals never treat unknown or kcal-only macros as a complete known zero", () => {
  const known = sumFuelDay([
    entry({ name: "Chicken breast", calories: 165, protein_g: 31, source: "text" }),
    entry({ name: "Water", calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0, source: "text" }),
  ]);
  assert.equal(known.calories, 165);
  assert.equal(known.protein, 31);
  assert.equal(known.caloriesComplete, true);
  assert.equal(known.macrosComplete, true);
  assert.equal(known.incompleteCount, 0);

  const mixed = sumFuelDay([
    entry({ name: "Chicken breast", calories: 165, protein_g: 31, source: "text" }),
    entry({
      name: "mystery stew",
      calories: 400,
      protein_g: 0,
      carbs_g: 0,
      fat_g: 0,
      source: "manual",
    }),
  ]);
  assert.equal(mixed.calories, 565);
  assert.equal(mixed.protein, 31);
  assert.equal(mixed.macrosComplete, false);
  assert.equal(mixed.incompleteCount, 1);
  assert.equal(
    isKcalOnlyEntry(
      entry({
        name: "mystery stew",
        calories: 400,
        source: "manual",
      }),
    ),
    true,
  );
});

test("one food without catalog data does not wipe the day's known macro totals", () => {
  const day = [
    entry({ name: "Chicken breast", calories: 330, protein_g: 62, carbs_g: 0, fat_g: 7, source: "text" }),
    entry({ name: "Rice", calories: 410, protein_g: 8, carbs_g: 90, fat_g: 1, source: "text" }),
    entry({ name: "Avocado", calories: 240, protein_g: 3, carbs_g: 13, fat_g: 22, source: "text" }),
  ];
  const before = sumFuelDay(day);
  // "Morcilla": not in the catalog, the athlete typed 200 kcal; macros stay unknown.
  const withMorcilla = sumFuelDay([
    ...day,
    entry({ name: "Morcilla", calories: 200, protein_g: 0, carbs_g: 0, fat_g: 0, source: "manual" }),
  ]);
  assert.equal(withMorcilla.calories, before.calories + 200);
  assert.equal(withMorcilla.protein, before.protein);
  assert.equal(withMorcilla.carbs, before.carbs);
  assert.equal(withMorcilla.fat, before.fat);
  assert.equal(withMorcilla.protein, 73);
  assert.equal(withMorcilla.carbs, 103);
  assert.equal(withMorcilla.fat, 30);
  assert.equal(withMorcilla.macrosComplete, false);
  assert.equal(withMorcilla.incompleteCount, 1);
  // Unknown kcal are never invented: a kcal-less food cannot even be persisted.
  const [unknown] = parseMealText("açaí bowl deluxe");
  assert.equal(unknown?.calories, null);
  assert.equal(persistableMacros(unknown!), null);
});
