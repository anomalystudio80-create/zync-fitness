import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { lift, workout } from "./fixtures.ts";
import i18n from "../src/i18n/index.ts";
import es from "../src/i18n/es.ts";
import {
  addExercise,
  addRoutine,
  customSessionTitle,
  emptyRoutinesState,
  generateRoutineFromSplit,
  pendingMatchesRoutineDay,
  pendingWorkoutNeedsRoutineSync,
  replaceRoutine,
  routineDayForPendingSync,
  routineDraftFingerprint,
  routineSyncStamp,
  routineToWorkoutDraft,
  shouldApplyActiveRoutineToday,
} from "../src/lib/routines/index.ts";
import { isWorkoutLocked } from "../src/lib/muscleIntelligence/writeProtocol.ts";
import { DEMO_USER_ID, mockBackend } from "../src/services/mockBackend.ts";

const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

function pendingFromDay(day: { name: string; exercises: { name: string; sets: number; reps: string }[] }) {
  return workout({
    id: "pending-stale",
    status: "Pending",
    date: "2026-12-22",
    exercises: day.exercises.map((exercise, position) =>
      lift({
        id: `p-${position}`,
        exercise_name: exercise.name,
        sets: exercise.sets,
        reps: Number.parseInt(exercise.reps, 10) || 8,
        position,
      }),
    ),
  });
}

test("Pedro: saving an edited Arnold day marks the stale pre-workout pending out of sync", async () => {
  await i18n.changeLanguage("es");
  const arnold = generateRoutineFromSplit({
    kind: "arnold",
    trainingDays: 3,
    sessionMinutes: 45,
    equipment: ["full_gym"],
  });
  assert.equal(arnold.days[0]!.name, "Pecho + espalda");
  const originalDay = arnold.days[0]!;
  const stale = pendingFromDay({
    name: "Empuje",
    exercises: [
      { name: "Barbell Bench Press", sets: 4, reps: "6" },
      { name: "Barbell Row", sets: 4, reps: "6" },
      { name: "Pull-Up", sets: 3, reps: "8" },
      { name: "Cable Fly", sets: 3, reps: "12" },
    ],
  });

  assert.equal(pendingMatchesRoutineDay(stale, originalDay), false);
  assert.equal(
    pendingWorkoutNeedsRoutineSync({
      sessionStarted: false,
      todayStatus: stale.status,
      locked: isWorkoutLocked(stale),
      inSync: pendingMatchesRoutineDay(stale, originalDay),
    }),
    true,
  );

  let state = addRoutine(emptyRoutinesState(), arnold, true);
  const chest = state.routines[0]!.days[0]!;
  state = addExercise(state, arnold.id, chest.id, {
    name: "Face Pull",
    sets: 3,
    reps: "12-15",
    restSeconds: 60,
    rpe: 7,
    weightKg: null,
    target_muscles: ["shoulders", "back"],
  });
  const edited = state.routines[0]!;
  assert.notEqual(routineSyncStamp(arnold), routineSyncStamp(edited));
  assert.equal(pendingMatchesRoutineDay(stale, edited.days[0]!), false);
  assert.equal(customSessionTitle(stale, edited, 1, []), "Pecho + espalda");
  await i18n.changeLanguage("en");
});

test("pending that already matches the saved routine day does not need a rebuild", () => {
  const routine = generateRoutineFromSplit({
    kind: "arnold",
    trainingDays: 3,
    sessionMinutes: 45,
    equipment: ["full_gym"],
  });
  const day = routine.days[0]!;
  const draft = routineToWorkoutDraft(day, "2026-12-22");
  const pending = workout({
    status: "Pending",
    date: "2026-12-22",
    exercises: draft.exercises.map((exercise, position) =>
      lift({
        id: `ok-${position}`,
        exercise_name: exercise.exercise_name,
        sets: exercise.sets ?? 3,
        reps: exercise.reps ?? 8,
        target_muscles: exercise.target_muscles ?? [],
        position,
      }),
    ),
  });
  assert.equal(pendingMatchesRoutineDay(pending, day), true);
  assert.equal(
    pendingWorkoutNeedsRoutineSync({
      sessionStarted: false,
      todayStatus: "Pending",
      locked: false,
      inSync: true,
    }),
    false,
  );
});

test("Completed / locked / started pending is never rebuilt from a routine save", () => {
  const locked = workout({
    status: "Completed",
    locked_at: "2026-12-22T12:00:00.000Z",
    exercises: [lift({ exercise_name: "Barbell Bench Press" })],
  });
  assert.equal(isWorkoutLocked(locked), true);
  assert.equal(
    pendingWorkoutNeedsRoutineSync({
      sessionStarted: false,
      todayStatus: "Completed",
      locked: true,
      inSync: false,
    }),
    false,
  );
  assert.equal(
    pendingWorkoutNeedsRoutineSync({
      sessionStarted: true,
      todayStatus: "Pending",
      locked: false,
      inSync: false,
    }),
    false,
  );
  assert.equal(shouldApplyActiveRoutineToday({ sessionStarted: false, todayStatus: "Skipped" }), false);
});

test("replaceRoutine persists edits and always bumps updatedAt for Today sync", () => {
  const seed = generateRoutineFromSplit({
    kind: "ppl_3",
    trainingDays: 3,
    sessionMinutes: 45,
    equipment: ["full_gym"],
  });
  let state = addRoutine(emptyRoutinesState(), seed, true);
  const before = state.routines[0]!;
  const edited = {
    ...before,
    days: before.days.map((day, index) =>
      index === 0
        ? {
            ...day,
            exercises: [
              ...day.exercises,
              {
                id: "face-pull",
                name: "Face Pull",
                sets: 3,
                reps: "12-15",
                restSeconds: 60,
                rpe: 7,
                weightKg: null,
                target_muscles: ["shoulders" as const, "back" as const],
              },
            ],
          }
        : day,
    ),
  };
  const sameContent = routineDraftFingerprint(edited);
  state = replaceRoutine(state, edited, new Date("2026-12-22T18:00:00.000Z"));
  const saved = state.routines[0]!;
  assert.equal(saved.updatedAt, "2026-12-22T18:00:00.000Z");
  assert.ok(saved.days[0]!.exercises.some((exercise) => exercise.name === "Face Pull"));
  assert.equal(routineDraftFingerprint(saved), sameContent);
  assert.notEqual(routineSyncStamp(before), routineSyncStamp(saved));
});

test("set/rep edits on today's day are out of sync even when lift names match", () => {
  const routine = generateRoutineFromSplit({
    kind: "full_body",
    trainingDays: 3,
    sessionMinutes: 30,
    equipment: ["dumbbells"],
  });
  const day = routine.days[0]!;
  const pending = pendingFromDay(day);
  assert.equal(pendingMatchesRoutineDay(pending, day), true);
  const heavier = {
    ...day,
    exercises: day.exercises.map((exercise, index) =>
      index === 0 ? { ...exercise, sets: exercise.sets + 1 } : exercise,
    ),
  };
  assert.equal(pendingMatchesRoutineDay(pending, heavier), false);
});

test("routineDayForPendingSync keeps the matched day slot when the pending still fingerprints", () => {
  const routine = generateRoutineFromSplit({
    kind: "arnold",
    trainingDays: 3,
    sessionMinutes: 45,
    equipment: ["full_gym"],
  });
  const day2 = routine.days[1]!;
  const pending = pendingFromDay(day2);
  const chosen = routineDayForPendingSync(routine, pending, 1, []);
  assert.equal(chosen.day, 2);
  assert.equal(chosen.name, day2.name);
});

test("createWorkout replaces a Pending plan and leaves a Completed/locked row untouched", async () => {
  await mockBackend.reset();
  const on = "2099-12-22";
  const completed = await mockBackend.createWorkout(DEMO_USER_ID, {
    type: "Workout",
    date: on,
    status: "Completed",
    exercises: [{ exercise_name: "Back Squat", sets: 3, reps: 5, target_muscles: ["quads"] }],
  });
  const lockedAt = (await mockBackend.getWorkoutForDate(DEMO_USER_ID, on))?.locked_at;
  assert.ok(lockedAt);

  const pending = await mockBackend.createWorkout(DEMO_USER_ID, {
    type: "Workout",
    date: on,
    status: "Pending",
    exercises: [
      { exercise_name: "Incline Dumbbell Press", sets: 3, reps: 10, target_muscles: ["chest"] },
      { exercise_name: "Cable Fly", sets: 3, reps: 12, target_muscles: ["chest"] },
    ],
  });
  assert.equal(pending.status, "Pending");
  assert.equal(pending.exercises[0]?.exercise_name, "Incline Dumbbell Press");

  const stillCompleted = (await mockBackend.getWorkoutsInRange(DEMO_USER_ID, on, on)).find(
    (row) => row.id === completed.id,
  );
  assert.equal(stillCompleted?.status, "Completed");
  assert.equal(stillCompleted?.locked_at, lockedAt);
  assert.equal(stillCompleted?.exercises[0]?.exercise_name, "Back Squat");
});

test("Editar rutina has an explicit save CTA, dirty/saved copy, and Clash tracking", () => {
  const editor = read("app/routines/[routineId].tsx");
  const heading = read("src/components/ui/SectionHeading.tsx");
  const fonts = read("src/lib/fonts.ts");
  assert.match(editor, /routines\.saveChanges/);
  assert.match(editor, /routines\.savedChanges/);
  assert.match(editor, /testID="routine-save-bar"/);
  assert.match(editor, /testID="routine-saved-banner"/);
  assert.match(editor, /replaceRoutine/);
  assert.match(editor, /CLASH_TRACKING/);
  assert.match(heading, /CLASH_TRACKING\.display/);
  assert.match(fonts, /CLASH_TRACKING/);
  assert.equal(es.routines.saveChanges, "Guardar cambios");
  assert.equal(es.routines.savedChanges, "Rutina guardada");
  assert.doesNotMatch(heading, /letterSpacing:\s*-0\.9/);
});

test("pre-workout mascot has no rectangular clip seam and Clash headings keep word spacing", () => {
  const sheet = read("src/components/session/PreWorkoutSheet.tsx");
  assert.match(sheet, /testID="pre-workout-mascot"/);
  assert.match(sheet, /overflow:\s*"visible"/);
  assert.match(sheet, /backgroundColor:\s*"transparent"/);
  assert.match(sheet, /CLASH_TRACKING\.display/);
  assert.match(sheet, /CLASH_TRACKING\.headline/);
  assert.doesNotMatch(sheet, /letterSpacing:\s*-1/);
  assert.doesNotMatch(sheet, /letterSpacing:\s*-0\.5/);
  assert.match(sheet, /560/);
  assert.match(sheet, /747/);
});

test("TodayBoard resyncs on routine stamp, not routine id alone", () => {
  const board = read("src/hooks/TodayBoardProvider.tsx");
  assert.match(board, /routineSyncStamp/);
  assert.match(board, /pendingWorkoutNeedsRoutineSync/);
  assert.match(board, /pendingMatchesRoutineDay/);
  assert.match(board, /isWorkoutLocked/);
  assert.doesNotMatch(board, /lastAppliedRoutineId/);
});
