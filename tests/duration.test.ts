import assert from "node:assert/strict";
import { test } from "node:test";

import { estimateWorkoutDuration } from "../src/lib/sessionDuration.ts";

test("timed work is labelled timed; mixed sets are estimates", () => {
  const timed = estimateWorkoutDuration([
    { time_minutes: 20, sets: null, reps: null },
    { time_minutes: 10, sets: null, reps: null },
  ]);
  assert.deepEqual(timed, { minutes: 30, kind: "timed" });

  const estimated = estimateWorkoutDuration([
    { sets: 3, reps: 8 },
    { sets: 3, reps: 8 },
  ]);
  assert.equal(estimated.kind, "estimated");
  assert.ok(estimated.minutes > 0);
});
