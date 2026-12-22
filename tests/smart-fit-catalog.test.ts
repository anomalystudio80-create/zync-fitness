import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

import {
  CLASSIFICATION_REGISTRY_V1,
  CLASSIFICATION_VERSION,
  lookupClassification,
  muscleCredits,
  PRIMARY_CREDIT,
  resolveExerciseKey,
  resolveIdentity,
} from "../src/lib/muscleIntelligence/index.ts";
import {
  EXERCISE_LIBRARY,
  LIBRARY_MUSCLE_FILTERS,
  libraryLiftEsName,
  libraryLiftName,
  liftMatchesMuscleFilter,
  liftMatchesQuery,
} from "../src/lib/routines/exerciseLibrary.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const ORIGINAL_LIBRARY_IDS = [
  "barbell_bench_press",
  "incline_db_press",
  "push_up",
  "cable_fly",
  "overhead_press",
  "db_overhead_press",
  "lateral_raise",
  "pike_push_up",
  "barbell_row",
  "db_row",
  "pull_up",
  "lat_pulldown",
  "seated_cable_row",
  "face_pull",
  "barbell_curl",
  "db_curl",
  "hammer_curl",
  "triceps_pushdown",
  "db_triceps_extension",
  "close_grip_push_up",
  "back_squat",
  "goblet_squat",
  "bodyweight_squat",
  "romanian_deadlift",
  "db_romanian_deadlift",
  "walking_lunge",
  "hip_thrust",
  "leg_press",
  "leg_curl",
  "standing_calf_raise",
  "hanging_knee_raise",
  "cable_crunch",
  "plank",
  "farmer_carry",
] as const;

const ORIGINAL_STAMPS: Record<
  string,
  { laterality: string; load: string; primary: string; class: string }
> = {
  barbell_bench_press: { laterality: "bilateral", load: "total", primary: "chest", class: "compound_upper" },
  incline_db_press: { laterality: "unilateral", load: "per_side", primary: "chest", class: "compound_upper" },
  hammer_curl: { laterality: "unilateral", load: "per_side", primary: "biceps", class: "isolation" },
  dips: { laterality: "bilateral", load: "total", primary: "triceps", class: "compound_upper" },
  leg_press: { laterality: "bilateral", load: "total", primary: "quads", class: "compound_lower" },
  cable_fly: { laterality: "bilateral", load: "total", primary: "chest", class: "isolation" },
};

test("library grew 34 → 83 (dips + 48 Smart Fit lifts) without renaming originals", () => {
  assert.equal(ORIGINAL_LIBRARY_IDS.length, 34);
  assert.equal(EXERCISE_LIBRARY.length, 83);
  const ids = EXERCISE_LIBRARY.map((lift) => lift.id);
  for (const id of ORIGINAL_LIBRARY_IDS) {
    assert.ok(ids.includes(id), `missing original lift ${id}`);
  }
  assert.ok(ids.includes("dips"), "dips should be in the picker");
  assert.equal(new Set(ids).size, ids.length, "duplicate library ids");
  const names = EXERCISE_LIBRARY.map((lift) => libraryLiftName(lift));
  assert.equal(new Set(names).size, names.length, "duplicate English display names");
  for (const lift of EXERCISE_LIBRARY) {
    assert.notEqual(libraryLiftName(lift), lift.id, `${lift.id} missing en.routines.lifts name`);
    assert.notEqual(libraryLiftEsName(lift), lift.id, `${lift.id} missing es.routines.lifts name`);
  }
});

test("hammer curl stays distinct from Hammer Strength chest press", () => {
  assert.equal(resolveExerciseKey("Hammer Curl"), "hammer_curl");
  assert.equal(resolveExerciseKey("hammer curl"), "hammer_curl");
  assert.equal(resolveExerciseKey("Hammer Strength Chest Press"), "hammer_strength_chest_press");
  assert.equal(resolveExerciseKey("press pecho hammer"), "hammer_strength_chest_press");
  const curl = lookupClassification(CLASSIFICATION_VERSION, "hammer_curl");
  const press = lookupClassification(CLASSIFICATION_VERSION, "hammer_strength_chest_press");
  assert.equal(curl?.primary_muscles[0], "biceps");
  assert.equal(curl?.laterality, "unilateral");
  assert.equal(press?.primary_muscles[0], "chest");
  assert.equal(press?.laterality, "unilateral");
  assert.equal(press?.load_convention, "per_side");
});

test("existing muscle-class-1.0.0 stamps are unchanged", () => {
  assert.equal(CLASSIFICATION_VERSION, "muscle-class-1.0.0");
  for (const [key, expected] of Object.entries(ORIGINAL_STAMPS)) {
    const row = lookupClassification(CLASSIFICATION_VERSION, key);
    assert.ok(row, `missing ${key}`);
    assert.equal(row?.laterality, expected.laterality, key);
    assert.equal(row?.load_convention, expected.load, key);
    assert.equal(row?.primary_muscles[0], expected.primary, key);
    assert.equal(row?.exercise_class, expected.class, key);
  }
});

test("every library lift resolves with non-zero primary muscle credit", () => {
  const missing: string[] = [];
  for (const lift of EXERCISE_LIBRARY) {
    const identity = resolveIdentity({ name: libraryLiftName(lift), weightKg: 40 });
    const credits = muscleCredits(1, identity);
    const primary = credits.find((row) => row.role === "primary");
    if (
      identity.exercise_key !== lift.id ||
      !identity.classified ||
      identity.primary == null ||
      !primary ||
      primary.units !== PRIMARY_CREDIT
    ) {
      missing.push(
        `${lift.id} → ${identity.exercise_key} classified=${identity.classified} primary=${identity.primary} units=${primary?.units ?? 0}`,
      );
    }
  }
  assert.equal(missing.length, 0, missing.join("\n"));
  assert.equal(CLASSIFICATION_REGISTRY_V1.length, EXERCISE_LIBRARY.length);
});

test("LatAm / English aliases resolve instead of earning 0 volume", () => {
  const cases: Array<[string, string, string]> = [
    ["press pecho hammer", "hammer_strength_chest_press", "chest"],
    ["pec deck", "pec_deck", "chest"],
    ["extensión de cuádriceps", "leg_extension", "quads"],
    ["prensa 45", "leg_press_45", "quads"],
    ["hack squat", "hack_squat", "quads"],
    ["Fondos en paralelas", "dips", "triceps"],
    ["fondos asistidos", "assisted_dip", "triceps"],
    ["sentadilla búlgara", "bulgarian_split_squat", "quads"],
    ["abductores", "hip_abduction_machine", "glutes"],
    ["Machine Chest Press", "machine_chest_press", "chest"],
  ];
  for (const [name, key, primary] of cases) {
    const identity = resolveIdentity({ name, weightKg: 40 });
    assert.equal(identity.exercise_key, key, name);
    assert.equal(identity.classified, true, name);
    assert.equal(identity.primary, primary, name);
    const credits = muscleCredits(1, identity);
    assert.ok(
      credits.some((row) => row.role === "primary" && row.units === PRIMARY_CREDIT),
      `${name} earned 0 primary credit`,
    );
  }
});

test("iso-lateral machines are unilateral/per_side; pin-stack machines are bilateral/total", () => {
  const iso = [
    "hammer_strength_chest_press",
    "hammer_strength_incline_chest_press",
    "hammer_strength_iso_lateral_row",
    "hammer_strength_iso_lateral_high_row",
    "hammer_strength_iso_lateral_lat_pulldown",
    "hammer_strength_shoulder_press",
  ];
  for (const key of iso) {
    const row = lookupClassification(CLASSIFICATION_VERSION, key);
    assert.equal(row?.laterality, "unilateral", key);
    assert.equal(row?.load_convention, "per_side", key);
  }
  const pin = [
    "machine_chest_press",
    "pec_deck",
    "machine_seated_row",
    "machine_shoulder_press",
    "machine_lateral_raise",
    "assisted_pull_up",
    "assisted_dip",
    "leg_extension",
    "seated_leg_curl",
    "lying_leg_curl",
    "hip_abduction_machine",
    "seated_calf_raise",
    "machine_crunch",
    "preacher_curl_machine",
    "machine_triceps_extension",
  ];
  for (const key of pin) {
    const row = lookupClassification(CLASSIFICATION_VERSION, key);
    assert.equal(row?.laterality, "bilateral", key);
    assert.equal(row?.load_convention, "total", key);
  }
});

test("muscle-group filter pills cover the catalog", () => {
  assert.deepEqual(
    LIBRARY_MUSCLE_FILTERS.map((row) => row.id),
    ["all", "chest", "back", "shoulders", "arms", "legs", "core"],
  );
  const pec = EXERCISE_LIBRARY.find((lift) => lift.id === "pec_deck")!;
  const row = EXERCISE_LIBRARY.find((lift) => lift.id === "t_bar_row")!;
  const curl = EXERCISE_LIBRARY.find((lift) => lift.id === "ez_bar_curl")!;
  const squat = EXERCISE_LIBRARY.find((lift) => lift.id === "hack_squat")!;
  const crunch = EXERCISE_LIBRARY.find((lift) => lift.id === "machine_crunch")!;
  assert.equal(liftMatchesMuscleFilter(pec, "all"), true);
  assert.equal(liftMatchesMuscleFilter(pec, "chest"), true);
  assert.equal(liftMatchesMuscleFilter(pec, "legs"), false);
  assert.equal(liftMatchesMuscleFilter(row, "back"), true);
  assert.equal(liftMatchesMuscleFilter(curl, "arms"), true);
  assert.equal(liftMatchesMuscleFilter(squat, "legs"), true);
  assert.equal(liftMatchesMuscleFilter(crunch, "core"), true);
  assert.equal(
    liftMatchesQuery(pec, "prensa 45", () => ""),
    false,
  );
  assert.equal(
    liftMatchesQuery(
      EXERCISE_LIBRARY.find((lift) => lift.id === "leg_press_45")!,
      "prensa 45",
      () => "",
    ),
    true,
  );
});

test("Smart Fit SQL expansion is local-only and additive", () => {
  const sql = readFileSync(
    path.join(root, "supabase/migrations/20261221005000_expand_exercise_classifications_smart_fit.sql"),
    "utf8",
  );
  assert.match(sql, /NOT APPLIED LIVE/);
  assert.match(sql, /on conflict \(classification_version, exercise_key\) do nothing/i);
  assert.match(sql, /muscle-class-1\.0\.0/);
  assert.doesNotMatch(sql, /create table/i);
  assert.doesNotMatch(sql, /drop table/i);
  const originals = CLASSIFICATION_REGISTRY_V1.filter((row) =>
    (ORIGINAL_LIBRARY_IDS as readonly string[]).includes(row.exercise_key) || row.exercise_key === "dips",
  );
  for (const row of originals) {
    assert.doesNotMatch(sql, new RegExp(`'${row.exercise_key}'`));
  }
  const added = CLASSIFICATION_REGISTRY_V1.filter(
    (row) =>
      !(ORIGINAL_LIBRARY_IDS as readonly string[]).includes(row.exercise_key) &&
      row.exercise_key !== "dips",
  );
  assert.equal(added.length, 48);
  for (const row of added) {
    assert.match(sql, new RegExp(`'${row.exercise_key}'`));
  }
});
