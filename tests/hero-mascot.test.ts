import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

test("Hoy and Rutinas heroes share blended HeroMascot + muted week chrome", () => {
  const hero = read("src/components/routines/HeroMascot.tsx");
  const hoy = read("src/components/today/TodayHero.tsx");
  const rutinas = read("src/components/routines/ActiveRoutineCard.tsx");

  assert.match(hero, /export function HeroMascot/);
  assert.match(hero, /styles\.rim/);
  assert.match(hero, /styles\.floor/);
  assert.match(hero, /styles\.fade/);
  assert.doesNotMatch(hero, /absoluteFill/);
  assert.match(hoy, /HeroMascot/);
  assert.match(hoy, /chromeFill/);
  assert.match(hoy, /chromeRing/);
  assert.match(hoy, /HERO_MASCOT_BREAKOUT/);
  assert.match(rutinas, /HeroMascot/);
  assert.match(rutinas, /HERO_MASCOT_BREAKOUT/);
});
