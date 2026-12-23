import {
  collectConfirmedSets,
  confirmSet,
  foldConfirmedSets,
  type SetDraft,
} from "@/lib/ghostSets";
import { persistLoggedExercises } from "@/lib/persistWorkoutLogs";
import { capturedSide } from "@/lib/setCapture";
import {
  generateRoutineFromSplit,
  overlayRoutineRestSeconds,
} from "@/lib/routines";
import {
  REST_SECONDS,
  nextOpenExercise,
  restSecondsForExercise,
  restSecondsFromRoutineDay,
  shouldDismissActiveRest,
} from "@/lib/workoutRunner";
import { expect, fail, type ExamArea } from "../harness.ts";
import { excerpt, expectSrcMatch, readSrc } from "../source.ts";
import { lift, workout } from "../../../../tests/fixtures.ts";

function draft(patch: Partial<SetDraft> & Pick<SetDraft, "confirmed">): SetDraft {
  return {
    reps: patch.reps ?? 8,
    weightKg: patch.weightKg ?? 60,
    confirmed: patch.confirmed,
    set_type: patch.set_type ?? "working",
    rir: patch.rir,
    side: patch.side,
    set_index: patch.set_index,
    value_origin: patch.value_origin,
    confirmed_by: patch.confirmed_by,
  };
}

export const workoutArea: ExamArea = {
  id: "2",
  name: "Live Workout Flow & Set Confirmation",
  checks: [
    {
      id: "2.1",
      name: "Bilateral confirm stores the tapped reps/weight as a confirmed working set",
      run() {
        const row = confirmSet(
          { reps: 10, weightKg: 70, confirmed: false, set_type: "working" },
          { reps: 8, weightKg: 60 },
        );
        expect(row.confirmed === true, "confirmSet did not mark confirmed");
        expect(row.reps === 10 && row.weightKg === 70, "tapped values were not kept");
        expect(row.confirmed_by === "player", "confirmed_by is not player");
      },
    },
    {
      id: "2.2",
      name: "Unilateral capture never invents L/R; bilateral stays null",
      run() {
        expect(capturedSide({ exerciseName: "Barbell Bench Press" }) == null, "bilateral invented a side");
        expect(
          capturedSide({ exerciseName: "Dumbbell curl" }) === "unknown",
          "unilateral without a tap must be explicit unknown, not null or a guessed side",
        );
        expect(
          capturedSide({ exerciseName: "Dumbbell curl", side: "left" }) === "left",
          "explicit left tap was dropped",
        );
      },
    },
    {
      id: "2.3",
      name: "Skip does not confirm sets (workout_sets stay empty for that lift)",
      run() {
        const bench = lift({ id: "ex-bench", exercise_name: "Barbell Bench Press", sets: 3, reps: 8 });
        const curl = lift({ id: "ex-curl", exercise_name: "Dumbbell curl", sets: 3, reps: 10 });
        const sets = {
          "ex-bench": [
            draft({ reps: 8, weightKg: 60, confirmed: true, set_type: "working" }),
            draft({ reps: 8, weightKg: 60, confirmed: true, set_type: "working" }),
            draft({ reps: 8, weightKg: 60, confirmed: false, set_type: "working" }),
          ],
          "ex-curl": [
            draft({ reps: 10, weightKg: 12, confirmed: false, set_type: "working", side: "left" }),
            draft({ reps: 10, weightKg: 12, confirmed: false, set_type: "working", side: "right" }),
          ],
        };
        const rows = collectConfirmedSets([bench, curl], sets, "2026-12-22T12:00:00.000Z");
        expect(rows.every((row) => row.workout_exercise_id !== "ex-curl"), "skipped curl fabricated confirmed sets");
        expect(rows.length === 2, `expected 2 confirmed bench sets, got ${rows.length}`);
        expectSrcMatch(
          "src/components/session/WorkoutPlayer.tsx",
          /const skip = \(\) => \{[\s\S]*?nextOpenExercise/,
          "WorkoutPlayer.skip must navigate with nextOpenExercise and not confirmSet",
        );
        expect(
          !/confirmSet\(/.test(excerpt("src/components/session/WorkoutPlayer.tsx", /const skip = /, /const nudgeWeight/)),
          "skip() calls confirmSet",
        );
      },
    },
    {
      id: "2.4",
      name: "Skipped lifts do not fabricate summary volume on finish",
      run() {
        const curl = lift({
          id: "ex-curl",
          exercise_name: "Dumbbell curl",
          sets: 3,
          reps: 12,
          weight_used: 12,
        });
        const folded = foldConfirmedSets(
          curl,
          [
            draft({ reps: null, weightKg: null, confirmed: false }),
            draft({ reps: null, weightKg: null, confirmed: false }),
            draft({ reps: null, weightKg: null, confirmed: false }),
          ],
          { reps: 12, weightKg: 12 },
        );
        expect(
          folded.sets === 0,
          `foldConfirmedSets writes planned volume for an unconfirmed (skipped) lift (sets=${folded.sets}, reps=${folded.reps}, weight=${folded.weight_used}). Finish then stores that as the exercise summary.`,
        );
      },
    },
    {
      id: "2.5",
      name: "Skip wraps to the next unfinished exercise instead of ending the session",
      run() {
        expect(nextOpenExercise([true, false, false], 0) === 1, "should advance to index 1");
        expect(nextOpenExercise([true, true, true], 2) === null, "all done should return null");
        expect(nextOpenExercise([false, true, true], 2) === 0, "wrap to earlier skipped lift");
      },
    },
    {
      id: "2.6",
      name: "confirm_workout_sets failure surfaces an error instead of swallowing",
      run: async () => {
        const persist = readSrc("src/lib/persistWorkoutLogs.ts");
        const swallows =
          /catch \(error\)/.test(persist) &&
          /onSetsError/.test(persist) &&
          /must not fail the session/.test(persist);
        expect(
          !swallows,
          "persistLoggedExercises documents set inserts as best-effort and catches writeSets errors. confirm_workout_sets failures are logged, not thrown.",
        );

        let wroteSummary = false;
        const result = persistLoggedExercises(
          [{ id: "ex-bench", sets: 3, reps: 8, weight_used: 60, time_minutes: null }],
          [
            {
              workout_exercise_id: "ex-bench",
              set_index: 1,
              reps: 8,
              weight_kg: 60,
            },
          ],
          {
            writeSummary: async (log) => {
              wroteSummary = true;
              return lift({ id: log.id, exercise_name: "Barbell Bench Press", sets: log.sets, reps: log.reps });
            },
            writeSets: async () => {
              throw new Error("AS-64: confirm_workout_sets failed");
            },
            onSetsError: () => {
              /* swallow is the production path; the exam asserts that this still resolves */
            },
          },
        );
        let threw = false;
        try {
          await result;
        } catch {
          threw = true;
        }
        expect(wroteSummary, "summary write was skipped");
        expect(
          threw,
          "persistLoggedExercises resolved after confirm_workout_sets threw, so the caller never sees the RPC failure.",
        );
      },
    },
    {
      id: "2.7",
      name: "Finish does not mark Completed when confirmed sets were not persisted",
      run() {
        const finish = excerpt("src/services/sessionLog.ts", /export async function finishSession/, /async function persistLogs/);
        const persist = excerpt("src/services/sessionLog.ts", /async function persistLogs/, /$/);
        expect(/persistLoggedExercises/.test(persist) || /persistLogs/.test(finish), "finishSession no longer persists logs");
        const marksCompletedAnyway =
          /updateWorkout\([\s\S]*status:\s*"Completed"/.test(finish) &&
          !/setRows\.length/.test(finish);
        expect(
          !marksCompletedAnyway,
          "finishSession always updateWorkout(Completed) after persistLoggedExercises. Because writeSets errors are swallowed, a failed confirm_workout_sets RPC still paints Completed with 0 workout_sets.",
        );
      },
    },
    {
      id: "2.8",
      name: "WorkoutPlayer finish only submits collectConfirmedSets (unconfirmed dropped)",
      run() {
        const finish = excerpt(
          "src/components/session/WorkoutPlayer.tsx",
          /const finish = async \(\) =>/,
          /const toggleExpanded/,
        );
        expect(/collectConfirmedSets/.test(finish), "finish does not call collectConfirmedSets");
        expect(/onFinish/.test(finish), "finish does not call onFinish");
        const errorUi = readSrc("src/components/session/WorkoutPlayer.tsx");
        if (!/setError\(finishError/.test(errorUi)) {
          fail("WorkoutPlayer has no finish error surface — even a thrown confirm failure would be silent");
        }
      },
    },
    {
      id: "2.9",
      name: "Rest timer uses exercise.restSeconds and dismisses when the toggle turns off (PR #17)",
      run() {
        expect(restSecondsForExercise({ restSeconds: 60 }) === 60, "explicit 60s rest was dropped");
        expect(restSecondsForExercise({ restSeconds: 0 }) === 0, "0s rest must be allowed");
        expect(restSecondsForExercise({ restSeconds: null }) === REST_SECONDS, "null rest did not fall back");
        expect(shouldDismissActiveRest(true, true) === false, "enabled timer dismissed itself");
        expect(shouldDismissActiveRest(false, true) === true, "toggle-off did not dismiss an active rest");
        expect(shouldDismissActiveRest(false, false) === false, "idle rest dismissed with the toggle off");
        expect(
          restSecondsFromRoutineDay("Barbell Bench Press", {
            exercises: [{ name: "Barbell Bench Press", restSeconds: 45 }],
          }) === 45,
          "routine-day restSeconds was ignored",
        );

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
        expect(overlaid.exercises[0]!.restSeconds === 50, "overlay did not stamp restSeconds");

        const player = readSrc("src/components/session/WorkoutPlayer.tsx");
        expect(/restSecondsForExercise/.test(player), "WorkoutPlayer dropped restSecondsForExercise");
        expect(/shouldDismissActiveRest/.test(player), "WorkoutPlayer dropped shouldDismissActiveRest");
        const timer = readSrc("src/components/session/RestTimer.tsx");
        expect(/seconds\?:/.test(timer), "RestTimer does not accept per-lift seconds");
        expect(/shouldDismissActiveRest/.test(timer), "RestTimer does not dismiss when the toggle turns off");
      },
    },
  ],
};
