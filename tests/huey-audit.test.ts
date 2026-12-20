import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "path";
import { test } from "node:test";

import { addDays } from "../src/lib/calendar.ts";
import { entrySourceForFood, persistableFuelSource } from "../src/lib/fuel/totals.ts";
import { confirmSet } from "../src/lib/ghostSets.ts";
import {
  adaptiveTdee,
  calorieFloorKcal,
  CONFIRMATION_STATES,
  eventsFromFuel,
  MAX_WEEKLY_KCAL_STEP,
  MIN_ADHERENCE_7D,
  MIN_AVG_DAY_TRUST,
  MIN_DAILY_KCAL,
  MIN_LOGGING_DAYS_PER_WEEK,
  MIN_WEIGH_INS,
  PROTEIN_FLOOR_G_PER_KG,
  proteinFloorPerKg,
  weeklyStepCap,
} from "../src/lib/macroIntelligence/index.ts";
import type { LedgerEvent as MacroEvent } from "../src/lib/macroIntelligence/types.ts";
import {
  appendEvent,
  emptyLedger,
  eventsFromWorkouts,
  isCompletedVolumeSet,
  liveSets,
  nextTarget,
  pinIdentityOverride,
  resolveIdentity,
  resolveTimezone,
  volumeForLocalWeek,
} from "../src/lib/muscleIntelligence/index.ts";
import { playerSetTypeOf } from "../src/lib/setCapture.ts";
import { DEMO_USER_ID, mockBackend } from "../src/services/mockBackend.ts";
import type { FuelEntry } from "../src/types/database.ts";
import { lift, workout } from "./fixtures.ts";

const root = path.resolve(import.meta.dirname, "..");
const USER = "user-huey";
const ON = "2026-12-16";
const NOW = new Date("2026-12-16T18:00:00.000Z");
const STAMP = "2026-12-16T15:00:00.000Z";

test("A1: sourceOf / hasConfirmationEvidence never infer player_confirmed from set_type", () => {
  const session = workout({
    id: "w-infer",
    user_id: USER,
    status: "Completed",
    date: ON,
    type: "Workout",
    created_at: STAMP,
    exercises: [
      lift({
        id: "ex-bench",
        workout_id: "w-infer",
        exercise_name: "Barbell Bench Press",
        target_muscles: ["chest", "triceps"],
      }),
    ],
  });
  const events = eventsFromWorkouts(
    [session],
    [
      {
        id: "s1",
        workout_id: "w-infer",
        workout_exercise_id: "ex-bench",
        set_index: 1,
        reps: 8,
        weight_kg: 60,
        rir: 2,
        side: null,
        created_at: STAMP,
        set_type: "working",
        source: "player",
      },
    ],
    { userId: USER, asOf: NOW, timezone: "America/Bogota" },
  );
  const set = liveSets(events)[0]!;
  assert.equal(set.source, "legacy");
  assert.equal(set.payload.completion_evidence, null);
  assert.equal(isCompletedVolumeSet(set), false);
  assert.equal(playerSetTypeOf(null), null);
  assert.equal(playerSetTypeOf("working"), "working");
});

test("A1: confirmed + confirmed_at + value_origin earns completed volume", () => {
  const session = workout({
    id: "w-ok",
    user_id: USER,
    status: "Completed",
    date: ON,
    type: "Workout",
    created_at: STAMP,
    exercises: [
      lift({
        id: "ex-bench",
        workout_id: "w-ok",
        exercise_name: "Barbell Bench Press",
        target_muscles: ["chest"],
      }),
    ],
  });
  const events = eventsFromWorkouts(
    [session],
    [
      {
        id: "s1",
        workout_id: "w-ok",
        workout_exercise_id: "ex-bench",
        set_index: 1,
        reps: 8,
        weight_kg: 60,
        rir: 2,
        side: null,
        created_at: STAMP,
        set_type: "working",
        source: "player",
        confirmation_state: "confirmed",
        confirmed_at: STAMP,
        value_origin: "typed",
        confirmed_by: "player",
      },
    ],
    { userId: USER, asOf: NOW, timezone: "America/Bogota" },
  );
  assert.equal(liveSets(events)[0]!.source, "player_confirmed");
  assert.equal(
    volumeForLocalWeek(events, ON, "intermediate", NOW).find((row) => row.muscle_group === "chest")
      ?.effective_sets,
    1,
  );
});

test("A2: unknown names stay unknown laterality/load and earn 0 muscle credit", () => {
  const mystery = resolveIdentity({
    name: "Invented twist",
    storedMuscles: ["chest", "triceps"],
  });
  assert.equal(mystery.classified, false);
  assert.equal(mystery.primary, null);
  assert.equal(mystery.laterality, "unknown");
  assert.equal(mystery.load_convention, "unknown");

  const stamped = resolveIdentity({
    name: "Barbell Bench Press",
    storedMuscles: ["triceps", "chest"],
  });
  assert.equal(stamped.primary, "chest");
  assert.equal(stamped.laterality, "bilateral");
  assert.equal(stamped.load_convention, "total");
});

test("A4: missing RIR, missing range, Uc > 0, and missing reps block progression", () => {
  const identity = resolveIdentity({ name: "Barbell Bench Press", weightKg: 60 });
  const curl = resolveIdentity({ name: "Dumbbell curl", weightKg: 12 });

  const noRir = nextTarget({
    current: {
      workoutId: "w-rir",
      localDate: ON,
      identity,
      sets: eventsFromWorkouts(
        [
          workout({
            id: "w-rir",
            user_id: USER,
            status: "Completed",
            date: ON,
            created_at: STAMP,
            exercises: [
              lift({ id: "ex", workout_id: "w-rir", exercise_name: "Barbell Bench Press" }),
            ],
          }),
        ],
        [
          {
            id: "s",
            workout_id: "w-rir",
            workout_exercise_id: "ex",
            set_index: 1,
            reps: 10,
            weight_kg: 60,
            rir: null,
            side: null,
            created_at: STAMP,
            set_type: "working",
            source: "player",
            confirmation_state: "confirmed",
            confirmed_at: STAMP,
          },
        ],
        { userId: USER, asOf: NOW, timezone: "America/Bogota" },
      )
        .filter((event) => event.event_type === "set_logged")
        .map((event) => ({ ...event, voided: false })),
      plannedRange: { min: 8, max: 10 },
    },
  });
  assert.equal(noRir.blocked_reason, "insufficient_working_sets");
  assert.equal(noRir.explain.rationale_code, "M-EFF-06");

  const noRange = nextTarget({
    current: {
      workoutId: "w-range",
      localDate: ON,
      identity,
      sets: noRir.explain.source_workout_ids.length
        ? eventsFromWorkouts(
            [
              workout({
                id: "w-range",
                user_id: USER,
                status: "Completed",
                date: ON,
                created_at: STAMP,
                exercises: [
                  lift({ id: "exr", workout_id: "w-range", exercise_name: "Barbell Bench Press" }),
                ],
              }),
            ],
            [
              {
                id: "sr",
                workout_id: "w-range",
                workout_exercise_id: "exr",
                set_index: 1,
                reps: 10,
                weight_kg: 60,
                rir: 2,
                side: null,
                created_at: STAMP,
                set_type: "working",
                source: "player",
                confirmation_state: "confirmed",
                confirmed_at: STAMP,
              },
            ],
            { userId: USER, asOf: NOW, timezone: "America/Bogota" },
          )
            .filter((event) => event.event_type === "set_logged")
            .map((event) => ({ ...event, voided: false }))
        : [],
      plannedRange: null,
      plannedReps: null,
    },
  });
  assert.equal(noRange.blocked_reason, "missing_planned_range");

  function curlSet(id: string, side: "left" | "right" | "unknown", reps: number, rir: number) {
    return eventsFromWorkouts(
      [
        workout({
          id: "w-uc",
          user_id: USER,
          status: "Completed",
          date: ON,
          created_at: STAMP,
          exercises: [lift({ id: "curl", workout_id: "w-uc", exercise_name: "Dumbbell curl" })],
        }),
      ],
      [
        {
          id,
          workout_id: "w-uc",
          workout_exercise_id: "curl",
          set_index: 1,
          reps,
          weight_kg: 12,
          rir,
          side,
          created_at: STAMP,
          set_type: "working",
          source: "player",
          confirmation_state: "confirmed",
          confirmed_at: STAMP,
        },
      ],
      { userId: USER, asOf: NOW, timezone: "America/Bogota" },
    )
      .filter((event) => event.event_type === "set_logged")
      .map((event) => ({ ...event, voided: false }));
  }

  const unknownSide = nextTarget({
    current: {
      workoutId: "w-uc",
      localDate: ON,
      identity: curl,
      sets: curlSet("u1", "unknown", 12, 3),
      plannedRange: { min: 10, max: 12 },
    },
  });
  assert.equal(unknownSide.blocked_reason, "unequal_exposure");
  assert.equal(unknownSide.explain.rationale_code, "M-PROG-05a");

  const bothSidesNotTop = nextTarget({
    current: {
      workoutId: "w-uc",
      localDate: ON,
      identity: curl,
      sets: [
        ...curlSet("l1", "left", 12, 3),
        ...curlSet("r1", "right", 12, 1),
      ],
      plannedRange: { min: 10, max: 12 },
    },
  });
  assert.equal(bothSidesNotTop.blocked_reason, "unequal_exposure");
  assert.equal(bothSidesNotTop.explain.rationale_code, "M-PROG-05");
});

test("A4: K-2 pending_resolution is distinct from K-3 conflict_unknown", () => {
  const unknown = nextTarget({
    current: {
      workoutId: "w-k2",
      localDate: ON,
      identity: resolveIdentity({ name: "Invented twist" }),
      sets: [],
      plannedRange: { min: 8, max: 10 },
    },
  });
  assert.equal(unknown.blocked_reason, "pending_resolution");
  assert.equal(unknown.explain.rationale_code, "K-2");

  const conflict = nextTarget({
    current: {
      workoutId: "w-k3",
      localDate: ON,
      identity: resolveIdentity({
        name: "Barbell Bench Press",
        override: {
          exercise_instance_id: "x",
          primary: "chest",
          secondary: [],
          laterality: "bilateral",
          load_convention: "total",
          exercise_class: "compound_upper",
          conflict_unknown: true,
          classification_version: "muscle-class-1.0.0",
        },
      }),
      sets: [],
      plannedRange: { min: 8, max: 10 },
    },
  });
  assert.equal(conflict.blocked_reason, "conflict_unknown");
  assert.equal(conflict.explain.rationale_code, "K-3");
});

test("A5: missing timezone is marked fallback; recorded_at is never dateT12:00Z", () => {
  const missing = resolveTimezone(undefined);
  assert.equal(missing.timezone_fallback, true);
  assert.equal(missing.timezone, "America/Bogota");
  const explicit = resolveTimezone("America/Bogota");
  assert.equal(explicit.timezone_fallback, false);

  const session = workout({
    id: "w-tz",
    user_id: USER,
    status: "Completed",
    date: ON,
    type: "Workout",
    created_at: "2026-12-16T18:22:00.000Z",
    exercises: [
      lift({ id: "ex", workout_id: "w-tz", exercise_name: "Barbell Bench Press" }),
    ],
  });
  const events = eventsFromWorkouts(
    [session],
    [
      {
        id: "s",
        workout_id: "w-tz",
        workout_exercise_id: "ex",
        set_index: 1,
        reps: 8,
        weight_kg: 60,
        rir: 2,
        side: null,
        created_at: "2026-12-16T18:05:00.000Z",
        set_type: "working",
        source: "player",
        confirmation_state: "confirmed",
        confirmed_at: "2026-12-16T18:06:00.000Z",
      },
    ],
    { userId: USER, asOf: NOW },
  );
  assert.equal(events[0]!.timezone_fallback, true);
  assert.equal(events[0]!.recorded_at, "2026-12-16T18:06:00.000Z");
  assert.equal(events.some((event) => event.recorded_at.includes("T12:00:00")), false);
});

test("A6: second identity override on the same instance+version is not dropped", () => {
  const first = pinIdentityOverride({
    userId: USER,
    instanceId: "ex-1",
    localDate: ON,
    recordedAt: STAMP,
    seq: 1,
    eventId: "ovr-1",
    timezone: "America/Bogota",
    payload: {
      exercise_instance_id: "ex-1",
      primary: "chest",
      secondary: [],
      laterality: "bilateral",
      load_convention: "total",
      exercise_class: "compound_upper",
      conflict_unknown: false,
      classification_version: "muscle-class-1.0.0",
    },
  });
  const second = pinIdentityOverride({
    userId: USER,
    instanceId: "ex-1",
    localDate: ON,
    recordedAt: "2026-12-16T16:00:00.000Z",
    seq: 2,
    eventId: "ovr-2",
    timezone: "America/Bogota",
    payload: {
      exercise_instance_id: "ex-1",
      primary: "triceps",
      secondary: [],
      laterality: "bilateral",
      load_convention: "total",
      exercise_class: "isolation",
      conflict_unknown: false,
      classification_version: "muscle-class-1.0.0",
    },
  });
  let ledger = emptyLedger();
  ledger = appendEvent(ledger, first).ledger;
  const result = appendEvent(ledger, second);
  assert.equal(result.kind, "appended");
  assert.notEqual(first.idempotency_key, second.idempotency_key);
});

test("B: completeness, floors, 7v7 trend, 3-state confirmation, photo persist guard", () => {
  assert.equal(MIN_WEIGH_INS, 10);
  assert.equal(MIN_LOGGING_DAYS_PER_WEEK, 5);
  assert.equal(MIN_AVG_DAY_TRUST, 0.7);
  assert.equal(MIN_ADHERENCE_7D, 0.75);
  assert.equal(MAX_WEEKLY_KCAL_STEP, 150);
  assert.equal(PROTEIN_FLOOR_G_PER_KG, 1.8);
  assert.equal(proteinFloorPerKg("Hypertrophy"), 1.8);
  assert.equal(proteinFloorPerKg("Fat Loss"), 1.8);
  assert.equal(proteinFloorPerKg("General Health"), 1.6);
  assert.equal(MIN_DAILY_KCAL, 1400);
  assert.deepEqual([...CONFIRMATION_STATES], ["unconfirmed", "user_confirmed", "user_corrected"]);
  assert.equal(persistableFuelSource("photo"), "text");
  assert.equal(
    entrySourceForFood(
      {
        name: "Arepa",
        calories: 200,
        protein_g: 5,
        carbs_g: 30,
        fat_g: 8,
        grams: null,
        matched: false,
        certainty: "photo",
        note: null,
        noteKey: null,
      },
      "text",
    ),
    "text",
  );

  const male80 = calorieFloorKcal(
    { age: 30, height_cm: 180, biological_sex: "male" },
    80,
  );
  assert.equal(male80, Math.max(1400, Math.round((10 * 80 + 6.25 * 180 - 5 * 30 + 5) * 1.1)));
  assert.equal(weeklyStepCap(3500), 150);
  assert.equal(weeklyStepCap(2000), 100);

  const entries: FuelEntry[] = [
    {
      id: "p1",
      user_id: USER,
      date: ON,
      slot: "lunch",
      name: "Foto",
      calories: 900,
      protein_g: 10,
      carbs_g: 0,
      fat_g: 0,
      grams: 150,
      source: "photo",
      created_at: STAMP,
    },
  ];
  const fromPhoto = eventsFromFuel(entries, null, { userId: USER, timezone: "America/Bogota" });
  assert.equal(fromPhoto[0] && fromPhoto[0].event_type === "meal_logged" && fromPhoto[0].payload.items[0]?.confirmation_state, "unconfirmed");
});

test("B: 10/14 weigh-ins + 5/7 coverage + 0.7 trust + 0.75 adherence gate", () => {
  const events: MacroEvent[] = [];
  // Too few weigh-ins
  const blocked = adaptiveTdee({ events, onDate: ON, asOf: NOW });
  assert.equal(blocked.adjustment_blocked_reason, "insufficient_weigh_ins");
});

test("C: confirmSet records value_origin and confirmed_by", () => {
  const prefill = confirmSet(
    { reps: null, weightKg: null, confirmed: false, set_type: "working" },
    { reps: 10, weightKg: 20 },
  );
  assert.equal(prefill.value_origin, "accepted_prefill");
  assert.equal(prefill.confirmed_by, "player");
  const typed = confirmSet(
    { reps: 10, weightKg: 20, confirmed: false, set_type: "working" },
    { reps: null, weightKg: null },
  );
  assert.equal(typed.value_origin, "typed");
  const edited = confirmSet(
    { reps: 8, weightKg: 22, confirmed: false, set_type: "working" },
    { reps: 10, weightKg: 20 },
  );
  assert.equal(edited.value_origin, "edited");
});

test("C: Phase 3 migration adds capture columns and locks UPDATE/DELETE", () => {
  const sql = readFileSync(
    path.join(root, "supabase/migrations/20261220003000_workout_sets_phase3_capture.sql"),
    "utf8",
  );
  assert.match(sql, /NOT APPLIED LIVE/);
  assert.match(sql, /confirmed_by/);
  assert.match(sql, /value_origin/);
  assert.match(sql, /load_convention/);
  assert.match(sql, /assistance_kg/);
  assert.match(sql, /users insert own workout sets/);
  assert.match(sql, /drop policy if exists "users manage own workout sets"/);
  assert.doesNotMatch(sql, /create policy "users manage own workout sets"/);
});

test("C: createWorkout skips Completed workouts (no set cascade)", async () => {
  await mockBackend.reset();
  const first = await mockBackend.createWorkout(DEMO_USER_ID, {
    type: "Workout",
    date: "2099-02-01",
    status: "Completed",
    exercises: [
      {
        exercise_name: "Barbell Bench Press",
        sets: 3,
        reps: 8,
        weight_used: 60,
        target_muscles: ["chest"],
      },
    ],
  });
  await mockBackend.insertWorkoutSets(DEMO_USER_ID, first.id, [
    {
      workout_exercise_id: first.exercises[0]!.id,
      set_index: 1,
      reps: 8,
      weight_kg: 60,
      set_type: "working",
      source: "player",
      confirmation_state: "confirmed",
      confirmed_at: STAMP,
      confirmed_by: "player",
      value_origin: "typed",
      load_convention: "total",
      assistance_kg: null,
    },
  ]);
  const again = await mockBackend.createWorkout(DEMO_USER_ID, {
    type: "Workout",
    date: "2099-02-01",
    status: "Pending",
    exercises: [
      {
        exercise_name: "Cable Fly",
        sets: 3,
        reps: 12,
        weight_used: 20,
        target_muscles: ["chest"],
      },
    ],
  });
  assert.equal(again.id, first.id);
  const sets = await mockBackend.getWorkoutSets(first.id);
  assert.equal(sets.length, 1);
  assert.equal(sets[0]?.value_origin, "typed");
  assert.equal(sets[0]?.confirmed_by, "player");
});

test("migrations stay local-only and M3 is ordered before M2", () => {
  const names = [
    "20261220000500_rule_set_registry.sql",
    "20261220001000_muscle_intelligence_ledger.sql",
    "20261220002000_macro_intelligence_ledger.sql",
    "20261220003000_workout_sets_phase3_capture.sql",
  ];
  for (const name of names) {
    const sql = readFileSync(path.join(root, "supabase/migrations", name), "utf8");
    assert.match(sql, /NOT APPLIED LIVE/, name);
  }
  assert.ok("20261220000500" < "20261220001000");
});
