import assert from "node:assert/strict";
import { test } from "node:test";

import i18n from "../src/i18n/index.ts";
import {
  addExercise,
  addRoutine,
  emptyRoutinesState,
  findLibraryLift,
  generateRoutineFromSplit,
  libraryLiftName,
  parseExerciseDraft,
  updateExercise,
} from "../src/lib/routines/index.ts";

test("custom AGREGAR EJERCICIO save does not require Biblioteca muscles", () => {
  const parsed = parseExerciseDraft({
    name: "Press militar Máquina",
    sets: "3",
    reps: "8-12",
    restSeconds: "90",
    rpe: "",
    weightKg: "40",
    target_muscles: [],
  });
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.equal(parsed.values.name, "Press militar Máquina");
  assert.equal(parsed.values.sets, 3);
  assert.equal(parsed.values.reps, "8-12");
  assert.equal(parsed.values.restSeconds, 90);
  assert.equal(parsed.values.rpe, null);
  assert.equal(parsed.values.weightKg, 40);
  assert.deepEqual(parsed.values.target_muscles, []);
});

test("blank RPE is optional; out-of-range RPE like 20 fails with a Spanish key", async () => {
  const blank = parseExerciseDraft({
    name: "Bench Press",
    sets: "3",
    reps: "8-12",
    restSeconds: "90",
    rpe: "   ",
    weightKg: "20",
    target_muscles: [],
  });
  assert.equal(blank.ok, true);
  if (blank.ok) assert.equal(blank.values.rpe, null);

  const tooHigh = parseExerciseDraft({
    name: "Bench Press",
    sets: "3",
    reps: "8-12",
    restSeconds: "90",
    rpe: "20",
    weightKg: "20",
    target_muscles: [],
  });
  assert.equal(tooHigh.ok, false);
  if (tooHigh.ok) return;
  assert.equal(tooHigh.errors[0]?.field, "rpe");
  assert.equal(tooHigh.errors[0]?.messageKey, "routines.err.rpeRange");

  await i18n.changeLanguage("es");
  assert.equal(i18n.t("routines.err.rpeRange"), "El RPE debe estar entre 1 y 10, o déjalo vacío.");
  assert.equal(i18n.t("routines.rpePlaceholder"), "Opcional (1-10)");
  await i18n.changeLanguage("en");
});

test("RPE 1 and 10 are valid; 0 and 10.5 are not", () => {
  const fields = {
    name: "Cable Fly",
    sets: "3",
    reps: "12",
    restSeconds: "60",
    weightKg: "",
    target_muscles: [] as string[],
  };
  const low = parseExerciseDraft({ ...fields, rpe: "1" });
  const high = parseExerciseDraft({ ...fields, rpe: "10" });
  const zero = parseExerciseDraft({ ...fields, rpe: "0" });
  const over = parseExerciseDraft({ ...fields, rpe: "10.5" });
  const comma = parseExerciseDraft({ ...fields, rpe: "7,5" });
  assert.equal(low.ok, true);
  assert.equal(high.ok, true);
  assert.equal(zero.ok, false);
  assert.equal(over.ok, false);
  assert.equal(comma.ok, true);
  if (comma.ok) assert.equal(comma.values.rpe, 7.5);
});

test("empty name fails with inline error instead of a silent no-op", async () => {
  const parsed = parseExerciseDraft({
    name: "  ",
    sets: "3",
    reps: "8-12",
    restSeconds: "90",
    rpe: "",
    weightKg: "",
    target_muscles: [],
  });
  assert.equal(parsed.ok, false);
  if (parsed.ok) return;
  assert.equal(parsed.errors[0]?.field, "name");
  await i18n.changeLanguage("es");
  assert.equal(i18n.t("routines.err.nameRequired"), "Escribe un nombre para este ejercicio.");
  await i18n.changeLanguage("en");
});

test("Biblioteca pick infers muscles from the English lift name when chips were not copied", () => {
  const lift = findLibraryLift("barbell_bench_press");
  assert.ok(lift);
  const parsed = parseExerciseDraft({
    name: libraryLiftName(lift!),
    sets: String(lift!.defaultSets),
    reps: lift!.defaultReps,
    restSeconds: "90",
    rpe: "8",
    weightKg: "60",
    target_muscles: [],
  });
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.equal(parsed.values.name, "Barbell Bench Press");
  assert.deepEqual(parsed.values.target_muscles, ["chest", "triceps", "shoulders"]);
  assert.equal(parsed.values.rpe, 8);
});

test("library pick and custom Guardar both persist onto the routine day", () => {
  let state = emptyRoutinesState();
  const seed = generateRoutineFromSplit({
    kind: "arnold",
    trainingDays: 3,
    sessionMinutes: 40,
    equipment: ["full_gym"],
  });
  state = addRoutine(state, seed, true);
  const dayId = state.routines[0]!.days[0]!.id;
  const before = state.routines[0]!.days[0]!.exercises.length;

  const fromLibrary = parseExerciseDraft({
    name: "Lateral Raise",
    sets: "3",
    reps: "12-15",
    restSeconds: "60",
    rpe: "7",
    weightKg: "10",
    target_muscles: ["shoulders"],
  });
  assert.equal(fromLibrary.ok, true);
  if (!fromLibrary.ok) return;
  state = addExercise(state, seed.id, dayId, fromLibrary.values);

  const custom = parseExerciseDraft({
    name: "Press militar Máquina",
    sets: "3",
    reps: "8-12",
    restSeconds: "90",
    rpe: "",
    weightKg: "40",
    target_muscles: [],
  });
  assert.equal(custom.ok, true);
  if (!custom.ok) return;
  state = addExercise(state, seed.id, dayId, custom.values);

  const exercises = state.routines[0]!.days[0]!.exercises;
  assert.equal(exercises.length, before + 2);
  const lateral = exercises.find((exercise) => exercise.name === "Lateral Raise");
  const machine = exercises.find((exercise) => exercise.name === "Press militar Máquina");
  assert.ok(lateral);
  assert.deepEqual(lateral!.target_muscles, ["shoulders"]);
  assert.equal(lateral!.rpe, 7);
  assert.ok(machine);
  assert.equal(machine!.sets, 3);
  assert.equal(machine!.weightKg, 40);
  assert.equal(machine!.rpe, null);

  const edited = updateExercise(state, seed.id, dayId, machine!.id, { rpe: 8 });
  assert.equal(
    edited.routines[0]!.days[0]!.exercises.find((exercise) => exercise.id === machine!.id)?.rpe,
    8,
  );
});

test("invalid sets and negative weight surface field errors", () => {
  const parsed = parseExerciseDraft({
    name: "Push-Up",
    sets: "0",
    reps: "10",
    restSeconds: "45",
    rpe: "",
    weightKg: "-5",
    target_muscles: [],
  });
  assert.equal(parsed.ok, false);
  if (parsed.ok) return;
  const fields = parsed.errors.map((error) => error.field).sort();
  assert.deepEqual(fields, ["sets", "weightKg"]);
});
