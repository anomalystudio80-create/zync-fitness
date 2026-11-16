import assert from "node:assert/strict";
import { test } from "node:test";

import { recapAfterSession, recapWeek, startOfLocalWeek } from "../src/lib/sessionRecap.ts";
import { lift, workout } from "./fixtures.ts";

test("local week is Sunday through Saturday", () => {
  assert.equal(startOfLocalWeek("2026-11-09"), "2026-11-08");
  assert.equal(startOfLocalWeek("2026-11-08"), "2026-11-08");
});

test("post-session recap uses logged numbers and skips claims without a baseline", () => {
  const current = workout({
    id: "today",
    status: "Completed",
    date: "2026-11-09",
    exercises: [
      lift({
        exercise_name: "Bench press",
        sets: 3,
        reps: 8,
        weight_used: 60,
      }),
    ],
  });
  const firstWeek = recapAfterSession({ workout: current, history: [] });
  assert.equal(firstWeek.strength.length, 0);
  assert.equal(firstWeek.volumeKg, 3 * 8 * 60);
  assert.equal(firstWeek.durationKind, "unknown");
  assert.equal(firstWeek.nextStepKey, "recap.nextBaseline");

  const previous = workout({
    id: "last",
    status: "Completed",
    date: "2026-11-06",
    exercises: [
      lift({
        exercise_name: "Bench press",
        sets: 3,
        reps: 8,
        weight_used: 55,
      }),
    ],
  });
  const compared = recapAfterSession({
    workout: current,
    history: [previous],
    nextProtocolTitle: "Pull strength",
  });
  assert.equal(compared.strength[0]?.direction, "up");
  assert.equal(compared.nextStepKey, "recap.nextNamed");
  assert.match(compared.strength[0]?.previous ?? "", /55 kg/);
  assert.match(compared.strength[0]?.current ?? "", /60 kg/);
});

test("weekly recap ignores pending rows and partial weight", () => {
  const recap = recapWeek({
    onDate: "2026-11-09",
    workouts: [
      workout({
        id: "p",
        status: "Pending",
        date: "2026-11-09",
        exercises: [lift({ exercise_name: "Squat", weight_used: 100 })],
      }),
      workout({
        id: "c",
        status: "Completed",
        date: "2026-11-08",
        type: "Active Recovery",
        exercises: [lift({ exercise_name: "Walk", sets: null, reps: null, time_minutes: 20 })],
      }),
    ],
  });
  assert.equal(recap.completedSessions, 1);
  assert.equal(recap.trainingSessions, 0);
  assert.equal(recap.restSessions, 1);
  assert.equal(recap.strength.length, 0);
  assert.ok(recap.notes.includes("recap.noteNeedTwoLifts"));
  assert.equal(recap.nextStepKey, "recap.weekNeedData");
  assert.equal(recap.from, "2026-11-08");
  assert.equal(recap.to, "2026-11-14");
});

test("empty week next step is a baseline, not an invented improvement", () => {
  const recap = recapWeek({
    onDate: "2026-11-09",
    workouts: [
      workout({
        id: "p",
        status: "Pending",
        date: "2026-11-09",
        exercises: [lift({ exercise_name: "Squat", weight_used: 100 })],
      }),
    ],
  });
  assert.equal(recap.completedSessions, 0);
  assert.equal(recap.strength.length, 0);
  assert.equal(recap.nextStepKey, "recap.weekStart");
  assert.ok(recap.notes.includes("recap.noteNoWeekSessions"));
});
