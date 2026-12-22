import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

import {
  CLASSIFICATION_VERSION,
  CUSTOM_PRIMARY_MUSCLES,
  eventsFromWorkouts,
  isCompletedVolumeSet,
  liveSets,
  muscleCredits,
  PRIMARY_CREDIT,
  resolveIdentity,
  volumeInWindow,
} from "../src/lib/muscleIntelligence/index.ts";
import {
  addExercise,
  addRoutine,
  emptyRoutinesState,
  generateRoutineFromSplit,
  parseExerciseDraft,
  routineToWorkoutDraft,
} from "../src/lib/routines/index.ts";
import { stimulusPatches } from "../src/lib/stimulus.ts";
import { lift, workout } from "./fixtures.ts";

const root = path.resolve(import.meta.dirname, "..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

test("custom name with chosen primaryMuscle earns chest credit; catalog stays stamped", () => {
  const custom = resolveIdentity({
    name: "Landmine Twist Press",
    primaryMuscle: "chest",
  });
  assert.equal(custom.classified, true);
  assert.equal(custom.primary, "chest");
  assert.equal(custom.laterality, "bilateral");
  assert.equal(custom.load_convention, "total");
  assert.equal(custom.classification_version, "muscle-class-1.0.0");
  assert.match(custom.exercise_key, /^custom:/);
  const credits = muscleCredits(3, custom);
  assert.equal(credits.length, 1);
  assert.equal(credits[0]?.muscle, "chest");
  assert.equal(credits[0]?.role, "primary");
  assert.equal(credits[0]?.units, 3 * PRIMARY_CREDIT);

  const alias = resolveIdentity({
    name: "Mystery Band Thing",
    muscleGroup: "glutes",
  });
  assert.equal(alias.primary, "glutes");
  assert.equal(muscleCredits(1, alias)[0]?.units, PRIMARY_CREDIT);

  const unknown = resolveIdentity({ name: "Mystery Band Thing" });
  assert.equal(unknown.classified, false);
  assert.equal(unknown.primary, null);
  assert.equal(muscleCredits(3, unknown).length, 0);

  const leftover = resolveIdentity({
    name: "Invented twist",
    storedMuscles: ["chest", "triceps"],
  });
  assert.equal(leftover.classified, false);
  assert.equal(leftover.primary, null);

  const bench = resolveIdentity({
    name: "Barbell Bench Press",
    primaryMuscle: "glutes",
    storedMuscles: ["glutes"],
  });
  assert.equal(bench.primary, "chest");
  assert.equal(bench.classified, true);
});

test("single stored picker muscle recovers a custom snapshot from target_muscles", () => {
  const recovered = resolveIdentity({
    name: "Landmine Twist Press",
    storedMuscles: ["hamstrings"],
  });
  assert.equal(recovered.primary, "hamstrings");
  assert.equal(recovered.classified, true);
});

test("picker covers the 11 canonical Muscle Intelligence groups", () => {
  assert.deepEqual([...CUSTOM_PRIMARY_MUSCLES], [
    "chest",
    "back",
    "lats",
    "shoulders",
    "biceps",
    "triceps",
    "quads",
    "hamstrings",
    "glutes",
    "calves",
    "core",
  ]);
  const sheet = read("src/components/routines/ExerciseEditorSheet.tsx");
  assert.match(sheet, /CUSTOM_PRIMARY_MUSCLES/);
  assert.match(sheet, /exercise-primary-muscle-picker/);
  assert.match(sheet, /routines\.primaryMuscle/);
  assert.match(sheet, /isKnownCatalogName/);
  const es = read("src/i18n/es.ts");
  assert.match(es, /primaryMuscle: "Músculo principal"/);
  assert.match(es, /primaryMuscleHint: "Elige el grupo que más trabaja este ejercicio\."/);
  assert.equal(CLASSIFICATION_VERSION, "muscle-class-1.0.0");
});

test("parseExerciseDraft persists primaryMuscle on a custom lift and not on catalog", () => {
  const custom = parseExerciseDraft({
    name: "Landmine Twist Press",
    sets: "3",
    reps: "10",
    restSeconds: "90",
    rpe: "",
    weightKg: "20",
    target_muscles: [],
    primaryMuscle: "chest",
  });
  assert.equal(custom.ok, true);
  if (!custom.ok) return;
  assert.equal(custom.values.primaryMuscle, "chest");
  assert.deepEqual(custom.values.target_muscles, ["chest"]);

  const catalog = parseExerciseDraft({
    name: "Barbell Bench Press",
    sets: "3",
    reps: "8",
    restSeconds: "90",
    rpe: "",
    weightKg: "60",
    target_muscles: [],
    primaryMuscle: "glutes",
  });
  assert.equal(catalog.ok, true);
  if (!catalog.ok) return;
  assert.equal(catalog.values.primaryMuscle, undefined);
  assert.deepEqual(catalog.values.target_muscles, ["chest", "triceps", "shoulders"]);
});

test("custom primary survives routine save and workout draft, and paints the body map", () => {
  let state = emptyRoutinesState();
  const seed = generateRoutineFromSplit({
    kind: "arnold",
    trainingDays: 3,
    sessionMinutes: 45,
    equipment: ["full_gym"],
  });
  state = addRoutine(state, seed, true);
  const parsed = parseExerciseDraft({
    name: "Landmine Twist Press",
    sets: "3",
    reps: "8",
    restSeconds: "90",
    rpe: "",
    weightKg: "30",
    target_muscles: [],
    primaryMuscle: "chest",
  });
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  state = addExercise(state, seed.id, seed.days[0]!.id, parsed.values);
  const stored = state.routines[0]!.days[0]!.exercises.find(
    (exercise) => exercise.name === "Landmine Twist Press",
  );
  assert.equal(stored?.primaryMuscle, "chest");
  assert.deepEqual(stored?.target_muscles, ["chest"]);

  const draft = routineToWorkoutDraft(state.routines[0]!.days[0]!);
  const row = draft.exercises.find((exercise) => exercise.exercise_name === "Landmine Twist Press");
  assert.equal(row?.primaryMuscle, "chest");
  assert.deepEqual(row?.target_muscles, ["chest"]);

  const session = workout({
    id: "w-custom-primary",
    status: "Completed",
    type: "Workout",
    exercises: [
      lift({
        id: "ex-landmine",
        workout_id: "w-custom-primary",
        exercise_name: "Landmine Twist Press",
        sets: 3,
        reps: 8,
        weight_used: 30,
        target_muscles: ["chest"],
        primaryMuscle: "chest",
      }),
    ],
  });
  const patches = stimulusPatches(
    [
      {
        id: "m-chest",
        user_id: "u1",
        muscle_group: "chest",
        fatigue_level: 0,
        growth_level: 1,
        last_updated: "2026-12-22T15:00:00.000Z",
      },
    ],
    session,
    [
      { workout_exercise_id: "ex-landmine", reps: 8, weight_kg: 30, set_type: "working" },
      { workout_exercise_id: "ex-landmine", reps: 8, weight_kg: 30, set_type: "working" },
      { workout_exercise_id: "ex-landmine", reps: 8, weight_kg: 30, set_type: "working" },
    ],
  );
  const chest = patches.find((row) => row.muscle_group === "chest");
  assert.ok(chest, "chest was not painted");
  assert.ok((chest?.fatigue_level ?? 0) > 0, "chest fatigue stayed 0");
});

test("logged custom sets with a pinned primary count as completed MI volume", () => {
  const stamp = "2026-12-22T15:00:00.000Z";
  const session = workout({
    id: "w-vol",
    user_id: "exam-mi",
    status: "Completed",
    date: "2026-12-22",
    created_at: stamp,
    type: "Workout",
    exercises: [
      lift({
        id: "ex-landmine",
        workout_id: "w-vol",
        exercise_name: "Landmine Twist Press",
        sets: 3,
        reps: 8,
        weight_used: 30,
        target_muscles: ["chest"],
        primaryMuscle: "chest",
      }),
    ],
  });
  const events = eventsFromWorkouts(
    [session],
    [
      {
        id: "s1",
        user_id: "exam-mi",
        workout_id: "w-vol",
        workout_exercise_id: "ex-landmine",
        set_index: 1,
        reps: 8,
        weight_kg: 30,
        rir: 2,
        side: null,
        created_at: stamp,
        set_type: "working",
        source: "player",
        confirmation_state: "confirmed",
        confirmed_at: stamp,
        confirmed_by: "player",
        value_origin: "typed",
        load_convention: "total",
        assistance_kg: null,
        updated_at: stamp,
      },
    ],
    { userId: "exam-mi", timezone: "America/Bogota" },
  );
  const volume = liveSets(events).filter(isCompletedVolumeSet);
  assert.equal(volume.length, 1);
  assert.equal(volume[0]?.payload.primary_muscle, "chest");
  const rows = volumeInWindow(events, "2026-12-21", "2026-12-22", "intermediate");
  const chest = rows.find((row) => row.muscle_group === "chest");
  assert.ok((chest?.effective_sets ?? 0) > 0, "custom chest volume stayed 0");
});
