import assert from "node:assert/strict";
import { test } from "node:test";

import {
  readWorkoutPrefs,
  shouldEnterRestAfterSet,
  writeWorkoutPrefs,
} from "../src/lib/workoutPrefs.ts";

test("shouldEnterRestAfterSet is on by default preference", () => {
  assert.equal(shouldEnterRestAfterSet(true), true);
  assert.equal(shouldEnterRestAfterSet(false), false);
});

test("workout prefs persist restTimerEnabled locally", async () => {
  const userId = `prefs-test-${Date.now()}`;
  const initial = await readWorkoutPrefs(userId);
  assert.equal(initial.restTimerEnabled, true, "default on");

  const off = await writeWorkoutPrefs(userId, { restTimerEnabled: false });
  assert.equal(off.restTimerEnabled, false);
  assert.equal((await readWorkoutPrefs(userId)).restTimerEnabled, false);

  const on = await writeWorkoutPrefs(userId, { restTimerEnabled: true });
  assert.equal(on.restTimerEnabled, true);
  assert.equal((await readWorkoutPrefs(userId)).restTimerEnabled, true);
});
