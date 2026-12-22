import assert from "node:assert/strict";
import { test } from "node:test";

import i18n from "../src/i18n/index.ts";
import { MUSCLE_GROUPS } from "../src/lib/muscles.ts";
import {
  SPLIT_OPTIONS,
  addDay,
  addExercise,
  addRoutine,
  defaultDayName,
  clampTrainingDays,
  deleteRoutine,
  duplicateRoutine,
  emptyRoutinesState,
  generateRoutineFromSplit,
  getActiveRoutine,
  onPremiumDowngrade,
  parseRoutinesState,
  shouldApplyPremiumDowngrade,
  preferredFacingForMuscles,
  removeExercise,
  renameDay,
  renameRoutine,
  reorderDays,
  reorderExercises,
  replaceActiveTemplateRoutine,
  routineAccess,
  routineDayMuscleGroups,
  routineToWorkoutDraft,
  setActiveRoutine,
  splitDayBlueprints,
  splitDayLabel,
  type CustomRoutine,
} from "../src/lib/routines/index.ts";
import { CUSTOM_ROUTINE_MOMENT } from "../src/lib/routines/gating.ts";
import { shouldApplyActiveRoutineToday } from "../src/lib/routines/applyToday.ts";
import { mergeRoutinesNewestWins } from "../src/lib/routines/merge.ts";
import { isPaywallMoment } from "../src/lib/paywallMoments.ts";

test("split options cover Pedro's Premium templates", () => {
  const kinds = SPLIT_OPTIONS.map((row) => row.kind).sort();
  assert.deepEqual(kinds, ["arnold", "bro", "full_body", "phul", "ppl_3", "ppl_6", "upper_lower"].sort());
  assert.deepEqual(SPLIT_OPTIONS.find((row) => row.kind === "full_body")?.dayChoices, [2, 3]);
  assert.equal(clampTrainingDays("full_body", 2), 2);
  assert.equal(clampTrainingDays("full_body", 5), 3);
  assert.equal(clampTrainingDays("ppl_6", 6), 6);
});

test("every SPLIT_OPTIONS row has level, sessionMinutes, and weekDays matching defaultDays", () => {
  for (const row of SPLIT_OPTIONS) {
    assert.ok(row.level, `${row.kind} level`);
    assert.ok(row.sessionMinutes > 0, `${row.kind} sessionMinutes`);
    assert.equal(row.weekDays.length, row.defaultDays, `${row.kind} weekDays`);
  }
});

test("Arnold day 1 balances push and pull lifts with English workout names", async () => {
  await i18n.changeLanguage("es");
  const routine = generateRoutineFromSplit({
    kind: "arnold",
    trainingDays: 3,
    sessionMinutes: 45,
    equipment: ["full_gym"],
  });
  const day1 = routine.days[0]!;
  // Day labels follow UI locale; lift names stay English (Pedro).
  assert.equal(day1.name, "Pecho + espalda");
  assert.equal(splitDayLabel("arnold", "shoulders_arms"), "Hombros + brazos");
  const names = day1.exercises.map((exercise) => exercise.name).join(" ");
  assert.match(names, /Bench Press|Cable Fly|Push-Up|Overhead Press/);
  assert.match(names, /Row|Pull-Up|Pulldown/);
  assert.match(day1.focus, /Pecho/);
  await i18n.changeLanguage("en");
  assert.equal(splitDayLabel("arnold", "chest_back"), "Chest + Back");
});

test("generateRoutineFromSplit maps every lift to the 12 muscle ids", () => {
  for (const option of SPLIT_OPTIONS) {
    const routine = generateRoutineFromSplit({
      kind: option.kind,
      trainingDays: option.defaultDays,
      sessionMinutes: 45,
      equipment: ["dumbbells"],
    });
    assert.equal(routine.days.length, option.defaultDays, option.kind);
    for (const day of routine.days) {
      assert.ok(day.exercises.length >= 3, `${option.kind} ${day.name}`);
      for (const exercise of day.exercises) {
        assert.ok(exercise.target_muscles.length > 0, exercise.name);
        for (const muscle of exercise.target_muscles) {
          assert.ok((MUSCLE_GROUPS as readonly string[]).includes(muscle), muscle);
        }
      }
      assert.ok(routineDayMuscleGroups(day).length > 0);
    }
  }
});

test("full gym may include barbell lifts; dumbbells alone must not", () => {
  const dumbbell = generateRoutineFromSplit({
    kind: "ppl_3",
    trainingDays: 3,
    sessionMinutes: 60,
    equipment: ["dumbbells"],
  });
  const gym = generateRoutineFromSplit({
    kind: "ppl_3",
    trainingDays: 3,
    sessionMinutes: 60,
    equipment: ["full_gym"],
  });
  const namesDb = dumbbell.days.flatMap((day) => day.exercises.map((exercise) => exercise.name));
  assert.ok(!namesDb.includes("Barbell Bench Press"));
  assert.ok(!namesDb.includes("Back Squat"));
  assert.ok(!namesDb.includes("Overhead Press"));
  assert.ok(namesDb.some((name) => /Dumbbell|Goblet|Push-Up|Pull-Up|Bodyweight/.test(name)));
  assert.ok(gym.days.some((day) => day.exercises.length > 0));
});

test("routine CRUD: rename, duplicate, delete, reorder, exercises", () => {
  let state = emptyRoutinesState();
  const seed = generateRoutineFromSplit({
    kind: "arnold",
    trainingDays: 3,
    sessionMinutes: 40,
    equipment: ["full_gym"],
  });
  state = addRoutine(state, seed, true);
  assert.equal(getActiveRoutine(state)?.id, seed.id);

  state = renameRoutine(state, seed.id, "Arnold de Ana");
  assert.equal(state.routines[0]?.name, "Arnold de Ana");

  state = duplicateRoutine(state, seed.id);
  assert.equal(state.routines.length, 2);
  assert.ok(state.routines[1]?.name.includes("copia"));

  const dayId = state.routines[0]!.days[0]!.id;
  state = addExercise(state, seed.id, dayId, {
    name: "Face Pull",
    sets: 3,
    reps: "12-15",
    restSeconds: 60,
    rpe: 7,
    weightKg: null,
    target_muscles: ["shoulders", "back"],
  });
  assert.ok(state.routines[0]!.days[0]!.exercises.some((exercise) => exercise.name === "Face Pull"));

  state = reorderExercises(state, seed.id, dayId, 0, 1);
  state = removeExercise(state, seed.id, dayId, state.routines[0]!.days[0]!.exercises[0]!.id);

  state = addDay(state, seed.id, "Extra");
  assert.equal(state.routines[0]!.days.length, 4);
  state = reorderDays(state, seed.id, 3, 0);
  assert.equal(state.routines[0]!.days[0]!.name, "Extra");
  assert.equal(state.routines[0]!.days[0]!.day, 1);

  const extraId = state.routines[0]!.days[0]!.id;
  state = renameDay(state, seed.id, extraId, "Día extra");
  assert.equal(state.routines[0]!.days[0]!.name, "Día extra");
  assert.notEqual(defaultDayName(4), "Nuevo día");

  state = deleteRoutine(state, seed.id);
  assert.equal(state.activeRoutineId, null);
  assert.equal(state.routines.length, 1);
});

test("active selection and downgrade clear Today drive", () => {
  let state = emptyRoutinesState();
  const a = generateRoutineFromSplit({ kind: "bro", trainingDays: 5, sessionMinutes: 45, equipment: ["full_gym"] });
  const b = generateRoutineFromSplit({ kind: "phul", trainingDays: 4, sessionMinutes: 45, equipment: ["full_gym"] });
  state = addRoutine(state, a, true);
  state = addRoutine(state, b, false);
  state = setActiveRoutine(state, b.id);
  assert.equal(state.activeRoutineId, b.id);
  state = onPremiumDowngrade(state);
  assert.equal(state.activeRoutineId, null);
  assert.equal(state.routines.length, 2);
  assert.equal(routineAccess(false).canDriveToday, false);
  assert.equal(routineAccess(true).canEdit, true);
  assert.equal(
    shouldApplyPremiumDowngrade({
      isPremium: false,
      isLoading: true,
      activeRoutineId: b.id,
    }),
    false,
    "cold start must not wipe the active routine while RevenueCat is loading",
  );
  assert.equal(
    shouldApplyPremiumDowngrade({
      isPremium: false,
      isLoading: false,
      fetchFailed: true,
      activeRoutineId: b.id,
    }),
    false,
  );
  assert.equal(
    shouldApplyPremiumDowngrade({
      isPremium: false,
      isLoading: false,
      activeRoutineId: b.id,
    }),
    true,
  );
});

test("routine day converts to a WorkoutDraft for Today", () => {
  const routine = generateRoutineFromSplit({
    kind: "upper_lower",
    trainingDays: 4,
    sessionMinutes: 50,
    equipment: ["full_gym"],
  });
  const draft = routineToWorkoutDraft(routine.days[0]!);
  assert.equal(draft.type, "Workout");
  assert.equal(draft.status, "Pending");
  assert.ok(draft.exercises.length > 0);
  assert.ok(draft.exercises[0]!.target_muscles!.length > 0);
});

test("parseRoutinesState rejects garbage and keeps sync shape", () => {
  assert.deepEqual(parseRoutinesState(null), emptyRoutinesState());
  const routine = generateRoutineFromSplit({
    kind: "full_body",
    trainingDays: 2,
    sessionMinutes: 30,
    equipment: ["bodyweight"],
  });
  const parsed = parseRoutinesState({
    version: 1,
    routines: [routine],
    activeRoutineId: routine.id,
  });
  assert.equal(parsed.routines.length, 1);
  assert.equal(parsed.activeRoutineId, routine.id);
});

test("custom_routine is a paywall moment", () => {
  assert.equal(CUSTOM_ROUTINE_MOMENT, "custom_routine");
  assert.equal(isPaywallMoment("custom_routine"), true);
});

test("switching active mid-week only swaps the active id", () => {
  const first = generateRoutineFromSplit({ kind: "ppl_3", trainingDays: 3, sessionMinutes: 45, equipment: ["full_gym"] });
  const second = generateRoutineFromSplit({ kind: "arnold", trainingDays: 3, sessionMinutes: 45, equipment: ["full_gym"] });
  let state = addRoutine(emptyRoutinesState(), first, true);
  state = addRoutine(state, second, false);
  const before = structuredClone(state.routines);
  state = setActiveRoutine(state, second.id);
  assert.equal(state.activeRoutineId, second.id);
  assert.deepEqual(
    state.routines.map((routine: CustomRoutine) => routine.id),
    before.map((routine: CustomRoutine) => routine.id),
  );
});

test("activating a new split replaces prior template routines but keeps customs", () => {
  const custom: CustomRoutine = {
    id: "custom-1",
    name: "Mi rutina",
    splitKind: "custom",
    source: "custom",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    days: [{ id: "d1", day: 1, name: "Día 1", focus: "", exercises: [] }],
  };
  const phul = generateRoutineFromSplit({
    kind: "phul",
    trainingDays: 4,
    sessionMinutes: 55,
    equipment: ["full_gym"],
  });
  const arnold = generateRoutineFromSplit({
    kind: "arnold",
    trainingDays: 3,
    sessionMinutes: 45,
    equipment: ["full_gym"],
  });
  let state = addRoutine(emptyRoutinesState(), custom, false);
  state = addRoutine(state, phul, true);
  assert.equal(state.routines.length, 2);
  state = replaceActiveTemplateRoutine(state, arnold);
  assert.equal(state.activeRoutineId, arnold.id);
  assert.equal(state.routines.length, 2);
  assert.ok(state.routines.some((routine) => routine.id === custom.id));
  assert.ok(state.routines.some((routine) => routine.id === arnold.id));
  assert.ok(!state.routines.some((routine) => routine.id === phul.id));
  assert.deepEqual(
    getActiveRoutine(state)!.days.map((day) => day.name),
    arnold.days.map((day) => day.name),
  );
});

test("generate without activate still appends a template", () => {
  const first = generateRoutineFromSplit({
    kind: "bro",
    trainingDays: 5,
    sessionMinutes: 50,
    equipment: ["full_gym"],
  });
  const second = generateRoutineFromSplit({
    kind: "phul",
    trainingDays: 4,
    sessionMinutes: 55,
    equipment: ["full_gym"],
  });
  let state = addRoutine(emptyRoutinesState(), first, true);
  state = addRoutine(state, second, false);
  assert.equal(state.routines.length, 2);
  assert.equal(state.activeRoutineId, first.id);
});

test("mid-day apply only when the session has not started", () => {
  assert.equal(shouldApplyActiveRoutineToday({ sessionStarted: false, todayStatus: "Pending" }), true);
  assert.equal(shouldApplyActiveRoutineToday({ sessionStarted: false, todayStatus: "none" }), true);
  assert.equal(shouldApplyActiveRoutineToday({ sessionStarted: true, todayStatus: "Pending" }), false);
  assert.equal(shouldApplyActiveRoutineToday({ sessionStarted: false, todayStatus: "Completed" }), false);
  assert.equal(
    shouldApplyActiveRoutineToday({ sessionStarted: false, todayStatus: "Pending", locked: true }),
    false,
  );
});

test("splitDayBlueprints expose day ids and muscles for the carousel", () => {
  const arnold = splitDayBlueprints("arnold");
  assert.equal(arnold.length, 3);
  assert.equal(arnold[0]!.id, "chest_back");
  assert.ok(arnold[0]!.muscles.includes("chest"));
  assert.equal(preferredFacingForMuscles(["back", "lats"]), "back");
  assert.equal(preferredFacingForMuscles(["chest", "shoulders"]), "front");
});

test("mergeRoutinesNewestWins keeps the newer edit", () => {
  const older = generateRoutineFromSplit({
    kind: "full_body",
    trainingDays: 3,
    sessionMinutes: 45,
    equipment: ["full_gym"],
    now: new Date("2026-01-01T00:00:00.000Z"),
  });
  const newer = {
    ...older,
    name: "Edited",
    updatedAt: "2026-06-01T00:00:00.000Z",
  };
  const local = { version: 1 as const, routines: [older], activeRoutineId: older.id };
  const remote = { version: 1 as const, routines: [newer], activeRoutineId: null };
  const merged = mergeRoutinesNewestWins(local, remote, {
    localPrefsAt: "2026-01-01T00:00:00.000Z",
    remotePrefsAt: "2026-06-01T00:00:00.000Z",
  });
  assert.equal(merged.routines[0]!.name, "Edited");
  assert.equal(merged.activeRoutineId, null);
});
