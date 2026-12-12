import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

test("Hoy pick and Rutinas active card mount SplitGhostWord with carousel tokens", () => {
  const ghost = read("src/components/routines/SplitGhostWord.tsx");
  const hoy = read("src/components/today/TodayHero.tsx");
  const active = read("src/components/routines/ActiveRoutineCard.tsx");
  const split = read("src/components/routines/SplitCard.tsx");

  assert.match(ghost, /export function SplitGhostWord/);
  assert.match(ghost, /ellipsizeMode: "clip"/);
  assert.match(ghost, /WebkitTextStroke/);
  assert.match(hoy, /SplitGhostWord/);
  assert.match(hoy, /theme\.ghost/);
  assert.match(hoy, /styles\.pickGhost/);
  assert.match(active, /SplitGhostWord/);
  assert.match(active, /theme\.ghost/);
  assert.match(split, /SplitGhostWord/);
  assert.match(split, /visual\.ghostWord/);
});
