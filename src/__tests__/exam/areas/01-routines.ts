import {
  addDay,
  addExercise,
  addRoutine,
  defaultDayName,
  emptyRoutinesState,
  EXERCISE_LIBRARY,
  generateRoutineFromSplit,
  LIBRARY_MUSCLE_FILTERS,
  libraryForEquipment,
  libraryLiftName,
  matchingRoutineDay,
  parseExerciseDraft,
  renameDay,
  reorderDays,
  routineToWorkoutDraft,
  shouldApplyActiveRoutineToday,
  updateExercise,
} from "@/lib/routines";
import { CUSTOM_PRIMARY_MUSCLES } from "@/lib/muscleIntelligence";
import { previewRows } from "@/lib/preWorkout";
import { DEMO_USER_ID, mockBackend } from "@/services/mockBackend";
import { expect, fail, type ExamArea } from "../harness.ts";
import { excerpt, expectSrcNoMatch, readSrc } from "../source.ts";
import { lift, workout } from "../../../../tests/fixtures.ts";

const PR12 =
  "Open PR #12 (cursor/routine-preworkout-sync-428b) rebuilds Pending from id:updatedAt and stops the AI protocol title fallback.";

export const routinesArea: ExamArea = {
  id: "1",
  name: "Routines & Pre-workout Preview Sync",
  checks: [
    {
      id: "1.1",
      name: "Create Arnold split, edit sets/reps, save bumps updatedAt and draft lifts",
      run() {
        let state = emptyRoutinesState();
        const seed = generateRoutineFromSplit({
          kind: "arnold",
          trainingDays: 3,
          sessionMinutes: 45,
          equipment: ["full_gym"],
        });
        state = addRoutine(state, seed, true);
        const day = seed.days[0]!;
        expect(day.name.toLowerCase().includes("pecho") || day.name.toLowerCase().includes("chest"), `unexpected day 1 name: ${day.name}`);
        expect(day.exercises.length >= 4, "Arnold day 1 should have several lifts");

        const before = seed.updatedAt;
        const first = day.exercises[0]!;
        state = updateExercise(state, seed.id, day.id, first.id, { sets: 6, reps: "4-6" });
        const edited = state.routines[0]!;
        expect(edited.updatedAt !== before, "in-place edit must bump updatedAt");
        expect(edited.days[0]!.exercises[0]!.sets === 6, "sets patch did not persist");
        expect(edited.days[0]!.exercises[0]!.reps === "4-6", "reps patch did not persist");

        state = addExercise(state, seed.id, day.id, {
          name: "Face Pull",
          sets: 3,
          reps: "12-15",
          restSeconds: 60,
          rpe: 7,
          weightKg: null,
          target_muscles: ["shoulders", "back"],
        });
        const draft = routineToWorkoutDraft(state.routines[0]!.days[0]!);
        expect(draft.status === "Pending", "draft must be Pending");
        expect(
          draft.exercises.some((row) => row.exercise_name === "Face Pull"),
          "draft missing the added Face Pull",
        );
        expect(draft.exercises[0]!.sets === 6, "draft still has stale set count");
      },
    },
    {
      id: "1.2",
      name: "Pre-workout preview rows follow the Pending draft (ANTES DE EMPEZAR kicker exists)",
      run() {
        const es = readSrc("src/i18n/es.ts");
        expect(/kicker:\s*"Antes de empezar"/.test(es), "ES kicker is not 'Antes de empezar'");
        const rows = previewRows([
          { id: "a", exercise_name: "Barbell Bench Press", sets: 6, reps: 6, time_minutes: null, position: 0 },
          { id: "b", exercise_name: "Barbell Row", sets: 4, reps: 8, time_minutes: null, position: 1 },
        ]);
        expect(rows.length === 2, `previewRows length ${rows.length}`);
        expect(rows[0]!.name === "Barbell Bench Press" && rows[0]!.kind === "lift" && rows[0]!.sets === 6, "preview does not show edited bench");
      },
    },
    {
      id: "1.3",
      name: "Today rebuilds a still-Pending session after an in-place routine edit (id:updatedAt)",
      knownIssue: PR12,
      run() {
        const effect = excerpt(
          "src/hooks/TodayBoardProvider.tsx",
          /const lastAppliedRoutineStamp/,
          /const dismissFlexCard/,
        );
        expect(
          /lastAppliedRoutineStamp/.test(effect) && /routineSyncStamp/.test(effect),
          "TodayBoardProvider no longer stamps the last applied routine as id:updatedAt",
        );
        const stampsUpdatedAt =
          /updatedAt/.test(effect) ||
          /id:updatedAt/.test(effect) ||
          /routineSyncStamp/.test(effect) ||
          /lastAppliedKey/.test(effect) ||
          /lastAppliedStamp/.test(effect);
        expect(
          stampsUpdatedAt,
          "Today only remembers lastAppliedRoutineId === routine.id. In-place edits keep the same id, so a stale Pending row (and ANTES DE EMPEZAR) is never replaced.",
        );
      },
    },
    {
      id: "1.4",
      name: "Set/rep-only edits are visible to the Today fingerprint (not names-only)",
      knownIssue: PR12,
      run() {
        const routine = generateRoutineFromSplit({
          kind: "arnold",
          trainingDays: 3,
          sessionMinutes: 45,
          equipment: ["full_gym"],
        });
        const day = routine.days[0]!;
        const pending = workout({
          status: "Pending",
          type: "Workout",
          exercises: day.exercises.map((exercise, position) =>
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
        expect(matchingRoutineDay(pending, routine)?.id === day.id, "fresh draft should match the routine day");

        const heavier = {
          ...routine,
          days: routine.days.map((row) =>
            row.id === day.id
              ? {
                  ...row,
                  exercises: row.exercises.map((exercise, index) =>
                    index === 0 ? { ...exercise, sets: exercise.sets + 2, reps: "4-6" } : exercise,
                  ),
                }
              : row,
          ),
        };
        const stillMatches = matchingRoutineDay(pending, heavier);
        expect(
          stillMatches == null,
          "matchingRoutineDay fingerprints sorted lift names only, so a sets/reps edit still looks like the same day and Today skips the rebuild.",
        );
      },
    },
    {
      id: "1.5",
      name: "Custom-routine title does not fall through to the AI protocol day name",
      knownIssue: PR12,
      run() {
        const fn = excerpt(
          "app/(tabs)/index.tsx",
          /const workoutName = /,
          /const shownSession/,
        );
        const customThenProtocol =
          /matchingRoutineDay/.test(fn) &&
          (/matchingProtocolDay/.test(fn) || /protocolDay\?\.title/.test(fn));
        expect(
          !customThenProtocol,
          "workoutName uses matchingRoutineDay, then falls through to matchingProtocolDay / protocolDay.title. When the fingerprint misses, ANTES DE EMPEZAR / Today show the AI split name (e.g. Empuje · fuerza) instead of the custom day.",
        );
      },
    },
    {
      id: "1.6",
      name: "Exercise picker lists every EXERCISE_LIBRARY lift (no 24-cap)",
      run() {
        expect(EXERCISE_LIBRARY.length > 24, `library size ${EXERCISE_LIBRARY.length} is not > 24`);
        const gym = libraryForEquipment(["full_gym"]);
        expect(gym.length === EXERCISE_LIBRARY.length, "full_gym library is truncated before the sheet");
        const names = new Set(EXERCISE_LIBRARY.map((row) => libraryLiftName(row)));
        expect(names.size === EXERCISE_LIBRARY.length, "library display names collide");
        expectSrcNoMatch(
          "src/components/routines/ExerciseEditorSheet.tsx",
          /library\.slice\(\s*0\s*,\s*24\s*\)/,
          `ExerciseEditorSheet slices the library to 24 of ${EXERCISE_LIBRARY.length} lifts, so the picker truncates.`,
        );
      },
    },
    {
      id: "1.7",
      name: "Completed / started sessions are not auto-replaced from the active routine",
      run() {
        expect(!shouldApplyActiveRoutineToday({ sessionStarted: true, todayStatus: "Pending" }), "started Pending was treated as replaceable");
        expect(!shouldApplyActiveRoutineToday({ sessionStarted: false, todayStatus: "Completed" }), "Completed was treated as replaceable");
        expect(!shouldApplyActiveRoutineToday({ sessionStarted: false, todayStatus: "Skipped" }), "Skipped was treated as replaceable");
        expect(shouldApplyActiveRoutineToday({ sessionStarted: false, todayStatus: "Pending" }), "Pending should still be replaceable");
        expect(shouldApplyActiveRoutineToday({ sessionStarted: false, todayStatus: "none" }), "empty day should be replaceable");
      },
    },
    {
      id: "1.8",
      name: "createWorkout leaves Completed/locked rows untouched (Pending/Skipped only)",
      async run() {
        await mockBackend.reset();
        const done = await mockBackend.createWorkout(DEMO_USER_ID, {
          type: "Workout",
          status: "Completed",
          date: "2026-12-22",
          exercises: [{ exercise_name: "Barbell Bench Press", sets: 3, reps: 8, target_muscles: ["chest"] }],
        });
        const next = await mockBackend.createWorkout(DEMO_USER_ID, {
          type: "Workout",
          status: "Pending",
          date: "2026-12-22",
          exercises: [{ exercise_name: "Goblet Squat", sets: 3, reps: 10, target_muscles: ["quads"] }],
        });
        const history = await mockBackend.getRecentWorkouts(DEMO_USER_ID, 10);
        const kept = history.find((row) => row.id === done.id);
        expect(kept?.status === "Completed", "Completed row was deleted or unlocked");
        expect(next.id !== done.id, "new Pending reused the Completed id");
        expect(
          kept?.exercises.some((row) => row.exercise_name === "Barbell Bench Press"),
          "Completed lifts were overwritten",
        );

        const sql = readSrc("src/services/supabaseBackend.ts");
        if (!/\.in\(\s*"status"\s*,\s*\[\s*"Pending"\s*,\s*"Skipped"\s*\]\s*\)/.test(sql)) {
          fail("supabase createWorkout must only delete Pending/Skipped rows");
        }
      },
    },
    {
      id: "1.9",
      name: "ExerciseEditorSheet muscle-group filter chips cover the catalog (PR #16)",
      run() {
        expect(
          LIBRARY_MUSCLE_FILTERS.map((row) => row.id).join(",") ===
            "all,chest,back,shoulders,arms,legs,core",
          `filter ids are ${LIBRARY_MUSCLE_FILTERS.map((row) => row.id).join(",")}`,
        );
        const sheet = readSrc("src/components/routines/ExerciseEditorSheet.tsx");
        expect(/exercise-library-filters/.test(sheet), "filter row missing testID");
        expect(/LIBRARY_MUSCLE_FILTERS\.map/.test(sheet), "sheet does not render LIBRARY_MUSCLE_FILTERS");
        for (const id of ["all", "chest", "back", "shoulders", "arms", "legs", "core"]) {
          expect(
            sheet.includes(`exercise-library-filter-${id}`) ||
              /exercise-library-filter-\$\{filter\.id\}/.test(sheet),
            `missing filter chip for ${id}`,
          );
        }
        const es = readSrc("src/i18n/es.ts");
        expect(/libraryFilter: \{[\s\S]*all: "Todos"/.test(es), "ES filter chips are not LatAm Spanish");
        expect(/chest: "Pecho"/.test(es), "Pecho chip label missing");
      },
    },
    {
      id: "1.10",
      name: "addDay has no hardcoded Nuevo día; editor wires renameDay + reorderDays (PR #17)",
      run() {
        const crud = readSrc("src/lib/routines/crud.ts");
        expect(!/name = "Nuevo día"/.test(crud), "addDay still hardcodes Nuevo día");
        expect(/defaultDayName/.test(crud) && /t\("routines\.dayName"/.test(crud), "addDay dropped i18n day names");
        expect(defaultDayName(4) !== "Nuevo día", `defaultDayName(4) is ${defaultDayName(4)}`);

        let state = emptyRoutinesState();
        const seed = generateRoutineFromSplit({
          kind: "arnold",
          trainingDays: 3,
          sessionMinutes: 45,
          equipment: ["full_gym"],
        });
        state = addRoutine(state, seed, true);
        state = addDay(state, seed.id);
        expect(state.routines[0]!.days.length === 4, "addDay did not append");
        const first = state.routines[0]!.days[0]!;
        state = renameDay(state, seed.id, first.id, "  Pecho heavy  ");
        expect(state.routines[0]!.days[0]!.name === "Pecho heavy", "renameDay did not trim");
        state = addDay(state, seed.id, "Extra");
        state = reorderDays(state, seed.id, 4, 0);
        expect(state.routines[0]!.days[0]!.name === "Extra", "reorderDays did not move Extra to day 1");

        const editor = readSrc("app/routines/[routineId].tsx");
        expect(/reorderDays/.test(editor), "routine editor does not call reorderDays");
        expect(/routines\.renameDay/.test(editor), "routine editor does not wire day rename");
        expect(/routines\.moveDayUp/.test(editor) && /routines\.moveDayDown/.test(editor), "move day controls missing");
      },
    },
    {
      id: "1.11",
      name: "Custom exercise name shows a primary-muscle picker and persists the pin",
      run() {
        expect(CUSTOM_PRIMARY_MUSCLES.length === 11, `picker has ${CUSTOM_PRIMARY_MUSCLES.length} groups`);
        expect(
          CUSTOM_PRIMARY_MUSCLES.join(",") ===
            "chest,back,lats,shoulders,biceps,triceps,quads,hamstrings,glutes,calves,core",
          `picker groups are ${CUSTOM_PRIMARY_MUSCLES.join(",")}`,
        );
        const sheet = readSrc("src/components/routines/ExerciseEditorSheet.tsx");
        expect(/exercise-primary-muscle-picker/.test(sheet), "custom primary picker missing");
        expect(/CUSTOM_PRIMARY_MUSCLES\.map/.test(sheet), "picker does not render CUSTOM_PRIMARY_MUSCLES");
        expect(/isKnownCatalogName/.test(sheet), "picker does not hide for catalog names");
        const es = readSrc("src/i18n/es.ts");
        expect(/primaryMuscle: "Músculo principal"/.test(es), "ES primary muscle label missing");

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
        expect(parsed.ok, "custom draft with primaryMuscle failed to parse");
        if (!parsed.ok) return;
        expect(parsed.values.primaryMuscle === "chest", "primaryMuscle did not persist on the draft");
        expect(
          parsed.values.target_muscles.length === 1 && parsed.values.target_muscles[0] === "chest",
          "custom primary was not mirrored into target_muscles",
        );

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
        expect(catalog.ok, "catalog draft failed");
        if (!catalog.ok) return;
        expect(catalog.values.primaryMuscle == null, "catalog lift stored a custom primaryMuscle");
      },
    },
  ],
};
