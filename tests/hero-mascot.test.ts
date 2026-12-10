import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

test("Hoy and Rutinas heroes share soft SVG HeroMascot blooms inside the card", () => {
  const hero = read("src/components/routines/HeroMascot.tsx");
  const hoy = read("src/components/today/TodayHero.tsx");
  const rutinas = read("src/components/routines/ActiveRoutineCard.tsx");

  assert.match(hero, /export function HeroMascot/);
  assert.match(hero, /RadialGradient/);
  assert.match(hero, /Ellipse/);
  assert.match(hero, /FeGaussianBlur/);
  assert.match(hero, /BLOOM_PAD/);
  assert.doesNotMatch(hero, /from "expo-linear-gradient"/);
  assert.doesNotMatch(hero, /borderRadius:\s*999/);
  assert.doesNotMatch(hero, /backgroundColor:\s*hexAlpha/);
  assert.match(hoy, /HeroMascot/);
  assert.match(hoy, /chromeFill/);
  assert.match(hoy, /chromeLabel/);
  assert.match(hoy, /chromeRing/);
  assert.match(hoy, /overflow:\s*"hidden"/);
  assert.match(rutinas, /HeroMascot/);
  assert.match(rutinas, /overflow:\s*"hidden"/);
  // Mascot is a child of the clipped gradient card, not a sibling outside it.
  assert.match(hoy, /<HeroMascot[\s\S]*<\/LinearGradient>/);
  assert.match(rutinas, /<HeroMascot[\s\S]*<\/LinearGradient>/);
});
