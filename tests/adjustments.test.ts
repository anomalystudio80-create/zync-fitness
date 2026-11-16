import assert from "node:assert/strict";
import { test } from "node:test";

import { addDays } from "../src/lib/calendar.ts";
import {
  applyMissedYesterdayToLog,
  previewEquipmentSwap,
  previewMissedYesterday,
  previewShortSession,
} from "../src/lib/sessionAdjustments.ts";
import { lift, workout } from "./fixtures.ts";

test("20-minute cut drops accessories and never increases sets", () => {
  const pending = workout({
    status: "Pending",
    exercises: [
      lift({ exercise_name: "Bench press", sets: 4, reps: 8, target_muscles: ["chest"] }),
      lift({ exercise_name: "Row", sets: 4, reps: 8, target_muscles: ["back"] }),
      lift({ exercise_name: "Curl", sets: 3, reps: 12, target_muscles: ["biceps"] }),
      lift({ exercise_name: "Kickback", sets: 3, reps: 12, target_muscles: ["triceps"] }),
    ],
  });
  const preview = previewShortSession(pending);
  assert.equal(preview.ok, true);
  if (!preview.ok) return;
  assert.ok(preview.draft.exercises.length <= 3);
  assert.equal(preview.draft.status, "Pending");
  assert.equal(preview.draft.date, pending.date);
  for (const [index, exercise] of preview.draft.exercises.entries()) {
    const before = pending.exercises[index];
    if (before && exercise.exercise_name === before.exercise_name) {
      assert.ok((exercise.sets ?? 0) <= (before.sets ?? 0));
    }
  }
});

test("short session is refused when already short or already logged", () => {
  const timed = workout({
    status: "Pending",
    exercises: [
      lift({
        exercise_name: "Walk",
        sets: null,
        reps: null,
        time_minutes: 15,
        target_muscles: ["calves"],
      }),
    ],
  });
  const already = previewShortSession(timed);
  assert.equal(already.ok, false);

  const done = workout({ status: "Completed", exercises: [lift({ exercise_name: "Squat" })] });
  assert.equal(previewShortSession(done).ok, false);
});

test("missed yesterday reschedules the pending session and never marks it completed", () => {
  const today = "2026-11-09";
  const yesterday = addDays(today, -1);
  const missed = workout({
    id: "y-pending",
    status: "Pending",
    date: yesterday,
    exercises: [
      lift({ exercise_name: "Squat", sets: 3, reps: 5, target_muscles: ["quads"] }),
    ],
  });
  const preview = previewMissedYesterday({
    today,
    todayWorkout: null,
    yesterdayWorkout: missed,
  });
  assert.equal(preview.ok, true);
  if (!preview.ok || preview.kind !== "missed-reschedule") return;
  assert.equal(preview.plan.yesterdayDraft.status, "Skipped");
  assert.equal(preview.plan.yesterdayDraft.date, yesterday);
  assert.notEqual(preview.plan.yesterdayDraft.status, "Completed");
  assert.equal(preview.plan.todayDraft?.status, "Pending");
  assert.equal(preview.plan.todayDraft?.date, today);
  assert.equal(preview.plan.todayDraft?.exercises[0]?.exercise_name, "Squat");
  assert.equal(preview.summaryKey, "adjust.missedReschedule");
});

test("missed yesterday rest day is skipped, not completed, and does not invent training", () => {
  const preview = previewMissedYesterday({
    today: "2026-11-09",
    todayWorkout: workout({
      status: "Pending",
      date: "2026-11-09",
      exercises: [lift({ exercise_name: "Bench press" })],
    }),
    yesterdayWorkout: workout({
      id: "y-rest",
      status: "Pending",
      date: "2026-11-08",
      type: "Active Recovery",
      exercises: [
        lift({
          exercise_name: "Easy walk",
          sets: null,
          reps: null,
          time_minutes: 20,
          target_muscles: ["calves"],
        }),
      ],
    }),
  });
  assert.equal(preview.ok, true);
  if (!preview.ok || preview.kind !== "missed-reschedule") return;
  assert.equal(preview.plan.yesterdayDraft.status, "Skipped");
  assert.equal(preview.plan.yesterdayDraft.type, "Active Recovery");
  assert.equal(preview.plan.todayDraft, null);
  assert.equal(preview.summaryKey, "adjust.missedRestSkip");
});

test("missed yesterday refuses completed today, completed yesterday, and an active session", () => {
  const today = "2026-11-09";
  assert.equal(
    previewMissedYesterday({
      today,
      todayWorkout: workout({ status: "Completed", date: today }),
      yesterdayWorkout: null,
    }).ok,
    false,
  );
  assert.equal(
    previewMissedYesterday({
      today,
      todayWorkout: workout({ status: "Pending", date: today }),
      yesterdayWorkout: workout({
        status: "Completed",
        date: "2026-11-08",
        type: "Workout",
      }),
    }).ok,
    false,
  );
  assert.equal(
    previewMissedYesterday({
      today,
      todayWorkout: workout({
        status: "Pending",
        date: today,
        exercises: [lift({ exercise_name: "Row" })],
      }),
      yesterdayWorkout: workout({
        id: "y",
        status: "Pending",
        date: "2026-11-08",
        exercises: [lift({ exercise_name: "Squat" })],
      }),
      sessionStarted: true,
    }).ok,
    false,
  );
});

test("same remaining plan is not duplicated; different queues are replaced not stacked", () => {
  const today = "2026-11-09";
  const squat = [lift({ exercise_name: "Squat", sets: 3, reps: 5 })];
  const keep = previewMissedYesterday({
    today,
    todayWorkout: workout({
      id: "t",
      status: "Pending",
      date: today,
      exercises: squat,
    }),
    yesterdayWorkout: workout({
      id: "y",
      status: "Pending",
      date: "2026-11-08",
      exercises: squat,
    }),
  });
  assert.equal(keep.ok, true);
  if (keep.ok && keep.kind === "missed-reschedule") {
    assert.equal(keep.plan.todayDraft, null);
    assert.equal(keep.summaryKey, "adjust.missedKeepToday");
  }

  const replace = previewMissedYesterday({
    today,
    todayWorkout: workout({
      id: "t2",
      status: "Pending",
      date: today,
      exercises: [lift({ exercise_name: "Bench press" })],
    }),
    yesterdayWorkout: workout({
      id: "y2",
      status: "Pending",
      date: "2026-11-08",
      exercises: squat,
    }),
  });
  assert.equal(replace.ok, true);
  if (!replace.ok || replace.kind !== "missed-reschedule") return;
  assert.equal(replace.plan.todayDraft?.exercises.length, 1);
  assert.equal(replace.plan.todayDraft?.exercises[0]?.exercise_name, "Squat");
  assert.equal(replace.summaryKey, "adjust.missedRescheduleReplace");
});

test("empty yesterday keeps today's remaining plan and records a skip, then survives reload", () => {
  const today = "2026-11-09";
  const yesterday = addDays(today, -1);
  const todayPending = workout({
    id: "today-pending",
    status: "Pending",
    date: today,
    user_id: "user-1",
    exercises: [lift({ exercise_name: "Deadlift" })],
  });
  const preview = previewMissedYesterday({
    today,
    todayWorkout: todayPending,
    yesterdayWorkout: null,
  });
  assert.equal(preview.ok, true);
  if (!preview.ok || preview.kind !== "missed-reschedule") return;
  assert.equal(preview.plan.todayDraft, null);
  assert.equal(preview.plan.yesterdayDraft.status, "Skipped");
  assert.equal(preview.summaryKey, "adjust.missedEmptyYesterday");

  const applied = applyMissedYesterdayToLog([todayPending], preview.plan, "user-1");
  const reloaded = JSON.parse(JSON.stringify(applied)) as typeof applied;
  const y = reloaded.find((row) => row.date === yesterday);
  const t = reloaded.find((row) => row.date === today);
  assert.equal(y?.status, "Skipped");
  assert.notEqual(y?.status, "Completed");
  assert.equal(t?.id, "today-pending");
  assert.equal(t?.status, "Pending");
  assert.equal(t?.exercises[0]?.exercise_name, "Deadlift");
});

test("apply missed-yesterday preserves a completed log and does not stack onto it", () => {
  const today = "2026-11-09";
  const completedToday = workout({
    id: "done",
    status: "Completed",
    date: today,
    user_id: "user-1",
    exercises: [lift({ exercise_name: "Bench press", weight_used: 60 })],
  });
  const missed = workout({
    id: "y",
    status: "Pending",
    date: "2026-11-08",
    user_id: "user-1",
    exercises: [lift({ exercise_name: "Squat" })],
  });
  const preview = previewMissedYesterday({
    today,
    todayWorkout: completedToday,
    yesterdayWorkout: missed,
  });
  assert.equal(preview.ok, false);

  const forced = applyMissedYesterdayToLog(
    [completedToday, missed],
    {
      yesterdayDate: "2026-11-08",
      yesterdayId: "y",
      yesterdayDraft: {
        type: "Workout",
        status: "Skipped",
        date: "2026-11-08",
        exercises: [],
      },
      todayDraft: {
        type: "Workout",
        status: "Pending",
        date: today,
        exercises: [{ exercise_name: "Squat", target_muscles: ["quads"] }],
      },
    },
    "user-1",
  );
  const todayRows = forced.filter((row) => row.date === today);
  assert.equal(todayRows.length, 1);
  assert.equal(todayRows[0]?.status, "Completed");
  assert.equal(todayRows[0]?.exercises[0]?.exercise_name, "Bench press");
  assert.equal(forced.find((row) => row.id === "y")?.status, "Skipped");
});

test("equipment swap tells the truth when no alternative exists", () => {
  const pending = workout({
    status: "Pending",
    exercises: [
      lift({
        exercise_name: "Bench press",
        target_muscles: ["chest", "triceps", "shoulders"],
      }),
    ],
  });
  const swapped = previewEquipmentSwap(pending, "Bench press", ["dumbbells"]);
  assert.equal(swapped.ok, true);
  if (swapped.ok) {
    assert.notEqual(swapped.draft.exercises[0]?.exercise_name, "Bench press");
    assert.equal(swapped.draft.exercises[0]?.weight_used ?? null, null);
  }

  const none = previewEquipmentSwap(pending, "Not here", ["bodyweight"]);
  assert.equal(none.ok, false);
});
