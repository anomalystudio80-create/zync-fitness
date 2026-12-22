import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

import {
  confirmedSetsForExercise,
  foldConfirmedSets,
  skippedExerciseLog,
  type SetDraft,
} from "../src/lib/ghostSets.ts";
import { persistLoggedExercises } from "../src/lib/persistWorkoutLogs.ts";
import { DEMO_USER_ID, mockBackend } from "../src/services/mockBackend.ts";
import type { ExerciseLog } from "../src/lib/exerciseLog.ts";
import type { WorkoutExercise, WorkoutSetDraft } from "../src/types/database.ts";
import { lift } from "./fixtures.ts";

const root = path.resolve(import.meta.dirname, "..");

const draft = (
  patch: Partial<SetDraft> & Pick<SetDraft, "confirmed">,
): SetDraft => ({
  reps: patch.reps ?? null,
  weightKg: patch.weightKg ?? null,
  confirmed: patch.confirmed,
  rir: patch.rir,
  side: patch.side,
});

const exercise = lift({
  id: "ex-bench",
  exercise_name: "Bench press",
  sets: 3,
  reps: 8,
  weight_used: 60,
});

function summaryFrom(log: ExerciseLog, base: WorkoutExercise = exercise): WorkoutExercise {
  return {
    ...base,
    id: log.id,
    sets: log.sets,
    reps: log.reps,
    weight_used: log.weight_used,
    time_minutes: log.time_minutes,
  };
}

test("foldConfirmedSets does not fabricate volume for a skipped exercise", () => {
  const folded = foldConfirmedSets(
    exercise,
    [
      draft({ reps: 10, weightKg: 50, confirmed: false }),
      draft({ reps: 8, weightKg: 55, confirmed: false }),
      draft({ reps: 6, weightKg: 60, confirmed: false }),
    ],
    { reps: 8, weightKg: 60 },
  );
  assert.deepEqual(folded, skippedExerciseLog(exercise));
  assert.equal(folded.sets, 0);
  assert.equal(folded.reps, null);
  assert.equal(folded.weight_used, null);
  const rows = confirmedSetsForExercise(exercise, [
    draft({ reps: 10, weightKg: 50, confirmed: false }),
    draft({ reps: 8, weightKg: 55, confirmed: false }),
  ]);
  assert.equal(rows.length, 0);
});

test("foldConfirmedSets still stores set count plus the last confirmed reps/weight", () => {
  const folded = foldConfirmedSets(
    exercise,
    [
      draft({ reps: 10, weightKg: 50, confirmed: true }),
      draft({ reps: 8, weightKg: 55, confirmed: true }),
      draft({ reps: 6, weightKg: 60, confirmed: true }),
    ],
    { reps: 8, weightKg: 60 },
  );
  assert.equal(folded.id, "ex-bench");
  assert.equal(folded.sets, 3);
  assert.equal(folded.reps, 6);
  assert.equal(folded.weight_used, 60);
});

test("confirmedSetsForExercise persists every confirmed set and drops the rest", () => {
  const stamp = "2026-12-16T15:00:00.000Z";
  const rows = confirmedSetsForExercise("ex-bench", [
    draft({ reps: 10, weightKg: 50, confirmed: true }),
    draft({ reps: 9, weightKg: 52.5, confirmed: false }),
    draft({ reps: 6, weightKg: 60, confirmed: true, rir: 2, side: "left" }),
  ], stamp);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], {
    workout_exercise_id: "ex-bench",
    set_index: 1,
    reps: 10,
    weight_kg: 50,
    rir: null,
    side: null,
    set_type: null,
    source: "player",
    confirmation_state: "confirmed",
    confirmed_at: stamp,
    confirmed_by: "player",
    value_origin: null,
    load_convention: null,
    assistance_kg: null,
  });
  assert.deepEqual(rows[1], {
    workout_exercise_id: "ex-bench",
    set_index: 3,
    reps: 6,
    weight_kg: 60,
    rir: 2,
    side: "left",
    set_type: null,
    source: "player",
    confirmation_state: "confirmed",
    confirmed_at: stamp,
    confirmed_by: "player",
    value_origin: null,
    load_convention: null,
    assistance_kg: null,
  });
});

test("persistLoggedExercises writes the summary before sets", async () => {
  const order: string[] = [];
  const log: ExerciseLog = {
    id: "ex-bench",
    sets: 2,
    reps: 6,
    weight_used: 60,
    time_minutes: null,
  };
  const setRows: WorkoutSetDraft[] = [
    { workout_exercise_id: "ex-bench", set_index: 1, reps: 8, weight_kg: 55 },
    { workout_exercise_id: "ex-bench", set_index: 2, reps: 6, weight_kg: 60 },
  ];

  await persistLoggedExercises([log], setRows, {
    writeSummary: async (row) => {
      order.push("summary");
      return summaryFrom(row);
    },
    writeSets: async () => {
      order.push("sets");
    },
  });

  assert.deepEqual(order, ["summary", "sets"]);
});

test("a failed sets insert fails the finish after the summary is saved", async () => {
  const warnings: unknown[] = [];
  const log: ExerciseLog = {
    id: "ex-bench",
    sets: 1,
    reps: 8,
    weight_used: 50,
    time_minutes: null,
  };
  let setsAttempted = false;

  await assert.rejects(
    () =>
      persistLoggedExercises(
        [log],
        [{ workout_exercise_id: "ex-bench", set_index: 1, reps: 8, weight_kg: 50 }],
        {
          writeSummary: async (row) => summaryFrom(row),
          writeSets: async () => {
            setsAttempted = true;
            throw new Error("RLS denied workout_sets");
          },
          onSetsError: (error) => warnings.push(error),
        },
      ),
    /RLS denied/,
  );

  assert.equal(setsAttempted, true);
  assert.equal(warnings.length, 1);
  assert.match(String(warnings[0]), /RLS denied/);
});

test("a failed summary write never attempts sets and still fails the finish", async () => {
  let setsAttempted = false;
  await assert.rejects(
    () =>
      persistLoggedExercises(
        [{ id: "ex-bench", sets: 1, reps: 8, weight_used: 50, time_minutes: null }],
        [{ workout_exercise_id: "ex-bench", set_index: 1, reps: 8, weight_kg: 50 }],
        {
          writeSummary: async () => {
            throw new Error("Failed to update exercise");
          },
          writeSets: async () => {
            setsAttempted = true;
          },
        },
      ),
    /Failed to update exercise/,
  );
  assert.equal(setsAttempted, false);
});

test("mock backend saves confirmed sets and leaves the exercise summary unchanged", async () => {
  await mockBackend.reset();
  const workout = await mockBackend.createWorkout(DEMO_USER_ID, {
    type: "Workout",
    date: "2099-01-01",
    exercises: [
      {
        exercise_name: "Bench press",
        sets: 3,
        reps: 8,
        weight_used: 60,
        target_muscles: ["chest"],
      },
    ],
  });
  const exerciseId = workout.exercises[0]!.id;

  const summary = await mockBackend.updateExercise(exerciseId, {
    sets: 2,
    reps: 6,
    weight_used: 62.5,
  });
  await mockBackend.insertWorkoutSets(DEMO_USER_ID, workout.id, [
    { workout_exercise_id: exerciseId, set_index: 1, reps: 8, weight_kg: 60 },
    { workout_exercise_id: exerciseId, set_index: 2, reps: 6, weight_kg: 62.5 },
  ]);

  const stored = (await mockBackend.getWorkoutForDate(DEMO_USER_ID, "2099-01-01"))!;
  assert.equal(stored.exercises.length, 1);
  assert.equal(stored.exercises[0]?.sets, 2);
  assert.equal(stored.exercises[0]?.reps, 6);
  assert.equal(stored.exercises[0]?.weight_used, 62.5);
  assert.equal(stored.exercises[0]?.exercise_name, "Bench press");
  assert.deepEqual(stored.exercises[0]?.target_muscles, ["chest"]);
  assert.equal(summary.reps, 6);

  const sets = await mockBackend.getWorkoutSets(workout.id);
  assert.equal(sets.length, 2);
  assert.equal(sets[0]?.reps, 8);
  assert.equal(sets[0]?.weight_kg, 60);
  assert.equal(sets[0]?.rir, null);
  assert.equal(sets[0]?.side, null);
  assert.equal(sets[1]?.reps, 6);
  assert.equal(sets[1]?.weight_kg, 62.5);
});

test("updateExercise (finish path) does not delete workout_sets", async () => {
  await mockBackend.reset();
  const workout = await mockBackend.createWorkout(DEMO_USER_ID, {
    type: "Workout",
    date: "2099-01-02",
    exercises: [
      {
        exercise_name: "Squat",
        sets: 3,
        reps: 5,
        weight_used: 100,
        target_muscles: ["quads"],
      },
    ],
  });
  const exerciseId = workout.exercises[0]!.id;
  await mockBackend.insertWorkoutSets(DEMO_USER_ID, workout.id, [
    { workout_exercise_id: exerciseId, set_index: 1, reps: 5, weight_kg: 100 },
  ]);

  await mockBackend.updateExercise(exerciseId, { sets: 1, reps: 5, weight_used: 102.5 });

  const sets = await mockBackend.getWorkoutSets(workout.id);
  assert.equal(sets.length, 1);
  assert.equal(sets[0]?.reps, 5);
  assert.equal(sets[0]?.weight_kg, 100);
});

test("createWorkout does not hard-delete a Completed workout or its workout_sets", async () => {
  await mockBackend.reset();
  const first = await mockBackend.createWorkout(DEMO_USER_ID, {
    type: "Workout",
    date: "2099-01-03",
    exercises: [
      {
        exercise_name: "Deadlift",
        sets: 3,
        reps: 5,
        weight_used: 140,
        target_muscles: ["hamstrings"],
      },
    ],
  });
  await mockBackend.insertWorkoutSets(DEMO_USER_ID, first.id, [
    {
      workout_exercise_id: first.exercises[0]!.id,
      set_index: 1,
      reps: 5,
      weight_kg: 140,
    },
  ]);
  await mockBackend.updateWorkout(first.id, { status: "Completed" });
  assert.equal((await mockBackend.getWorkoutSets(first.id)).length, 1);

  const second = await mockBackend.createWorkout(DEMO_USER_ID, {
    type: "Workout",
    date: "2099-01-03",
    status: "Pending",
    exercises: [
      {
        exercise_name: "Romanian deadlift",
        sets: 3,
        reps: 8,
        weight_used: 90,
        target_muscles: ["hamstrings"],
      },
    ],
  });

  assert.notEqual(second.id, first.id);
  assert.equal(second.status, "Pending");
  assert.equal(second.exercises[0]?.exercise_name, "Romanian deadlift");
  assert.equal((await mockBackend.getWorkoutSets(first.id)).length, 1);
  const kept = await mockBackend.getWorkoutForDate(DEMO_USER_ID, "2099-01-03");
  assert.equal(kept?.id, second.id);
});

test("createWorkout replacing a Pending day still clears that day's pending sets", async () => {
  await mockBackend.reset();
  const first = await mockBackend.createWorkout(DEMO_USER_ID, {
    type: "Workout",
    date: "2099-01-04",
    status: "Pending",
    exercises: [
      {
        exercise_name: "Deadlift",
        sets: 3,
        reps: 5,
        weight_used: 140,
        target_muscles: ["hamstrings"],
      },
    ],
  });
  await mockBackend.insertWorkoutSets(DEMO_USER_ID, first.id, [
    {
      workout_exercise_id: first.exercises[0]!.id,
      set_index: 1,
      reps: 5,
      weight_kg: 140,
    },
  ]);

  const second = await mockBackend.createWorkout(DEMO_USER_ID, {
    type: "Workout",
    date: "2099-01-04",
    status: "Pending",
    exercises: [
      {
        exercise_name: "Romanian deadlift",
        sets: 3,
        reps: 8,
        weight_used: 90,
        target_muscles: ["hamstrings"],
      },
    ],
  });

  assert.notEqual(second.id, first.id);
  assert.equal((await mockBackend.getWorkoutSets(first.id)).length, 0);
  assert.equal(second.exercises[0]?.exercise_name, "Romanian deadlift");
});

test("workout_sets migration defines the table, FKs, RLS, and indexes", () => {
  const sql = readFileSync(
    path.join(root, "supabase/migrations/20261210224100_workout_sets.sql"),
    "utf8",
  );
  assert.match(sql, /NOT APPLIED LIVE/);
  assert.match(sql, /create table if not exists public\.workout_sets/);
  assert.match(sql, /user_id uuid not null references public\.users \(id\) on delete cascade/);
  assert.match(sql, /workout_id uuid not null references public\.workouts \(id\) on delete cascade/);
  assert.match(
    sql,
    /workout_exercise_id uuid not null references public\.workout_exercises \(id\) on delete cascade/,
  );
  assert.match(sql, /set_index integer not null check \(set_index between 1 and 30\)/);
  assert.match(sql, /weight_kg double precision/);
  assert.match(sql, /rir integer check \(rir is null or rir between 0 and 10\)/);
  assert.match(sql, /side text check \(side is null or side in \('left', 'right'\)\)/);
  assert.match(sql, /constraint workout_sets_exercise_set_index_key unique \(workout_exercise_id, set_index\)/);
  assert.match(sql, /create index if not exists workout_sets_user_id_idx/);
  assert.match(sql, /create index if not exists workout_sets_workout_id_idx/);
  assert.match(sql, /enable row level security/);
  assert.match(sql, /to authenticated/);
  assert.match(sql, /\(select auth\.uid\(\)\) = user_id/);
  assert.doesNotMatch(sql, /target_muscles/);
});

test("finish path updates exercises in place; only createWorkout deletes them", () => {
  const live = readFileSync(path.join(root, "src/services/supabaseBackend.ts"), "utf8");
  const mock = readFileSync(path.join(root, "src/services/mockBackend.ts"), "utf8");
  const session = readFileSync(path.join(root, "src/services/sessionLog.ts"), "utf8");
  const persist = readFileSync(path.join(root, "src/lib/persistWorkoutLogs.ts"), "utf8");

  assert.match(live, /\.from\("workout_exercises"\)\s*\.update\(/);
  assert.match(live, /\.from\("workout_sets"\)\s*\.insert\(/);
  assert.doesNotMatch(live, /\.from\("workout_sets"\)\s*\.delete\(/);
  assert.match(live, /\.from\("workouts"\)\s*\.delete\(/);
  assert.match(live, /\.in\("status", \["Pending", "Skipped"\]\)/);
  assert.match(live, /confirm_workout_sets|CONFIRM_RPC_NAME/);
  assert.match(live, /persisted alongside/);

  assert.match(mock, /db\.workout_sets = db\.workout_sets\.filter/);
  assert.match(session, /persistLoggedExercises/);
  assert.match(persist, /writeSummary/);
  assert.match(persist, /writeSets/);
  assert.match(persist, /onSetsError/);
});
