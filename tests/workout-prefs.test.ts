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

test("rest timer on: Serie hecha enters rest screen; off: advances with no rest", () => {
  // Mirrors WorkoutPlayer.setDone / ActiveSessionCard.onSetLogged gate.
  const timerOn = shouldEnterRestAfterSet(true);
  const timerOff = shouldEnterRestAfterSet(false);
  assert.equal(timerOn, true, "timer on → show rest phase / RestTimer");
  assert.equal(timerOff, false, "timer off → skip rest, next set/exercise directly");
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
