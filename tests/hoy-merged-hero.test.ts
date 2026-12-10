import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

test("Hoy merged hero clears Habla via onLayout fit and keeps week label in the title column", () => {
  const hero = read("src/components/today/HoyMergedHero.tsx");
  const today = read("app/(tabs)/index.tsx");
  assert.match(hero, /fitMascotAboveActions/);
  assert.match(hero, /hoy-merged-actions/);
  assert.match(hero, /weekPill/);
  assert.match(hero, /zIndex:\s*8/);
  assert.match(today, /HoyMergedHero/);
  assert.match(today, /HoyStatsRow/);
  assert.doesNotMatch(today, /TodayPickCard/);
  // Pending Hoy no longer mounts the old week ring card before the pick.
  assert.match(today, /loggedToday \? \([\s\S]*WeekCard/);
});
