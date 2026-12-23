import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

import i18n from "../src/i18n/index.ts";
import { profileSaveAllowed } from "../src/lib/profileLimits.ts";
import {
  addDay,
  addRoutine,
  defaultDayName,
  emptyRoutinesState,
  generateRoutineFromSplit,
  overlayRoutineRestSeconds,
  renameDay,
  reorderDays,
} from "../src/lib/routines/index.ts";
import {
  REST_SECONDS,
  restSecondsForExercise,
  restSecondsFromRoutineDay,
  shouldDismissActiveRest,
} from "../src/lib/workoutRunner.ts";
import { lift, workout } from "./fixtures.ts";

const root = path.resolve(import.meta.dirname, "..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

test("addDay uses an i18n Día N default instead of hardcoded Nuevo día", async () => {
  const crud = read("src/lib/routines/crud.ts");
  assert.doesNotMatch(crud, /name = "Nuevo día"/);
  assert.match(crud, /defaultDayName/);
  assert.match(crud, /t\("routines\.dayName"/);

  await i18n.changeLanguage("es");
  assert.equal(defaultDayName(4), "Día 4");
  let state = emptyRoutinesState();
  const seed = generateRoutineFromSplit({
    kind: "arnold",
    trainingDays: 3,
    sessionMinutes: 45,
    equipment: ["full_gym"],
  });
  state = addRoutine(state, seed, true);
  state = addDay(state, seed.id);
  assert.equal(state.routines[0]!.days.length, 4);
  assert.equal(state.routines[0]!.days[3]!.name, "Día 4");

  await i18n.changeLanguage("en");
  state = addDay(state, seed.id);
  assert.equal(state.routines[0]!.days[4]!.name, "Day 5");
});

test("renameDay and reorderDays work and the editor wires both", () => {
  let state = emptyRoutinesState();
  const seed = generateRoutineFromSplit({
    kind: "arnold",
    trainingDays: 3,
    sessionMinutes: 45,
    equipment: ["full_gym"],
  });
  state = addRoutine(state, seed, true);
  const first = state.routines[0]!.days[0]!;
  state = renameDay(state, seed.id, first.id, "  Pecho heavy  ");
  assert.equal(state.routines[0]!.days[0]!.name, "Pecho heavy");
  const blank = renameDay(state, seed.id, first.id, "   ");
  assert.equal(blank.routines[0]!.days[0]!.name, "Pecho heavy");

  state = addDay(state, seed.id, "Extra");
  state = reorderDays(state, seed.id, 3, 0);
  assert.equal(state.routines[0]!.days[0]!.name, "Extra");
  assert.equal(state.routines[0]!.days[0]!.day, 1);

  const editor = read("app/routines/[routineId].tsx");
  assert.match(editor, /reorderDays/);
  assert.match(editor, /routines\.renameDay/);
  assert.match(editor, /routines\.moveDayUp/);
  assert.match(editor, /routines\.moveDayDown/);
});

test("Profile Save allows blank age/weight/height and blocks invalid filled metrics", () => {
  assert.equal(
    profileSaveAllowed({ dirty: true, equipmentCount: 1, age: null, weight: null, height: null }),
    true,
    "onboarding never collects metrics — blank must still save name/goal/equipment",
  );
  assert.equal(
    profileSaveAllowed({ dirty: false, equipmentCount: 1, age: null, weight: null, height: null }),
    false,
  );
  assert.equal(
    profileSaveAllowed({ dirty: true, equipmentCount: 0, age: null, weight: null, height: null }),
    false,
  );
  assert.equal(
    profileSaveAllowed({ dirty: true, equipmentCount: 1, age: 28, weight: 75, height: 175 }),
    true,
  );
  assert.equal(
    profileSaveAllowed({ dirty: true, equipmentCount: 1, age: 9, weight: null, height: null }),
    false,
    "a filled out-of-range age still blocks save",
  );

  const profile = read("app/(tabs)/profile.tsx");
  assert.match(profile, /profileSaveAllowed/);
  assert.match(profile, /disabled=\{!canSave\}/);
  assert.doesNotMatch(profile, /disabled=\{!dirty \|\| !metricsValid\}/);
  assert.match(profile, /profile\.metricsOptional/);
  assert.match(profile, /profile\.optional/);
});

test("hydrateBioState applies local prefs when profile is null; gate waits and has sign-out", () => {
  const bio = read("src/lib/bioProfile.ts");
  assert.match(bio, /export function hydrateBioState/);
  assert.match(bio, /if \(!input\.hasSession\) return \{ bio: null/);
  assert.match(bio, /input\.profile\?\.biological_sex/);
  assert.match(bio, /input\.prefs\.biologicalSex/);

  const provider = read("src/hooks/UserProfileProvider.tsx");
  assert.match(provider, /hydrateBioState/);
  assert.match(provider, /hydrated: !session \|\| hydratedFor === session\.userId/);
  assert.doesNotMatch(provider, /if \(!session \|\| !profile\)/);
  assert.match(provider, /profile\?\.equipment/);

  const gate = read("src/components/BioProfileGate.tsx");
  assert.match(gate, /if \(!hydrated \|\| isComplete\) return null/);
  assert.match(gate, /profile\.signOut/);
  assert.match(gate, /void signOut\(\)/);
  assert.match(esSignOut(), /Cerrar sesión/);
});

function esSignOut(): string {
  return read("src/i18n/es.ts");
}

test("custom-routine paywall surfaces StoreKit errors like PaywallScreen", () => {
  const custom = read("src/screens/CustomRoutinePaywallScreen.tsx");
  const main = read("src/screens/PaywallScreen.tsx");
  assert.match(main, /Alert\.alert\(t\("paywall\.errorTitle"\)/);
  assert.match(custom, /Alert\.alert\(t\("paywall\.errorTitle"\)/);
  assert.match(custom, /purchase_failed/);
  assert.match(custom, /restore_failed/);
  assert.match(custom, /paywall\.restoredTitle/);
  assert.match(custom, /paywall\.nothingTitle/);
  assert.equal(
    (custom.match(/Alert\.alert\(t\("paywall\.errorTitle"\)/g) ?? []).length >= 2,
    true,
    "purchase and restore failures both need an error alert",
  );
  const es = read("src/i18n/es.ts");
  assert.match(es, /errorTitle: "La compra falló"/);
});

test("rest timer uses exercise.restSeconds and dismisses when the toggle turns off", () => {
  assert.equal(restSecondsForExercise({ restSeconds: 60 }), 60);
  assert.equal(restSecondsForExercise({ restSeconds: 0 }), 0);
  assert.equal(restSecondsForExercise({ restSeconds: null }), REST_SECONDS);
  assert.equal(restSecondsForExercise(undefined), REST_SECONDS);
  assert.equal(shouldDismissActiveRest(true, true), false);
  assert.equal(shouldDismissActiveRest(false, true), true);
  assert.equal(shouldDismissActiveRest(false, false), false);

  const day = {
    exercises: [
      { name: "Barbell Bench Press", restSeconds: 45 },
      { name: "Barbell Row", restSeconds: 75 },
    ],
  };
  assert.equal(restSecondsFromRoutineDay("Barbell Bench Press", day, 0), 45);
  assert.equal(restSecondsFromRoutineDay("Unknown Lift", day), REST_SECONDS);

  const routine = generateRoutineFromSplit({
    kind: "arnold",
    trainingDays: 3,
    sessionMinutes: 45,
    equipment: ["full_gym"],
  });
  routine.days[0]!.exercises[0]!.restSeconds = 50;
  const pending = workout({
    status: "Pending",
    type: "Workout",
    exercises: routine.days[0]!.exercises.map((exercise, position) =>
      lift({
        id: `e${position}`,
        exercise_name: exercise.name,
        sets: exercise.sets,
        reps: Number.parseInt(exercise.reps, 10) || 8,
        target_muscles: [...exercise.target_muscles],
        position,
      }),
    ),
  });
  const overlaid = overlayRoutineRestSeconds(pending, routine);
  assert.equal(overlaid.exercises[0]!.restSeconds, 50);

  const player = read("src/components/session/WorkoutPlayer.tsx");
  assert.match(player, /restSecondsForExercise/);
  assert.match(player, /shouldDismissActiveRest/);
  const restTimer = read("src/components/session/RestTimer.tsx");
  assert.match(restTimer, /seconds\?:/);
  assert.match(restTimer, /shouldDismissActiveRest/);
  const board = read("src/hooks/TodayBoardProvider.tsx");
  assert.match(board, /overlayRoutineRestSeconds/);
  assert.match(board, /startRest: \(seconds\?: number\) => void/);
});
