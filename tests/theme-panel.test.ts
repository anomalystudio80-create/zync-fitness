import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

test("ThemePanel is the shared merged-card surface for GlowCard and SurfaceCard", () => {
  const panel = read("src/components/ui/ThemePanel.tsx");
  const glow = read("src/components/ui/GlowCard.tsx");
  const surface = read("src/components/ui/SurfaceCard.tsx");
  const chrome = read("src/lib/mergedChrome.ts");
  assert.match(panel, /export function ThemePanel/);
  assert.match(panel, /MERGED/);
  assert.match(glow, /ThemePanel/);
  assert.match(surface, /ThemePanel/);
  assert.match(chrome, /export const MERGED/);
  assert.match(chrome, /export const FREE_HOY/);
  assert.match(chrome, /yellow/);
});

test("Free no-split Hoy ships V3 blend tokens (yellow border, dark Empezar)", () => {
  const hero = read("src/components/today/HoyMergedHero.tsx");
  assert.match(hero, /FREE_HOY/);
  assert.match(hero, /cardYellowBorder/);
  assert.match(hero, /startBlend/);
  assert.match(hero, /hoy-free-mascot-reserve/);
  assert.match(hero, /__DEV__/);
  assert.doesNotMatch(hero, /HoyExploreVariant = "v1" \| "v2" \| "v3" \| "v4"/);
});

test("WeekCard and ProtocolHud use ThemePanel chrome", () => {
  const hero = read("src/components/today/TodayHero.tsx");
  const hud = read("src/components/ProtocolHud.tsx");
  assert.match(hero, /ThemePanel/);
  assert.match(hero, /testID="week-card"/);
  assert.match(hero, /MERGED\.dot/);
  assert.match(hud, /ThemePanel/);
  assert.match(hud, /useSplitTheme/);
});
