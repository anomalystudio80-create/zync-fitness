import assert from "node:assert/strict";
import { test } from "node:test";

import { PEP_TALK_COUNT, pepTalkIndex, previewRows } from "../src/lib/preWorkout.ts";

test("pre-workout preview lists exercises in plan order with sets × reps or minutes", () => {
  const rows = previewRows([
    { id: "b", exercise_name: "Remo con barra", sets: 3, reps: 10, time_minutes: null, position: 1 },
    { id: "a", exercise_name: "Press banca", sets: 4, reps: 8, time_minutes: null, position: 0 },
    { id: "c", exercise_name: "Bici", sets: null, reps: null, time_minutes: 12, position: 2 },
    { id: "d", exercise_name: "Vacío", sets: 0, reps: 0, time_minutes: 0, position: 3 },
  ]);
  assert.deepEqual(
    rows.map((row) => row.id),
    ["a", "b", "c"],
  );
  assert.deepEqual(rows[0], { id: "a", name: "Press banca", kind: "lift", sets: 4, reps: 8 });
  assert.deepEqual(rows[2], { id: "c", name: "Bici", kind: "timed", minutes: 12 });
});

test("pep line pick is stable for a seed and always in range", () => {
  assert.equal(pepTalkIndex("2026-11-29:w1"), pepTalkIndex("2026-11-29:w1"));
  for (const seed of ["", "x", "2026-11-30:w1", "2026-12-01:abc"]) {
    const i = pepTalkIndex(seed);
    assert.ok(i >= 0 && i < PEP_TALK_COUNT, seed);
  }
});
