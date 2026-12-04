import assert from "node:assert/strict";
import { test } from "node:test";

import { FOOD_CATALOG, foldFoodText } from "../src/lib/fuel/foods.ts";
import { localizedFoodName } from "../src/lib/fuel/foodNames.ts";
import { parseMealText } from "../src/lib/fuel/parseMealText.ts";
import { afterSessionFoods, beforeSessionFoods } from "../src/lib/fuel/suggestions.ts";

test("every catalog food has a Spanish name", () => {
  for (const food of FOOD_CATALOG) {
    assert.ok(food.nameEs && food.nameEs.trim().length > 0, `${food.id} is missing nameEs`);
  }
});

test("catalog names map back to exactly one food in both languages", () => {
  const owner = new Map<string, string>();
  for (const food of FOOD_CATALOG) {
    for (const name of new Set([foldFoodText(food.name), foldFoodText(food.nameEs)])) {
      const prev = owner.get(name);
      assert.ok(!prev || prev === food.id, `"${name}" is used by ${prev} and ${food.id}`);
      owner.set(name, food.id);
    }
  }
});

test("pre- and post-workout suggestions display in Spanish", () => {
  const suggested = [
    ...beforeSessionFoods({ verdict: "clear", sessionMinutes: 45, recovery: false }),
    ...beforeSessionFoods({ verdict: "hold", sessionMinutes: 45, recovery: false }),
    ...afterSessionFoods({ sessionMinutes: 45, recovery: false }),
    ...afterSessionFoods({ sessionMinutes: 45, recovery: true }),
  ];
  assert.ok(suggested.length >= 6);
  for (const food of suggested) {
    const es = localizedFoodName(food.name, "es");
    const entry = FOOD_CATALOG.find((f) => f.name === food.name);
    assert.ok(entry, `${food.name} should come from the catalog`);
    assert.equal(es, entry.nameEs);
    assert.equal(localizedFoodName(food.name, "en"), food.name);
  }
});

test("known translations", () => {
  assert.equal(localizedFoodName("Greek yogurt", "es"), "Yogur griego");
  assert.equal(localizedFoodName("Banana", "es"), "Banano");
  assert.equal(localizedFoodName("Water", "es"), "Agua");
  assert.equal(localizedFoodName("Yogur griego", "en"), "Greek yogurt");
});

test("portion prefixes from the meal parser are kept", () => {
  assert.equal(localizedFoodName("2 × Banana", "es"), "2 × Banano");
  assert.equal(localizedFoodName("150 g Greek yogurt", "es"), "150 g Yogur griego");
  for (const item of parseMealText("2 bananas, 150g greek yogurt")) {
    assert.notEqual(localizedFoodName(item.name, "es"), item.name, item.name);
  }
});

test("foods the athlete typed stay as typed", () => {
  assert.equal(localizedFoodName("Mom's lasagna", "es"), "Mom's lasagna");
  assert.equal(localizedFoodName("", "es"), "");
});
