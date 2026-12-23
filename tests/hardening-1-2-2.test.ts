import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

import { confirmedSetsForExercise, type SetDraft } from "../src/lib/ghostSets.ts";
import {
  APPEND_RPC_EVENT_TYPES,
  POST_LOCK_APPEND_EVENT_TYPES,
  WorkoutWriteError,
  assertAppendMuscleIntelligenceEvent,
  assertWorkoutLockFieldsImmutable,
  isPostLockAppendEventType,
  isWorkoutLocked,
  resolveAppendWorkoutId,
  workoutSetConflictKey,
} from "../src/lib/muscleIntelligence/index.ts";
import { toPlayerSetDraft } from "../src/lib/setCapture.ts";
import { DEMO_USER_ID, mockBackend } from "../src/services/mockBackend.ts";

const root = path.resolve(import.meta.dirname, "..");
const USER = "user-harden";
const OTHER = "user-other";
const ON = "2099-06-01";
const LOCKED_AT = "2026-12-21T18:00:00.000Z";
const HARDENING_SQL =
  "supabase/migrations/20261221003000_harden_workout_lock_and_unilateral_sets.sql";

function hardeningSql(): string {
  return readFileSync(path.join(root, HARDENING_SQL), "utf8");
}

test("hardening migration is local-only and sequenced after 20261221002000", () => {
  const sql = hardeningSql();
  assert.match(sql, /NOT APPLIED LIVE/);
  assert.doesNotMatch(sql, /ALREADY APPLIED LIVE/);
  assert.ok(
    HARDENING_SQL.includes("20261221003000"),
    "timestamp must sort after 20261221002000",
  );
});

test("1. Completed/locked workouts cannot change status, locked_at, or be deleted", () => {
  const sql = hardeningSql();
  assert.match(
    sql,
    /set locked_at = coalesce\(locked_at, created_at, now\(\)\)/,
  );
  assert.match(sql, /where status = 'Completed'\s+and locked_at is null/);
  assert.match(sql, /create or replace function public\.touch_workout_lock\(\)/);
  assert.match(sql, /if tg_op = 'DELETE' then/);
  assert.match(
    sql,
    /AS-64: completed workouts cannot be modified or deleted/,
  );
  assert.match(
    sql,
    /if new\.status is distinct from 'Completed' then/,
  );
  assert.match(
    sql,
    /if new\.locked_at is distinct from old\.locked_at then/,
  );
  assert.match(
    sql,
    /before insert or update or delete on public\.workouts/,
  );
  assert.match(
    sql,
    /revoke execute on function public\.touch_workout_lock\(\) from public, anon, authenticated/,
  );

  const locked = {
    id: "w-done",
    user_id: USER,
    status: "Completed" as const,
    locked_at: LOCKED_AT,
  };
  assert.equal(isWorkoutLocked(locked), true);
  assert.throws(
    () => assertWorkoutLockFieldsImmutable(locked, { status: "Pending" }),
    (error: unknown) =>
      error instanceof WorkoutWriteError &&
      error.code === "AS-64" &&
      error.message.includes("cannot be modified or deleted"),
  );
  assert.throws(
    () => assertWorkoutLockFieldsImmutable(locked, { locked_at: null }),
    (error: unknown) =>
      error instanceof WorkoutWriteError && error.code === "AS-64",
  );
  assert.throws(
    () =>
      assertWorkoutLockFieldsImmutable(locked, {
        locked_at: "2026-12-22T00:00:00.000Z",
      }),
    (error: unknown) =>
      error instanceof WorkoutWriteError && error.code === "AS-64",
  );
  assert.doesNotThrow(() =>
    assertWorkoutLockFieldsImmutable(locked, { status: "Completed" }),
  );
});

test("1. mockBackend refuses unlocking a Completed workout", async () => {
  await mockBackend.reset();
  const created = await mockBackend.createWorkout(DEMO_USER_ID, {
    type: "Workout",
    date: ON,
    exercises: [
      {
        exercise_name: "Squat",
        sets: 1,
        reps: 5,
        weight_used: 100,
        target_muscles: ["quads"],
      },
    ],
  });
  await mockBackend.updateWorkout(created.id, { status: "Completed" });
  const locked = await mockBackend.getWorkoutForDate(DEMO_USER_ID, ON);
  assert.equal(locked?.status, "Completed");
  assert.ok(locked?.locked_at);
  await assert.rejects(
    () => mockBackend.updateWorkout(created.id, { status: "Pending" }),
    (error: unknown) =>
      error instanceof WorkoutWriteError && error.code === "AS-64",
  );
  const still = await mockBackend.getWorkoutForDate(DEMO_USER_ID, ON);
  assert.equal(still?.status, "Completed");
  assert.equal(still?.locked_at, locked?.locked_at);
});

test("2. append_muscle_intelligence_event enforces ownership and post-lock allow-list", () => {
  const sql = hardeningSql();
  assert.match(
    sql,
    /create or replace function public\.append_muscle_intelligence_event\(p_event jsonb\)/,
  );
  assert.match(sql, /security definer\s+set search_path = public/);
  assert.match(sql, /v_uid uuid := auth\.uid\(\)/);
  assert.match(sql, /nullif\(v_payload ->> 'set_id'/);
  assert.match(sql, /from public\.workout_sets ws/);
  assert.match(
    sql,
    /NOT_OWNER: set does not belong to the signed-in user/,
  );
  assert.match(sql, /POST-LOCK allow-list/);
  for (const eventType of POST_LOCK_APPEND_EVENT_TYPES) {
    assert.match(sql, new RegExp(`'${eventType}'`));
  }
  assert.match(
    sql,
    /if v_type not in \(\s*'identity_override',\s*'pending_resolution',\s*'resolution_applied',\s*'resolution_not_applied',\s*'pending_cleared_by_override'\s*\)/,
  );

  assert.deepEqual([...POST_LOCK_APPEND_EVENT_TYPES], [
    "identity_override",
    "pending_resolution",
    "resolution_applied",
    "resolution_not_applied",
    "pending_cleared_by_override",
  ]);
  for (const allowed of POST_LOCK_APPEND_EVENT_TYPES) {
    assert.equal(isPostLockAppendEventType(allowed), true);
    assert.ok((APPEND_RPC_EVENT_TYPES as readonly string[]).includes(allowed));
  }
  assert.equal(isPostLockAppendEventType("set_voided"), false);
  assert.equal(isPostLockAppendEventType("set_logged"), false);
  assert.equal(isPostLockAppendEventType("workout_completed"), false);
  assert.equal(isPostLockAppendEventType("workout_voided"), false);

  const owned = {
    id: "w1",
    user_id: USER,
    status: "Pending" as const,
    locked_at: null,
  };
  const locked = {
    id: "w1",
    user_id: USER,
    status: "Completed" as const,
    locked_at: LOCKED_AT,
  };
  const sets = [
    { id: "s-left", user_id: USER, workout_id: "w1" },
    { id: "s-other", user_id: OTHER, workout_id: "w-other" },
  ];

  assert.throws(
    () =>
      assertAppendMuscleIntelligenceEvent({
        uid: null,
        eventType: "identity_override",
      }),
    (error: unknown) =>
      error instanceof WorkoutWriteError && error.code === "NOT_AUTHENTICATED",
  );
  assert.throws(
    () =>
      assertAppendMuscleIntelligenceEvent({
        uid: USER,
        eventType: "set_logged",
        payload: { workout_id: "w1" },
        workouts: [owned],
      }),
    (error: unknown) =>
      error instanceof WorkoutWriteError && error.code === "INVALID_CONFIRMATION",
  );
  assert.throws(
    () =>
      assertAppendMuscleIntelligenceEvent({
        uid: USER,
        eventType: "set_voided",
        payload: { workout_id: "w-foreign" },
        workouts: [owned],
      }),
    (error: unknown) =>
      error instanceof WorkoutWriteError && error.code === "NOT_OWNER",
  );
  assert.throws(
    () =>
      assertAppendMuscleIntelligenceEvent({
        uid: USER,
        eventType: "identity_override",
        payload: { set_id: "s-other" },
        sets,
        workouts: [owned],
      }),
    (error: unknown) =>
      error instanceof WorkoutWriteError && error.code === "NOT_OWNER",
  );

  const fromSet = resolveAppendWorkoutId({
    payload: { set_id: "s-left" },
    sets,
  });
  assert.equal(fromSet.workoutId, "w1");
  assert.equal(fromSet.setId, "s-left");

  assert.doesNotThrow(() =>
    assertAppendMuscleIntelligenceEvent({
      uid: USER,
      eventType: "identity_override",
      payload: { set_id: "s-left" },
      sets,
      workouts: [owned],
    }),
  );

  assert.throws(
    () =>
      assertAppendMuscleIntelligenceEvent({
        uid: USER,
        eventType: "set_voided",
        payload: { workout_id: "w1" },
        workouts: [locked],
      }),
    (error: unknown) =>
      error instanceof WorkoutWriteError &&
      error.code === "AS-64" &&
      error.message.includes("cannot be modified or deleted"),
  );
  assert.throws(
    () =>
      assertAppendMuscleIntelligenceEvent({
        uid: USER,
        eventType: "workout_completed",
        payload: { workout_id: "w1" },
        workouts: [locked],
      }),
    (error: unknown) =>
      error instanceof WorkoutWriteError && error.code === "AS-64",
  );
  assert.throws(
    () =>
      assertAppendMuscleIntelligenceEvent({
        uid: USER,
        eventType: "workout_voided",
        payload: { workout_id: "w1" },
        workouts: [locked],
      }),
    (error: unknown) =>
      error instanceof WorkoutWriteError && error.code === "AS-64",
  );

  for (const eventType of POST_LOCK_APPEND_EVENT_TYPES) {
    assert.doesNotThrow(() =>
      assertAppendMuscleIntelligenceEvent({
        uid: USER,
        eventType,
        payload: { workout_id: "w1", exercise_instance_id: "ex1" },
        workouts: [locked],
      }),
    );
  }
});

test("3. left + right sets at the same set_index never collide; retries dedupe", async () => {
  const sql = hardeningSql();
  assert.match(
    sql,
    /drop constraint if exists workout_sets_exercise_set_index_key/,
  );
  assert.match(
    sql,
    /create unique index if not exists workout_sets_exercise_set_index_side_key/,
  );
  assert.match(
    sql,
    /on public\.workout_sets \(\s*workout_exercise_id,\s*set_index,\s*\(coalesce\(side, ''\)\)\s*\)/,
  );
  assert.match(
    sql,
    /on conflict \(workout_exercise_id, set_index, \(coalesce\(side, ''\)\)\) do nothing/,
  );
  assert.doesNotMatch(
    sql,
    /on conflict \(workout_exercise_id, set_index\) do nothing/,
  );

  assert.notEqual(
    workoutSetConflictKey({
      workout_exercise_id: "ex-curl",
      set_index: 1,
      side: "left",
    }),
    workoutSetConflictKey({
      workout_exercise_id: "ex-curl",
      set_index: 1,
      side: "right",
    }),
  );
  assert.equal(
    workoutSetConflictKey({
      workout_exercise_id: "ex-curl",
      set_index: 1,
      side: "left",
    }),
    workoutSetConflictKey({
      workout_exercise_id: "ex-curl",
      set_index: 1,
      side: "left",
    }),
  );

  await mockBackend.reset();
  const created = await mockBackend.createWorkout(DEMO_USER_ID, {
    type: "Workout",
    date: "2099-06-02",
    exercises: [
      {
        exercise_name: "Dumbbell curl",
        sets: 1,
        reps: 10,
        weight_used: 12,
        target_muscles: ["biceps"],
      },
    ],
  });
  const exerciseId = created.exercises[0]!.id;
  const confirm = {
    set_type: "working" as const,
    source: "player" as const,
    confirmation_state: "confirmed" as const,
    confirmed_by: "player",
    value_origin: "typed" as const,
    confirmed_at: LOCKED_AT,
  };
  await mockBackend.insertWorkoutSets(DEMO_USER_ID, created.id, [
    {
      workout_exercise_id: exerciseId,
      set_index: 1,
      reps: 10,
      weight_kg: 12,
      side: "left",
      ...confirm,
    },
    {
      workout_exercise_id: exerciseId,
      set_index: 1,
      reps: 10,
      weight_kg: 12,
      side: "right",
      ...confirm,
    },
  ]);
  const first = await mockBackend.getWorkoutSets(created.id);
  assert.equal(first.length, 2);
  assert.equal(
    first.filter((row) => row.set_index === 1 && row.side === "left").length,
    1,
  );
  assert.equal(
    first.filter((row) => row.set_index === 1 && row.side === "right").length,
    1,
  );

  await mockBackend.insertWorkoutSets(DEMO_USER_ID, created.id, [
    {
      workout_exercise_id: exerciseId,
      set_index: 1,
      reps: 10,
      weight_kg: 12,
      side: "left",
      ...confirm,
    },
  ]);
  const retried = await mockBackend.getWorkoutSets(created.id);
  assert.equal(retried.length, 2);
  const events = await mockBackend.getMuscleIntelligenceEvents(DEMO_USER_ID);
  const logged = events.filter((event) => event.event_type === "set_logged");
  assert.equal(logged.length, 2);
});

test("3. ghostSets and setCapture keep left/right at the same set_index", () => {
  const stamp = "2026-12-21T18:00:00.000Z";
  const drafts: SetDraft[] = [
    {
      reps: 10,
      weightKg: 12,
      confirmed: true,
      side: "left",
      set_index: 1,
      set_type: "working",
      value_origin: "typed",
      confirmed_by: "player",
    },
    {
      reps: 10,
      weightKg: 12,
      confirmed: true,
      side: "right",
      set_index: 1,
      set_type: "working",
      value_origin: "typed",
      confirmed_by: "player",
    },
  ];
  const rows = confirmedSetsForExercise(
    { id: "ex-curl", exercise_name: "Dumbbell curl" },
    drafts,
    stamp,
  );
  assert.equal(rows.length, 2);
  assert.equal(rows[0]?.set_index, 1);
  assert.equal(rows[1]?.set_index, 1);
  assert.equal(rows[0]?.side, "left");
  assert.equal(rows[1]?.side, "right");
  assert.notEqual(
    workoutSetConflictKey(rows[0]!),
    workoutSetConflictKey(rows[1]!),
  );

  const left = toPlayerSetDraft(
    { id: "ex-curl", exercise_name: "Dumbbell curl" },
    1,
    { reps: 10, weightKg: 12, side: "left", set_type: "working", value_origin: "typed" },
    stamp,
  );
  const right = toPlayerSetDraft(
    { id: "ex-curl", exercise_name: "Dumbbell curl" },
    1,
    { reps: 10, weightKg: 12, side: "right", set_type: "working", value_origin: "typed" },
    stamp,
  );
  assert.equal(left.set_index, 1);
  assert.equal(right.set_index, 1);
  assert.equal(left.side, "left");
  assert.equal(right.side, "right");
  assert.notEqual(workoutSetConflictKey(left), workoutSetConflictKey(right));
});

test("4. privilege hygiene revokes workout_sets writes and trigger execute", () => {
  const sql = hardeningSql();
  assert.match(
    sql,
    /revoke update, delete, truncate on public\.workout_sets from anon, authenticated/,
  );
  assert.match(
    sql,
    /revoke execute on function public\.touch_workout_lock\(\) from public, anon, authenticated/,
  );
});

test("5. app.json is 1.2.2 with iOS buildNumber 18", () => {
  const app = JSON.parse(readFileSync(path.join(root, "app.json"), "utf8")).expo as {
    version: string;
    ios: { buildNumber: string };
  };
  assert.equal(app.version, "1.2.2");
  assert.equal(app.ios.buildNumber, "18");
});
