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

test("Hoy wires readiness into the pick card and drops the standalone chip row", () => {
  const today = read("app/(tabs)/index.tsx");
  const hero = read("src/components/today/TodayHero.tsx");
  const pill = read("src/components/today/ReadinessPill.tsx");

  assert.match(today, /ReadinessPill/);
  assert.match(today, /variant="onOrange"/);
  assert.match(today, /readiness=\{/);
  assert.doesNotMatch(today, /function Chip\(/);
  assert.doesNotMatch(today, /heart-pulse[\s\S]{0,80}today\.ready/);

  assert.match(hero, /pickHeader/);
  assert.match(hero, /readiness\?: ReactNode/);
  assert.match(hero, /numberOfLines=\{3\}/);
  assert.doesNotMatch(hero, /adjustsFontSizeToFit/);
  assert.match(hero, /testID="today-pick-card"/);

  assert.match(pill, /today\.openReadiness/);
  assert.match(pill, /ZYNC\.obsidian/);
  assert.doesNotMatch(pill, /rgba\(18,19,26,0\.78\)/);
  assert.match(pill, /rgba\(255,255,255,0\.08\)/);
  assert.match(pill, /valueOnOrange/);
  assert.match(pill, /testID/);

  assert.match(hero, /backgroundColor: "transparent"/);
  assert.match(hero, /borderColor: "rgba\(18,19,26,0\.38\)"/);
});
