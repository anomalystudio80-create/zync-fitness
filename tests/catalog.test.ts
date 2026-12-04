import assert from "node:assert/strict";
import { test } from "node:test";

import { FOOD_CATALOG, matchFood } from "../src/lib/fuel/foods.ts";
import { parseMealText } from "../src/lib/fuel/parseMealText.ts";

const fold = (value: string) =>
  value.trim().toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");

// Alcohol carries kcal that protein/carbs/fat don't explain.
const ALCOHOL = new Set(["cerveza", "vino"]);

test("catalog ids and aliases are unique, so every alias resolves to one food", () => {
  const ids = new Set<string>();
  const owners = new Map<string, string>();
  for (const food of FOOD_CATALOG) {
    assert.ok(!ids.has(food.id), `duplicate id ${food.id}`);
    ids.add(food.id);
    for (const alias of food.aliases) {
      const key = fold(alias);
      const owner = owners.get(key);
      assert.ok(!owner || owner === food.id, `alias "${alias}" is on ${owner} and ${food.id}`);
      owners.set(key, food.id);
    }
  }
});

test("every alias matches its own food", () => {
  for (const food of FOOD_CATALOG) {
    for (const alias of food.aliases) {
      assert.equal(matchFood(alias)?.id, food.id, `"${alias}" should match ${food.id}`);
    }
  }
});

test("catalog servings are realistic and kcal agree with macros", () => {
  for (const food of FOOD_CATALOG) {
    assert.ok(food.grams > 0, `${food.id} grams`);
    for (const value of [food.kcal, food.protein, food.carbs, food.fat]) {
      assert.ok(Number.isFinite(value) && value >= 0, `${food.id} has a bad value`);
    }
    if (ALCOHOL.has(food.id) || food.kcal < 30) continue;
    const fromMacros = food.protein * 4 + food.carbs * 4 + food.fat * 9;
    // Fiber-heavy vegetables read a little high from 4/4/9, so allow 15% or 15 kcal.
    const drift = Math.abs(fromMacros - food.kcal);
    assert.ok(
      drift <= Math.max(15, food.kcal * 0.15),
      `${food.id}: ${food.kcal} kcal vs ${fromMacros} from macros`,
    );
  }
});

test("Colombian foods resolve to the specific dish, not a shorter generic word", () => {
  const cases: [string, string][] = [
    ["arepa", "arepa-blanca"],
    ["arepa de queso", "arepa-queso"],
    ["Arepa con queso", "arepa-queso"],
    ["patacón", "patacon"],
    ["bandeja paisa", "bandeja-paisa"],
    ["frijoles", "beans"],
    ["frijoles antioqueños", "frijoles-antioquenos"],
    ["arroz blanco", "rice"],
    ["arroz con pollo", "arroz-con-pollo"],
    ["chicharrón", "chicharron"],
    ["huevos pericos", "huevos-pericos"],
    ["buñuelo", "bunuelo"],
    ["pandebono", "pandebono"],
    ["empanada", "empanada"],
    ["ajiaco", "ajiaco"],
    ["sancocho de gallina", "sancocho"],
    ["aguapanela", "aguapanela"],
    ["agua de panela", "aguapanela"],
    ["agua", "water"],
    ["tinto", "tinto"],
    ["café", "coffee"],
    ["vino tinto", "vino"],
    ["mazamorra", "mazamorra"],
    ["plátano maduro", "platano-maduro"],
    ["plátano", "banana"],
    ["papa criolla", "papa-criolla"],
    ["papa", "potato"],
    ["carne asada", "carne-asada"],
    ["carne", "beef"],
    ["pollo asado", "pollo-asado"],
    ["pollo", "chicken"],
    ["jugo de lulo", "jugo-lulo"],
    ["jugo de mora", "jugo-mora"],
    ["jugo de maracuyá", "jugo-maracuya"],
    ["jugo de naranja", "jugo-naranja"],
    ["avena", "oats"],
    ["avena en leche", "avena-bebida"],
    ["pan", "bread"],
    ["coca cola zero", "gaseosa-zero"],
    ["coca cola", "gaseosa"],
  ];
  for (const [query, id] of cases) {
    assert.equal(matchFood(query)?.id, id, `"${query}" should match ${id}`);
  }
});

test("whole words win over substrings, with a plural fallback", () => {
  assert.equal(matchFood("pandebono")?.id, "pandebono");
  assert.equal(matchFood("chickens")?.id, "chicken");
  assert.equal(matchFood("açaí bowl deluxe"), null);
});

test("a typical paisa breakfast parses into catalog estimates", () => {
  const foods = parseMealText("2 arepas, huevos pericos y tinto");
  assert.equal(foods.length, 3);
  assert.ok(foods.every((food) => food.certainty === "catalog"));
  assert.equal(foods[0]?.calories, 300);
  assert.equal(foods[1]?.name, "Huevos pericos");
  assert.equal(foods[2]?.name, "Tinto");
});
