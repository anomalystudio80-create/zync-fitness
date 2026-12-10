import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { readinessAccent } from "../src/lib/readiness.ts";
import { ZYNC } from "../src/lib/theme.ts";

const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

test("readinessAccent maps each verdict to a distinct state colour", () => {
  assert.equal(readinessAccent("clear"), ZYNC.orange);
  assert.equal(readinessAccent("around"), ZYNC.orange);
  assert.equal(readinessAccent("hold"), ZYNC.ember);
  assert.equal(readinessAccent("baseline"), ZYNC.steel);
  assert.equal(readinessAccent("loading"), ZYNC.ghost);
});

test("Hoy puts readiness under the merged hero with a themed row", () => {
  const today = read("app/(tabs)/index.tsx");
  const hero = read("src/components/today/TodayHero.tsx");
  const merged = read("src/components/today/HoyMergedHero.tsx");
  const pill = read("src/components/today/ReadinessPill.tsx");

  assert.match(today, /TodayReadinessRow/);
  assert.match(today, /readinessView\.headline/);
  assert.match(today, /HoyMergedHero/);
  assert.match(today, /mergedSubtitle/);
  assert.doesNotMatch(today, /variant="onOrange"/);
  assert.doesNotMatch(today, /function Chip\(/);

  assert.match(hero, /export function TodayReadinessRow/);
  assert.match(hero, /testID="today-readiness-row"/);

  assert.match(merged, /fitMascotAboveActions/);
  assert.match(merged, /HeroMascot/);
  assert.match(merged, /testID="hoy-merged-hero"/);
  assert.match(merged, /weekPill/);

  // Done card still hosts the compact pill.
  assert.match(today, /ReadinessPill/);
  assert.match(today, /variant="surface"/);
  assert.match(pill, /today\.openReadiness/);
  assert.match(pill, /ZYNC\.obsidian/);
  assert.match(pill, /valueOnOrange/);
  assert.match(pill, /testID/);
});
