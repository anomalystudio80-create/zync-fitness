import assert from "node:assert/strict";
import { test } from "node:test";

import {
  eventsFromWorkouts,
  intelligenceFromLogs,
  volumeForLocalWeek,
} from "../src/lib/muscleIntelligence/index.ts";
import { stimulusPatches } from "../src/lib/stimulus.ts";
import { DEMO_USER_ID, mockBackend } from "../src/services/mockBackend.ts";

const DATE = "2099-06-01";
const NOW = new Date(`${DATE}T18:00:00.000Z`);

test("finish → workout_sets without set_type is 0 completed volume; Body Map stimulus still fires", async () => {
  await mockBackend.reset();
  const created = await mockBackend.createWorkout(DEMO_USER_ID, {
    type: "Workout",
    date: DATE,
    exercises: [
      {
        exercise_name: "Barbell Bench Press",
        sets: 3,
        reps: 8,
        weight_used: 60,
        target_muscles: ["chest", "triceps", "shoulders"],
      },
      {
        exercise_name: "Cable Triceps Pushdown",
        sets: 3,
        reps: 12,
        weight_used: 25,
        target_muscles: ["triceps"],
      },
    ],
  });
  const benchId = created.exercises[0]!.id;
  const pushId = created.exercises[1]!.id;

  await mockBackend.updateExercise(benchId, { sets: 3, reps: 8, weight_used: 60 });
  await mockBackend.updateExercise(pushId, { sets: 2, reps: 12, weight_used: 25 });
  await mockBackend.insertWorkoutSets(DEMO_USER_ID, created.id, [
    { workout_exercise_id: benchId, set_index: 1, reps: 8, weight_kg: 60, rir: 2 },
    { workout_exercise_id: benchId, set_index: 2, reps: 8, weight_kg: 60, rir: 2 },
    { workout_exercise_id: benchId, set_index: 3, reps: 8, weight_kg: 60, rir: 1 },
    { workout_exercise_id: pushId, set_index: 1, reps: 12, weight_kg: 25, rir: 2 },
    { workout_exercise_id: pushId, set_index: 2, reps: 12, weight_kg: 25, rir: 2 },
  ]);
  await mockBackend.updateWorkout(created.id, { status: "Completed" });

  const finished = (await mockBackend.getWorkoutForDate(DEMO_USER_ID, DATE))!;
  const setRows = await mockBackend.getWorkoutSets(created.id);
  assert.equal(setRows.length, 5);
  assert.equal(setRows[0]!.set_type, null);

  const decayed = (await mockBackend.getMuscleStates(DEMO_USER_ID)).map((row) => ({
    ...row,
    fatigue_level: 0,
  }));
  const patches = stimulusPatches(decayed, finished, setRows);
  const chestPatch = patches.find((row) => row.muscle_group === "chest");
  const triPatch = patches.find((row) => row.muscle_group === "triceps");
  assert.ok(chestPatch && chestPatch.fatigue_level! > 0, "summary fallback still loads chest");
  assert.ok(triPatch && triPatch.fatigue_level! > 0, "secondary + isolation still load triceps");

  const legacySnap = intelligenceFromLogs({
    userId: DEMO_USER_ID,
    workouts: [finished],
    sets: setRows,
    now: NOW,
  });
  assert.equal(
    legacySnap.muscles.find((row) => row.muscle_group === "chest")?.effective_sets_7d,
    0,
    "PD-5: missing set_type is not inferred from the summary or the live table",
  );

  const phase3 = eventsFromWorkouts(
    [finished],
    setRows.map((row) => ({
      ...row,
      created_at: `${DATE}T15:00:00.000Z`,
      set_type: "working" as const,
      source: "player" as const,
      confirmation_state: "confirmed" as const,
      confirmed_at: `${DATE}T15:00:00.000Z`,
    })),
    { userId: DEMO_USER_ID, asOf: NOW },
  );
  const week = volumeForLocalWeek(phase3, DATE, "intermediate", NOW);
  const chest = week.find((row) => row.muscle_group === "chest")!;
  const tri = week.find((row) => row.muscle_group === "triceps")!;
  assert.equal(chest.effective_sets, 3);
  assert.equal(chest.primary_sets, 3);
  assert.equal(tri.effective_sets, 3.5);
  assert.equal(tri.primary_sets, 2);
  assert.equal(tri.secondary_sets, 1.5);
});

test("player-confirmed working sets on finish produce completed volume", async () => {
  await mockBackend.reset();
  const created = await mockBackend.createWorkout(DEMO_USER_ID, {
    type: "Workout",
    date: DATE,
    exercises: [
      {
        exercise_name: "Barbell Bench Press",
        sets: 3,
        reps: 8,
        weight_used: 60,
        target_muscles: ["chest", "triceps", "shoulders"],
      },
    ],
  });
  const benchId = created.exercises[0]!.id;
  await mockBackend.insertWorkoutSets(DEMO_USER_ID, created.id, [
    {
      workout_exercise_id: benchId,
      set_index: 1,
      reps: 8,
      weight_kg: 60,
      rir: 2,
      set_type: "working",
      source: "player",
      confirmation_state: "confirmed",
      confirmed_at: `${DATE}T15:00:00.000Z`,
      confirmed_by: "player",
      value_origin: "typed",
    },
    {
      workout_exercise_id: benchId,
      set_index: 2,
      reps: 8,
      weight_kg: 60,
      rir: 1,
      set_type: "working",
      source: "player",
      confirmation_state: "confirmed",
      confirmed_at: `${DATE}T15:00:00.000Z`,
      confirmed_by: "player",
      value_origin: "typed",
    },
    {
      workout_exercise_id: benchId,
      set_index: 3,
      reps: 8,
      weight_kg: 40,
      set_type: "warmup",
      source: "player",
      confirmation_state: "confirmed",
      confirmed_at: `${DATE}T15:00:00.000Z`,
      confirmed_by: "player",
      value_origin: "typed",
    },
  ]);
  await mockBackend.updateWorkout(created.id, { status: "Completed" });
  const finished = (await mockBackend.getWorkoutForDate(DEMO_USER_ID, DATE))!;
  const setRows = await mockBackend.getWorkoutSets(created.id);
  assert.equal(setRows.some((row) => row.set_type === "warmup"), true);
  assert.equal(setRows.filter((row) => row.set_type === "working").length, 2);
  assert.equal(finished.status, "Completed");
  const snap = intelligenceFromLogs({
    userId: DEMO_USER_ID,
    workouts: [finished],
    sets: setRows.map((row) => ({ ...row, created_at: `${DATE}T15:00:00.000Z` })),
    now: NOW,
  });
  assert.equal(snap.muscles.find((row) => row.muscle_group === "chest")?.effective_sets_7d, 2);
});

test("partial session only credits exercises that have confirmed working sets", async () => {
  await mockBackend.reset();
  const created = await mockBackend.createWorkout(DEMO_USER_ID, {
    type: "Workout",
    date: DATE,
    status: "Completed",
    exercises: [
      {
        exercise_name: "Barbell Bench Press",
        sets: 3,
        reps: 8,
        weight_used: 60,
        target_muscles: ["chest"],
      },
      {
        exercise_name: "Barbell Row",
        sets: 3,
        reps: 8,
        weight_used: 70,
        target_muscles: ["back"],
      },
    ],
  });
  const benchId = created.exercises[0]!.id;
  const events = eventsFromWorkouts(
    [created],
    [
      {
        id: "only-bench",
        workout_id: created.id,
        workout_exercise_id: benchId,
        set_index: 1,
        reps: 8,
        weight_kg: 60,
        rir: 2,
        side: null,
        created_at: `${DATE}T15:00:00.001Z`,
        set_type: "working",
        source: "player",
        confirmation_state: "confirmed",
        confirmed_at: `${DATE}T15:00:00.001Z`,
      },
    ],
    { userId: DEMO_USER_ID, asOf: NOW },
  );
  const week = volumeForLocalWeek(events, DATE, "intermediate", NOW);
  assert.equal(week.find((row) => row.muscle_group === "chest")?.effective_sets, 1);
  assert.equal(week.find((row) => row.muscle_group === "back")?.effective_sets, 0);
});
