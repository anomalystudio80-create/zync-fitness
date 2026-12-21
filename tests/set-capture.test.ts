import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

import { confirmSet, confirmedSetsForExercise, type SetDraft } from "../src/lib/ghostSets.ts";
import {
  capturedSide,
  clampPlayerRir,
  defaultPlayerSetType,
  playerConfirmFields,
  playerSetTypeOf,
  toggleWarmup,
} from "../src/lib/setCapture.ts";
import {
  eventsFromWorkouts,
  intelligenceFromLogs,
  isSetType,
  SET_TYPES,
  volumeForLocalWeek,
} from "../src/lib/muscleIntelligence/index.ts";
import { workout, lift } from "./fixtures.ts";

const root = path.resolve(import.meta.dirname, "..");
const USER = "user-capture";
const ON = "2026-12-16";
const NOW = new Date("2026-12-16T18:00:00.000Z");
const STAMP = "2026-12-16T15:00:00.000Z";

function draft(patch: Partial<SetDraft> & Pick<SetDraft, "confirmed">): SetDraft {
  return {
    reps: patch.reps ?? 8,
    weightKg: patch.weightKg ?? 60,
    confirmed: patch.confirmed,
    set_type: patch.set_type,
    rir: patch.rir,
    side: patch.side,
  };
}

test("v1.0-rc5 set_type enum is working | warmup | other | unclassified, never warm_up", () => {
  assert.deepEqual([...SET_TYPES], ["working", "warmup", "other", "unclassified"]);
  assert.equal(isSetType("warmup"), true);
  assert.equal(isSetType("warm_up"), false);
  assert.equal(isSetType("working"), true);
  assert.equal(isSetType("other"), true);
  assert.equal(isSetType("unclassified"), true);
});

test("player confirm does not invent set_type, value_origin, or load_convention", () => {
  const fields = playerConfirmFields({
    exerciseName: "Barbell Bench Press",
    capturedAt: STAMP,
  });
  assert.equal(fields.set_type, null);
  assert.equal(fields.source, "player");
  assert.equal(fields.confirmation_state, "confirmed");
  assert.equal(fields.confirmed_at, STAMP);
  assert.equal(fields.confirmed_by, "player");
  assert.equal(fields.value_origin, null);
  assert.equal(fields.load_convention, "total");
  assert.equal(fields.assistance_kg, null);
  assert.equal(fields.rir, null);
  assert.equal(fields.side, null);
  const unknown = playerConfirmFields({
    exerciseName: "Invented twist",
    capturedAt: STAMP,
  });
  assert.equal(unknown.load_convention, null);
  assert.equal(defaultPlayerSetType(), "working");
  assert.equal(toggleWarmup("working"), "warmup");
  assert.equal(toggleWarmup("warmup"), "working");
  assert.equal(playerSetTypeOf(null), null);
  assert.equal(playerSetTypeOf(undefined), null);
  assert.equal(playerSetTypeOf("working"), "working");
  assert.equal(playerSetTypeOf("unclassified"), "unclassified");
});

test("RIR is 0–5 or null and is never fabricated when omitted", () => {
  assert.equal(clampPlayerRir(null), null);
  assert.equal(clampPlayerRir(undefined), null);
  assert.equal(clampPlayerRir(2), 2);
  assert.equal(clampPlayerRir(0), 0);
  assert.equal(clampPlayerRir(5), 5);
  assert.equal(clampPlayerRir(9), 5);
  assert.equal(clampPlayerRir(-1), 0);
});

test("unilateral side is L/R or unknown; bilateral stays null (PRIN-11)", () => {
  assert.equal(capturedSide({ exerciseName: "Barbell Bench Press", side: "left" }), null);
  assert.equal(capturedSide({ exerciseName: "Dumbbell Curl" }), "unknown");
  assert.equal(capturedSide({ exerciseName: "Dumbbell Curl", side: "left" }), "left");
  assert.equal(capturedSide({ exerciseName: "Dumbbell Curl", side: "right" }), "right");
  assert.equal(capturedSide({ exerciseName: "Walking Lunge", side: "unknown" }), "unknown");
});

test("player-confirmed working sets produce deterministic completed volume", () => {
  const session = workout({
    id: "w-player",
    user_id: USER,
    status: "Completed",
    date: ON,
    type: "Workout",
    exercises: [
      lift({
        id: "ex-bench",
        workout_id: "w-player",
        exercise_name: "Barbell Bench Press",
        sets: 3,
        reps: 8,
        weight_used: 60,
        target_muscles: ["chest", "triceps", "shoulders"],
      }),
    ],
  });
  const rows = confirmedSetsForExercise(
    { id: "ex-bench", exercise_name: "Barbell Bench Press" },
    [
      draft({ confirmed: true, set_type: "working", rir: 2 }),
      draft({ confirmed: true, set_type: "working", rir: 1 }),
      draft({ confirmed: false }),
    ],
    STAMP,
  );
  assert.equal(rows.length, 2);
  assert.equal(rows[0]?.set_type, "working");
  assert.equal(rows[0]?.source, "player");
  assert.equal(rows[0]?.confirmation_state, "confirmed");

  const events = eventsFromWorkouts(
    [session],
    rows.map((row, index) => ({
      id: `s${index}`,
      workout_id: "w-player",
      workout_exercise_id: row.workout_exercise_id,
      set_index: row.set_index,
      reps: row.reps ?? null,
      weight_kg: row.weight_kg ?? null,
      rir: row.rir ?? null,
      side: row.side ?? null,
      set_type: row.set_type,
      source: row.source,
      confirmation_state: row.confirmation_state,
      confirmed_at: row.confirmed_at,
      created_at: STAMP,
    })),
    { userId: USER, asOf: NOW },
  );
  const chest = volumeForLocalWeek(events, ON, "intermediate", NOW).find(
    (row) => row.muscle_group === "chest",
  );
  assert.equal(chest?.effective_sets, 2);
});

test("warmup, unconfirmed, coach, import, and 0-rep sets earn 0 completed volume", () => {
  const session = workout({
    id: "w-reject",
    user_id: USER,
    status: "Completed",
    date: ON,
    type: "Workout",
    exercises: [
      lift({
        id: "ex-bench",
        workout_id: "w-reject",
        exercise_name: "Barbell Bench Press",
        sets: 4,
        reps: 8,
        weight_used: 60,
        target_muscles: ["chest"],
      }),
    ],
  });
  const snap = intelligenceFromLogs({
    userId: USER,
    workouts: [session],
    sets: [
      {
        id: "warm",
        workout_id: "w-reject",
        workout_exercise_id: "ex-bench",
        set_index: 1,
        reps: 8,
        weight_kg: 40,
        rir: null,
        side: null,
        created_at: STAMP,
        set_type: "warmup",
        source: "player",
        confirmation_state: "confirmed",
        confirmed_at: STAMP,
      },
      {
        id: "zero",
        workout_id: "w-reject",
        workout_exercise_id: "ex-bench",
        set_index: 2,
        reps: 0,
        weight_kg: 60,
        rir: null,
        side: null,
        created_at: STAMP,
        set_type: "working",
        source: "player",
        confirmation_state: "confirmed",
        confirmed_at: STAMP,
      },
      {
        id: "open",
        workout_id: "w-reject",
        workout_exercise_id: "ex-bench",
        set_index: 3,
        reps: 8,
        weight_kg: 60,
        rir: null,
        side: null,
        created_at: STAMP,
        set_type: "working",
        source: "player",
        confirmation_state: "unconfirmed",
        confirmed_at: null,
      },
      {
        id: "coach",
        workout_id: "w-reject",
        workout_exercise_id: "ex-bench",
        set_index: 4,
        reps: 8,
        weight_kg: 60,
        rir: null,
        side: null,
        created_at: STAMP,
        set_type: "working",
        source: "coach",
        confirmation_state: "confirmed",
        confirmed_at: STAMP,
      },
    ],
    now: NOW,
  });
  assert.equal(snap.muscles.find((row) => row.muscle_group === "chest")?.effective_sets_7d, 0);
  assert.equal(snap.coach_rules.may_write_completion_ledger, false);
});

test("confirmSet keeps warmup / rir / side from the runner", () => {
  const next = confirmSet(
    { reps: 10, weightKg: 20, confirmed: false, set_type: "warmup", rir: 4, side: "left" },
    { reps: 8, weightKg: 18 },
  );
  assert.equal(next.confirmed, true);
  assert.equal(next.set_type, "warmup");
  assert.equal(next.rir, 4);
  assert.equal(next.side, "left");
  assert.equal(next.reps, 10);
  assert.equal(next.value_origin, "edited");
  assert.equal(next.confirmed_by, "player");
});

test("player and capture UI never write warm_up", () => {
  const files = [
    "src/lib/setCapture.ts",
    "src/lib/ghostSets.ts",
    "src/types/database.ts",
    "src/lib/muscleIntelligence/types.ts",
    "src/lib/muscleIntelligence/evidence.ts",
    "src/components/session/SetCaptureBar.tsx",
    "src/services/supabaseBackend.ts",
    "supabase/migrations/20261220003000_workout_sets_phase3_capture.sql",
  ];
  for (const file of files) {
    const body = readFileSync(path.join(root, file), "utf8");
    assert.doesNotMatch(body, /['"]warm_up['"]/, file);
  }
});
