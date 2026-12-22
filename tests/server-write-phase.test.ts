import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

import {
  eventsFromFuel,
  intelligenceFromFuelLogs,
} from "../src/lib/macroIntelligence/index.ts";
import { hasPhotoOriginTag, PHOTO_ORIGIN_TAG, stripPhotoOrigin } from "../src/lib/fuel/photoOrigin.ts";
import {
  entrySourceForFood,
  persistableFuelName,
  persistableFuelSource,
} from "../src/lib/fuel/totals.ts";
import {
  APPEND_EVENT_RPC_NAME,
  CLASSIFICATION_REGISTRY_V1,
  CLASSIFICATION_VERSION,
  CONFIRM_RPC_NAME,
  VOID_RPC_NAME,
  WorkoutWriteError,
  appendEvent,
  assertWorkoutUnlocked,
  confirmSetsRpcPayload,
  emptyLedger,
  eventsFromPersistedOrWorkouts,
  identityOverrideEvent,
  intelligenceFromLogs,
  isCompletedVolumeSet,
  isMissingRpcError,
  isPendingResolutionOpen,
  isWorkoutLocked,
  liveSets,
  lookupClassification,
  nextSeq,
  nextTarget,
  pendingResolutionState,
  persistConfirmedSet,
  persistPendingClearedByOverride,
  persistPendingResolution,
  persistResolutionApplied,
  persistResolutionNotApplied,
  persistSetVoid,
  resolveIdentity,
  RULE_SET_VERSION,
  setLoggedEvent,
  validateConfirmSet,
  workoutCompletedEvent,
} from "../src/lib/muscleIntelligence/index.ts";
import { DEMO_USER_ID, mockBackend } from "../src/services/mockBackend.ts";
import type { FuelEntry } from "../src/types/database.ts";
import { lift, workout } from "./fixtures.ts";

const root = path.resolve(import.meta.dirname, "..");
const USER = "user-sw";
const TZ = "America/Bogota";
const ON = "2026-12-21";
const SERVER_NOW = "2026-12-21T18:00:00.000Z";
const CLIENT_TAP = "2026-12-21T17:59:00.000Z";

function confirmInput(patch: {
  workout_id?: string;
  workout_exercise_id?: string;
  exercise_name?: string;
  set_index?: number;
  reps?: number;
  weight_kg?: number;
  set_type?: "working" | "warmup";
  confirmation_state?: "confirmed" | "unconfirmed" | null;
  confirmed_by?: string | null;
  value_origin?: "typed" | "edited" | "accepted_prefill" | null;
  idempotency_key?: string;
}) {
  return {
    workout_id: patch.workout_id ?? "w1",
    workout_exercise_id: patch.workout_exercise_id ?? "ex1",
    exercise_name: patch.exercise_name ?? "Barbell Bench Press",
    set_index: patch.set_index ?? 1,
    reps: patch.reps ?? 8,
    weight_kg: patch.weight_kg ?? 60,
    set_type: patch.set_type ?? "working",
    confirmation_state: patch.confirmation_state === undefined ? "confirmed" as const : patch.confirmation_state,
    confirmed_by: patch.confirmed_by === undefined ? "player" : patch.confirmed_by,
    value_origin: patch.value_origin === undefined ? "typed" as const : patch.value_origin,
    confirmed_at: CLIENT_TAP,
    local_date: ON,
    timezone: TZ,
    idempotency_key: patch.idempotency_key,
  };
}

test("1. SQL write RPC is local-only, auth-checked, and stamps server recorded_at", () => {
  const sql = readFileSync(
    path.join(root, "supabase/migrations/20261221001000_server_write_rpc_and_workout_lock.sql"),
    "utf8",
  );
  assert.match(sql, /NOT APPLIED LIVE/);
  assert.match(sql, /create or replace function public\.confirm_workout_sets\(p_payload jsonb\)/);
  assert.match(sql, /create or replace function public\.void_workout_set\(/);
  assert.match(sql, /create or replace function public\.append_muscle_intelligence_event\(p_event jsonb\)/);
  assert.match(sql, /security definer\s+set search_path = public/);
  assert.match(sql, /v_uid uuid := auth\.uid\(\)/);
  assert.match(sql, /v_now timestamptz := timezone\('utc', now\(\)\)/);
  assert.match(sql, /recorded_at,\s+seq/s);
  assert.match(sql, /on conflict \(user_id, idempotency_key\) do nothing/);
  assert.match(sql, /AS-64: completed workouts cannot be edited/);
  assert.match(sql, /pending_resolution/);
  assert.match(sql, /resolution_not_applied/);
  assert.match(sql, /pending_cleared_by_override/);
  assert.match(sql, /users insert own unconfirmed workout sets/);
  assert.match(sql, /confirmation_state is null\s+or confirmation_state = 'unconfirmed'/);
  assert.match(sql, /grant execute on function public\.confirm_workout_sets\(jsonb\) to authenticated/);
  assert.match(sql, /locked_at/);
  assert.doesNotMatch(sql, /ALREADY APPLIED LIVE/);
  assert.equal(CONFIRM_RPC_NAME, "confirm_workout_sets");
  assert.equal(VOID_RPC_NAME, "void_workout_set");
  assert.equal(APPEND_EVENT_RPC_NAME, "append_muscle_intelligence_event");
});

test("1. confirm payload is idempotent and recorded_at is the server clock", () => {
  const payload = confirmSetsRpcPayload([confirmInput({})], TZ);
  assert.equal(payload.sets[0]?.confirmation_state, "confirmed");
  assert.equal(payload.sets[0]?.confirmed_by, "player");
  assert.equal(payload.sets[0]?.value_origin, "typed");
  assert.equal(payload.sets[0]?.set_type, "working");
  assert.equal(payload.sets[0]?.confirmed_at, CLIENT_TAP);

  let ledger = emptyLedger();
  const first = persistConfirmedSet({
    ledger,
    userId: USER,
    item: payload.sets[0]!,
    recordedAt: SERVER_NOW,
  });
  assert.equal(first.kind, "appended");
  assert.equal(first.recorded_at, SERVER_NOW);
  assert.notEqual(first.event.recorded_at, CLIENT_TAP);
  assert.equal(first.event.seq, 1);
  if (first.event.event_type !== "set_logged") throw new Error("expected set_logged");
  assert.equal(first.event.payload.completion_evidence?.captured_at, CLIENT_TAP);

  ledger = first.ledger;
  const retry = persistConfirmedSet({
    ledger,
    userId: USER,
    item: payload.sets[0]!,
    recordedAt: "2026-12-21T19:00:00.000Z",
  });
  assert.equal(retry.kind, "duplicate");
  assert.equal(retry.event.event_id, first.event.event_id);
  assert.equal(retry.event.seq, 1);
  assert.equal(retry.event.recorded_at, SERVER_NOW);
  assert.equal(retry.ledger.events.length, 1);

  assert.throws(
    () => validateConfirmSet(confirmInput({ confirmation_state: "unconfirmed" })),
    (error: unknown) => error instanceof WorkoutWriteError && error.code === "INVALID_CONFIRMATION",
  );
  assert.throws(
    () => validateConfirmSet(confirmInput({ confirmed_by: "coach" })),
    (error: unknown) => error instanceof WorkoutWriteError && error.code === "INVALID_CONFIRMATION",
  );
  assert.throws(
    () => validateConfirmSet(confirmInput({ value_origin: null })),
    (error: unknown) => error instanceof WorkoutWriteError && error.code === "INVALID_CONFIRMATION",
  );
});

test("1. persisted ledger events win; legacy workouts still project from workout_sets", () => {
  const persistedWorkout = workout({
    id: "w-persisted",
    user_id: USER,
    status: "Completed",
    date: ON,
    exercises: [lift({ id: "ex-p", exercise_name: "Barbell Bench Press", workout_id: "w-persisted" })],
  });
  const legacyWorkout = workout({
    id: "w-legacy",
    user_id: USER,
    status: "Completed",
    date: ON,
    exercises: [lift({ id: "ex-l", exercise_name: "Barbell Bench Press", workout_id: "w-legacy" })],
  });
  const persisted = persistConfirmedSet({
    ledger: emptyLedger(),
    userId: USER,
    item: confirmSetsRpcPayload([
      confirmInput({
        workout_id: "w-persisted",
        workout_exercise_id: "ex-p",
        set_index: 1,
        reps: 10,
        weight_kg: 80,
      }),
    ]).sets[0]!,
    recordedAt: SERVER_NOW,
  }).event;

  const merged = eventsFromPersistedOrWorkouts(
    [persistedWorkout, legacyWorkout],
    [
      {
        id: "legacy-row",
        workout_id: "w-legacy",
        workout_exercise_id: "ex-l",
        set_index: 1,
        reps: 8,
        weight_kg: 60,
        rir: 2,
        side: null,
        created_at: SERVER_NOW,
        set_type: "working",
        source: "player",
        confirmation_state: "confirmed",
        confirmed_at: CLIENT_TAP,
        confirmed_by: "player",
        value_origin: "typed",
      },
      {
        id: "stale-persisted-row",
        workout_id: "w-persisted",
        workout_exercise_id: "ex-p",
        set_index: 1,
        reps: 1,
        weight_kg: 1,
        rir: null,
        side: null,
        created_at: SERVER_NOW,
        set_type: "working",
        source: "player",
        confirmation_state: "confirmed",
        confirmed_at: CLIENT_TAP,
        confirmed_by: "player",
        value_origin: "typed",
      },
    ],
    [persisted],
    { userId: USER, timezone: TZ },
  );
  const byWorkout = merged.filter((event) => event.event_type === "set_logged");
  const persistedSet = byWorkout.find((event) => event.payload.workout_id === "w-persisted");
  const legacySet = byWorkout.find((event) => event.payload.workout_id === "w-legacy");
  assert.equal(persistedSet?.payload.reps, 10);
  assert.equal(persistedSet?.payload.weight_kg, 80);
  assert.equal(legacySet?.payload.reps, 8);
  assert.equal(legacySet?.payload.weight_kg, 60);

  const snap = intelligenceFromLogs({
    userId: USER,
    workouts: [persistedWorkout, legacyWorkout],
    sets: [],
    persistedEvents: [persisted],
    now: new Date(SERVER_NOW),
    timezone: TZ,
  });
  assert.ok(snap.exercises.length >= 0);
});

test("1. mock confirm writes workout_sets and muscle_intelligence_events together", async () => {
  await mockBackend.reset();
  const created = await mockBackend.createWorkout(DEMO_USER_ID, {
    type: "Workout",
    date: ON,
    exercises: [
      {
        exercise_name: "Barbell Bench Press",
        sets: 1,
        reps: 8,
        weight_used: 60,
        target_muscles: ["chest"],
      },
    ],
  });
  await mockBackend.insertWorkoutSets(DEMO_USER_ID, created.id, [
    {
      workout_exercise_id: created.exercises[0]!.id,
      set_index: 1,
      reps: 8,
      weight_kg: 60,
      set_type: "working",
      source: "player",
      confirmation_state: "confirmed",
      confirmed_at: CLIENT_TAP,
      confirmed_by: "player",
      value_origin: "typed",
    },
  ]);
  const sets = await mockBackend.getWorkoutSets(created.id);
  const events = await mockBackend.getMuscleIntelligenceEvents(DEMO_USER_ID);
  assert.equal(sets.length, 1);
  assert.equal(sets[0]?.confirmation_state, "confirmed");
  assert.equal(events.length, 1);
  assert.equal(events[0]?.event_type, "set_logged");
  if (events[0]?.event_type !== "set_logged") throw new Error("expected set_logged");
  assert.equal(events[0].payload.workout_id, created.id);
  assert.equal(liveSets(events).length, 1);
});

test("1. voiding a set appends set_voided and never mutates the confirmed row", () => {
  const item = confirmSetsRpcPayload([confirmInput({})]).sets[0]!;
  const logged = persistConfirmedSet({
    ledger: emptyLedger(),
    userId: USER,
    item,
    recordedAt: SERVER_NOW,
  });
  const voided = persistSetVoid({
    ledger: logged.ledger,
    userId: USER,
    payload: {
      workout_id: "w1",
      workout_exercise_id: "ex1",
      voided_event_id: logged.event.event_id,
      reason: "player_void",
    },
    localDate: ON,
    timezone: TZ,
    recordedAt: "2026-12-21T18:01:00.000Z",
    idempotency_key: `void:${logged.event.event_id}`,
  });
  assert.equal(voided.kind, "appended");
  assert.equal(voided.event.event_type, "set_voided");
  const live = liveSets(voided.ledger.events);
  assert.equal(live[0]?.voided, true);
  assert.equal(isCompletedVolumeSet(live[0]!), false);
  const retry = persistSetVoid({
    ledger: voided.ledger,
    userId: USER,
    payload: {
      workout_id: "w1",
      workout_exercise_id: "ex1",
      voided_event_id: logged.event.event_id,
      reason: "player_void",
    },
    localDate: ON,
    timezone: TZ,
    recordedAt: "2026-12-21T18:02:00.000Z",
    idempotency_key: `void:${logged.event.event_id}`,
  });
  assert.equal(retry.kind, "duplicate");
  assert.equal(retry.ledger.events.length, 2);
});

test("2. RF-2 lock and AS-64 refuse post-save edits", async () => {
  assert.equal(
    isWorkoutLocked({ id: "w", user_id: USER, status: "Pending", locked_at: null }),
    false,
  );
  assert.equal(
    isWorkoutLocked({ id: "w", user_id: USER, status: "Completed", locked_at: null }),
    true,
  );
  assert.throws(
    () =>
      assertWorkoutUnlocked({
        id: "w",
        user_id: USER,
        status: "Completed",
        locked_at: SERVER_NOW,
      }),
    (error: unknown) =>
      error instanceof WorkoutWriteError &&
      error.code === "AS-64" &&
      error.message.includes("AS-64"),
  );

  await mockBackend.reset();
  const created = await mockBackend.createWorkout(DEMO_USER_ID, {
    type: "Workout",
    date: "2099-03-01",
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
  await mockBackend.insertWorkoutSets(DEMO_USER_ID, created.id, [
    {
      workout_exercise_id: created.exercises[0]!.id,
      set_index: 1,
      reps: 5,
      weight_kg: 100,
    },
  ]);
  await mockBackend.updateWorkout(created.id, { status: "Completed" });
  const locked = await mockBackend.getWorkoutForDate(DEMO_USER_ID, "2099-03-01");
  assert.ok(locked?.locked_at);
  await assert.rejects(
    () =>
      mockBackend.insertWorkoutSets(DEMO_USER_ID, created.id, [
        {
          workout_exercise_id: created.exercises[0]!.id,
          set_index: 2,
          reps: 5,
          weight_kg: 102.5,
          confirmation_state: "confirmed",
          confirmed_by: "player",
          value_origin: "typed",
          set_type: "working",
        },
      ]),
    (error: unknown) => error instanceof WorkoutWriteError && error.code === "AS-64",
  );
  assert.equal((await mockBackend.getWorkoutSets(created.id)).length, 1);
});

test("2. createWorkout on a Completed day keeps history and persists the new plan", async () => {
  await mockBackend.reset();
  const done = await mockBackend.createWorkout(DEMO_USER_ID, {
    type: "Workout",
    date: "2099-03-02",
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
  await mockBackend.insertWorkoutSets(DEMO_USER_ID, done.id, [
    {
      workout_exercise_id: done.exercises[0]!.id,
      set_index: 1,
      reps: 5,
      weight_kg: 140,
      set_type: "working",
      source: "player",
      confirmation_state: "confirmed",
      confirmed_by: "player",
      value_origin: "typed",
      confirmed_at: CLIENT_TAP,
    },
  ]);
  await mockBackend.updateWorkout(done.id, { status: "Completed" });

  const proposal = await mockBackend.createWorkout(DEMO_USER_ID, {
    type: "Workout",
    date: "2099-03-02",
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
  assert.notEqual(proposal.id, done.id);
  assert.equal(proposal.status, "Pending");
  assert.equal(proposal.exercises[0]?.exercise_name, "Romanian deadlift");
  assert.equal((await mockBackend.getWorkoutSets(done.id)).length, 1);
  const completedStill = (await mockBackend.getRecentWorkouts(DEMO_USER_ID, 20)).find(
    (row) => row.id === done.id,
  );
  assert.equal(completedStill?.status, "Completed");
  assert.equal(completedStill?.exercises[0]?.exercise_name, "Deadlift");
});

test("3. K-2 pending_resolution stays distinct from K-3 conflict_unknown", () => {
  const instanceId = "ex-pending";
  let ledger = emptyLedger();
  const pending = persistPendingResolution({
    ledger,
    userId: USER,
    payload: {
      exercise_instance_id: instanceId,
      workout_id: "w-k2",
      reason: "laterality_unresolved",
      classification_version: CLASSIFICATION_VERSION,
    },
    localDate: ON,
    timezone: TZ,
    recordedAt: SERVER_NOW,
    idempotency_key: `pending:${instanceId}:1`,
  });
  assert.equal(pending.kind, "appended");
  ledger = pending.ledger;
  assert.equal(pendingResolutionState(ledger.events, instanceId)?.status, "pending");
  assert.equal(isPendingResolutionOpen(ledger.events, instanceId), true);

  const identity = resolveIdentity({
    name: "Barbell Bench Press",
    pendingResolution: true,
  });
  assert.equal(identity.pending_resolution, true);
  assert.equal(identity.conflict_unknown, false);
  const blocked = nextTarget({
    current: {
      workoutId: "w-k2",
      localDate: ON,
      identity,
      sets: [],
      plannedRange: { min: 8, max: 10 },
    },
  });
  assert.equal(blocked.blocked_reason, "pending_resolution");
  assert.equal(blocked.explain.rationale_code, "K-2");
  assert.notEqual(blocked.blocked_reason, "conflict_unknown");

  const declined = persistResolutionNotApplied({
    ledger,
    userId: USER,
    payload: {
      exercise_instance_id: instanceId,
      pending_event_id: pending.event.event_id,
      reason: "player_declined",
    },
    localDate: ON,
    timezone: TZ,
    recordedAt: "2026-12-21T18:02:00.000Z",
    idempotency_key: `resolution_not_applied:${pending.event.event_id}`,
  });
  ledger = declined.ledger;
  assert.equal(
    pendingResolutionState(ledger.events, instanceId)?.status,
    "resolution_not_applied",
  );
  assert.equal(isPendingResolutionOpen(ledger.events, instanceId), false);

  const pendingAgain = persistPendingResolution({
    ledger,
    userId: USER,
    payload: {
      exercise_instance_id: instanceId,
      workout_id: "w-k2",
      reason: "retry",
      classification_version: CLASSIFICATION_VERSION,
    },
    localDate: ON,
    timezone: TZ,
    recordedAt: "2026-12-21T18:03:00.000Z",
    idempotency_key: `pending:${instanceId}:2`,
  });
  ledger = pendingAgain.ledger;
  const override = identityOverrideEvent({
    user_id: USER,
    recorded_at: "2026-12-21T18:04:00.000Z",
    seq: nextSeq(ledger.events),
    idempotency_key: "identity:ex-pending:muscle-class-1.0.0:ex-pending:pin-1",
    local_date: ON,
    timezone: TZ,
    source: "player_confirmed",
    payload: {
      exercise_instance_id: instanceId,
      primary: "chest",
      secondary: ["triceps"],
      laterality: "bilateral",
      load_convention: "total",
      exercise_class: "compound_upper",
      conflict_unknown: false,
      classification_version: CLASSIFICATION_VERSION,
    },
  });
  ledger = appendEvent(ledger, override).ledger;
  const cleared = persistPendingClearedByOverride({
    ledger,
    userId: USER,
    payload: {
      exercise_instance_id: instanceId,
      pending_event_id: pendingAgain.event.event_id,
      override_event_id: override.event_id,
    },
    localDate: ON,
    timezone: TZ,
    recordedAt: "2026-12-21T18:04:01.000Z",
    idempotency_key: `pending_cleared:${pendingAgain.event.event_id}`,
  });
  assert.equal(
    pendingResolutionState(cleared.ledger.events, instanceId)?.status,
    "cleared_by_override",
  );

  const applied = persistResolutionApplied({
    ledger: emptyLedger(),
    userId: USER,
    payload: {
      exercise_instance_id: "ex-applied",
      pending_event_id: "pending-1",
      primary: "chest",
      secondary: [],
      laterality: "bilateral",
      load_convention: "total",
      exercise_class: "compound_upper",
      classification_version: CLASSIFICATION_VERSION,
    },
    localDate: ON,
    timezone: TZ,
    recordedAt: SERVER_NOW,
    idempotency_key: "resolution_applied:pending-1",
  });
  assert.equal(
    pendingResolutionState(applied.ledger.events, "ex-applied")?.status,
    "applied",
  );

  const k3 = nextTarget({
    current: {
      workoutId: "w-k3",
      localDate: ON,
      identity: resolveIdentity({ name: "Invented twist" }),
      sets: [],
      plannedRange: { min: 8, max: 10 },
    },
  });
  assert.equal(k3.blocked_reason, "conflict_unknown");
  assert.equal(k3.explain.rationale_code, "K-3");
  assert.notEqual(k3.blocked_reason, "pending_resolution");
});

test("4. PD-3 stamped classification lookup; unknown exercise earns 0 credit", () => {
  const sql = readFileSync(
    path.join(root, "supabase/migrations/20261221002000_exercise_classification_registry.sql"),
    "utf8",
  );
  const expansion = readFileSync(
    path.join(root, "supabase/migrations/20261221005000_expand_exercise_classifications_smart_fit.sql"),
    "utf8",
  );
  assert.match(sql, /NOT APPLIED LIVE/);
  assert.match(expansion, /NOT APPLIED LIVE/);
  assert.match(sql, /create table if not exists public\.exercise_classifications/);
  assert.match(sql, /primary key \(classification_version, exercise_key\)/);
  assert.match(sql, /muscle-class-1\.0\.0/);
  assert.match(sql, /grant select on table public\.exercise_classifications to authenticated/);
  assert.doesNotMatch(sql, /for insert/);
  assert.match(expansion, /on conflict \(classification_version, exercise_key\) do nothing/i);
  assert.doesNotMatch(expansion, /create table/i);
  const seeded = `${sql}\n${expansion}`;
  for (const row of CLASSIFICATION_REGISTRY_V1) {
    assert.match(seeded, new RegExp(`'${row.exercise_key}'`));
  }

  const bench = lookupClassification(CLASSIFICATION_VERSION, "barbell_bench_press");
  assert.equal(bench?.laterality, "bilateral");
  assert.equal(bench?.load_convention, "total");
  assert.deepEqual(bench?.primary_muscles, ["chest"]);
  assert.deepEqual(bench?.secondary_muscles, ["triceps", "shoulders"]);

  const curl = resolveIdentity({ name: "Dumbbell curl" });
  assert.equal(curl.laterality, "unilateral");
  assert.equal(curl.load_convention, "per_side");
  assert.equal(curl.primary, "biceps");

  const mystery = resolveIdentity({
    name: "Invented twist",
    storedMuscles: ["chest", "triceps"],
  });
  assert.equal(mystery.classified, false);
  assert.equal(mystery.laterality, "unknown");
  assert.equal(mystery.load_convention, "unknown");
  assert.equal(mystery.primary, null);

  const logged = setLoggedEvent({
    user_id: USER,
    recorded_at: SERVER_NOW,
    seq: 1,
    idempotency_key: "set:mystery:1",
    local_date: ON,
    timezone: TZ,
    source: "player_confirmed",
    payload: {
      workout_id: "w-m",
      workout_exercise_id: "ex-m",
      exercise_instance_id: "ex-m",
      exercise_name: "Invented twist",
      set_index: 1,
      set_type: "working",
      reps: 10,
      weight_kg: 40,
      time_seconds: null,
      effort: { kind: "rir", value: 2 },
      side: null,
      rule_set_version: RULE_SET_VERSION,
      classification_version: CLASSIFICATION_VERSION,
      completion_evidence: { confirmed: true, captured_at: CLIENT_TAP },
    },
  });
  const snap = intelligenceFromLogs({
    userId: USER,
    workouts: [
      workout({
        id: "w-m",
        user_id: USER,
        status: "Completed",
        date: ON,
        created_at: SERVER_NOW,
        exercises: [lift({ id: "ex-m", exercise_name: "Invented twist", workout_id: "w-m" })],
      }),
    ],
    persistedEvents: [
      logged,
      workoutCompletedEvent({
        event_id: "done-w-m",
        user_id: USER,
        recorded_at: SERVER_NOW,
        seq: 2,
        idempotency_key: "workout_completed:w-m",
        local_date: ON,
        timezone: TZ,
        source: "player_confirmed",
        payload: {
          workout_id: "w-m",
          type: "Workout",
          rule_set_version: RULE_SET_VERSION,
          user_feedback: null,
        },
      }),
    ],
    now: new Date(SERVER_NOW),
    timezone: TZ,
  });
  assert.equal(snap.muscles.find((row) => row.muscle_group === "chest")?.effective_sets_7d, 0);

  const identitySrc = readFileSync(
    path.join(root, "src/lib/muscleIntelligence/identity.ts"),
    "utf8",
  );
  assert.doesNotMatch(identitySrc, /UNILATERAL_KEYS/);
  assert.doesNotMatch(identitySrc, /PER_SIDE_KEYS/);
  assert.match(identitySrc, /lookupClassification/);
});

test("5. native source photo writes read back as ai_estimate / unconfirmed", () => {
  assert.equal(persistableFuelSource("photo"), "photo");
  const food = {
    name: "Bandeja",
    calories: 900,
    protein_g: 40,
    carbs_g: 80,
    fat_g: 30,
    grams: 400,
    matched: false,
    certainty: "photo" as const,
    note: null,
    noteKey: null,
  };
  assert.equal(entrySourceForFood(food, "text"), "photo");
  assert.equal(persistableFuelName(food), "Bandeja");
  assert.equal(hasPhotoOriginTag(persistableFuelName(food)), false);

  const native: FuelEntry[] = [
    {
      id: "photo-native",
      user_id: USER,
      date: ON,
      slot: "lunch",
      name: "Bandeja",
      calories: 900,
      protein_g: 40,
      carbs_g: 80,
      fat_g: 30,
      grams: 400,
      source: "photo",
      created_at: SERVER_NOW,
    },
  ];
  const fromNative = eventsFromFuel(native, null, { userId: USER, timezone: TZ });
  const nativeItem =
    fromNative[0] && fromNative[0].event_type === "meal_logged"
      ? fromNative[0].payload.items[0]
      : null;
  assert.equal(nativeItem?.source_type, "ai_estimate");
  assert.equal(nativeItem?.confirmation_state, "unconfirmed");
  assert.equal(nativeItem?.name, "Bandeja");
  const snap = intelligenceFromFuelLogs({
    userId: USER,
    entries: native,
    now: new Date(SERVER_NOW),
    timezone: TZ,
  });
  assert.equal(snap.today.verified.calories, 0);
  assert.equal(snap.today.flagged.calories, 900);

  const tagged: FuelEntry[] = [
    {
      id: "photo-legacy",
      user_id: USER,
      date: ON,
      slot: "lunch",
      name: `${PHOTO_ORIGIN_TAG}Arepa`,
      calories: 200,
      protein_g: 5,
      carbs_g: 30,
      fat_g: 8,
      grams: null,
      source: "text",
      created_at: SERVER_NOW,
    },
  ];
  assert.equal(hasPhotoOriginTag(tagged[0]!.name), true);
  assert.equal(stripPhotoOrigin(tagged[0]!.name), "Arepa");
  const fromTagged = eventsFromFuel(tagged, null, { userId: USER, timezone: TZ });
  const taggedItem =
    fromTagged[0] && fromTagged[0].event_type === "meal_logged"
      ? fromTagged[0].payload.items[0]
      : null;
  assert.equal(taggedItem?.source_type, "ai_estimate");
  assert.equal(taggedItem?.confirmation_state, "unconfirmed");
  assert.equal(taggedItem?.name, "Arepa");
});

test("missing RPC errors are recognized so the client can fall back", () => {
  assert.equal(isMissingRpcError(new Error("Could not find the function public.confirm_workout_sets")), true);
  assert.equal(isMissingRpcError({ message: "schema cache", code: "PGRST202" }), true);
  assert.equal(isMissingRpcError(new Error("AS-64: completed workouts cannot be edited")), false);
});
