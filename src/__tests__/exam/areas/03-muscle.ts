import { MUSCLE_GROUPS } from "@/lib/muscles";
import {
  CLASSIFICATION_REGISTRY_V1,
  CLASSIFICATION_VERSION,
  CUSTOM_PRIMARY_MUSCLES,
  beatLastSession,
  classifyWeeklyVolume,
  eventsFromWorkouts,
  INSIGHT_MUSCLES,
  insightsFromLogs,
  isCompletedVolumeSet,
  liveSets,
  lookupClassification,
  muscleCredits,
  nextTarget,
  PRIMARY_CREDIT,
  progressionCueFromWorkingSets,
  recoveryFromStimulus,
  resolveExerciseKey,
  resolveIdentity,
  RULE_SET_VERSION,
  SECONDARY_CREDIT,
  setLoggedEvent,
  WEEKLY_VOLUME_BANDS,
} from "@/lib/muscleIntelligence";
import { EXERCISE_LIBRARY, libraryLiftName } from "@/lib/routines/exerciseLibrary";
import { stimulusPatches } from "@/lib/stimulus";
import type { MuscleState, WorkoutSet, WorkoutWithExercises } from "@/types/database";
import { expect, type ExamArea } from "../harness.ts";
import { expectSrcMatch, expectSrcNoMatch } from "../source.ts";
import { lift, workout } from "../../../../tests/fixtures.ts";

const USER = "exam-mi";
const ON = "2026-12-22";
const STAMP = "2026-12-22T15:00:00.000Z";

function decayedZero(): MuscleState[] {
  return MUSCLE_GROUPS.map((muscle, index) => ({
    id: `m${index}`,
    user_id: USER,
    muscle_group: muscle,
    fatigue_level: 0,
    growth_level: 1,
    last_updated: STAMP,
  }));
}

function confirmedWorking(input: {
  workoutId: string;
  exerciseId: string;
  name: string;
  setIndex: number;
  reps: number;
  kg: number;
  side?: "left" | "right" | null;
}): WorkoutSet {
  return {
    id: `${input.exerciseId}-${input.setIndex}-${input.side ?? "both"}`,
    user_id: USER,
    workout_id: input.workoutId,
    workout_exercise_id: input.exerciseId,
    set_index: input.setIndex,
    reps: input.reps,
    weight_kg: input.kg,
    rir: 2,
    side: input.side ?? null,
    created_at: STAMP,
    set_type: "working",
    source: "player",
    confirmation_state: "confirmed",
    confirmed_at: STAMP,
    confirmed_by: "player",
    value_origin: "typed",
    load_convention: "total",
    assistance_kg: null,
    updated_at: STAMP,
  };
}

export const muscleArea: ExamArea = {
  id: "3",
  name: "Muscle Intelligence Tracking & Body-Map Fatigue",
  checks: [
    {
      id: "3.1",
      name: "Registry is muscle-class-1.0.0 and every EXERCISE_LIBRARY lift resolves",
      run() {
        expect(CLASSIFICATION_VERSION === "muscle-class-1.0.0", `version is ${CLASSIFICATION_VERSION}`);
        expect(RULE_SET_VERSION === "muscle-rules-1.0.0", `rules are ${RULE_SET_VERSION}`);
        const missing: string[] = [];
        for (const liftRow of EXERCISE_LIBRARY) {
          const key = resolveExerciseKey(libraryLiftName(liftRow));
          const stamped = lookupClassification(CLASSIFICATION_VERSION, key);
          const identity = resolveIdentity({ name: libraryLiftName(liftRow) });
          if (!stamped || !identity.classified || identity.primary == null) {
            missing.push(`${liftRow.id} → ${key} classified=${identity.classified}`);
          }
        }
        expect(
          missing.length === 0,
          `library lifts missing from CLASSIFICATION_REGISTRY_V1:\n  ${missing.join("\n  ")}`,
        );
      },
    },
    {
      id: "3.2",
      name: "Every library lift earns non-zero primary credit (secondary when stamped)",
      run() {
        const zeros: string[] = [];
        for (const liftRow of EXERCISE_LIBRARY) {
          const identity = resolveIdentity({ name: libraryLiftName(liftRow), weightKg: 40 });
          const credits = muscleCredits(1, identity);
          const primary = credits.find((row) => row.role === "primary");
          if (!primary || primary.units !== PRIMARY_CREDIT) {
            zeros.push(`${liftRow.id} primary=${primary?.units ?? 0}`);
            continue;
          }
          if (identity.secondary.length > 0) {
            const secondary = credits.filter((row) => row.role === "secondary");
            if (secondary.length === 0 || secondary.some((row) => row.units !== SECONDARY_CREDIT)) {
              zeros.push(`${liftRow.id} secondary credit missing`);
            }
          }
        }
        expect(zeros.length === 0, `zero/wrong credit:\n  ${zeros.join("\n  ")}`);
      },
    },
    {
      id: "3.3",
      name: "Confirmed working sets emit valid MI events; unconfirmed sets are not completed volume",
      run() {
        const session = workout({
          id: "w-exam",
          status: "Completed",
          date: ON,
          exercises: [
            lift({
              id: "ex-bench",
              workout_id: "w-exam",
              exercise_name: "Barbell Bench Press",
              sets: 3,
              reps: 8,
              target_muscles: ["chest"],
            }),
            lift({
              id: "ex-curl",
              workout_id: "w-exam",
              exercise_name: "Dumbbell curl",
              sets: 3,
              reps: 12,
              target_muscles: ["biceps"],
            }),
          ],
        }) as WorkoutWithExercises;

        const events = eventsFromWorkouts(
          [session],
          [
            confirmedWorking({
              workoutId: "w-exam",
              exerciseId: "ex-bench",
              name: "Barbell Bench Press",
              setIndex: 1,
              reps: 8,
              kg: 60,
            }),
            {
              ...confirmedWorking({
                workoutId: "w-exam",
                exerciseId: "ex-curl",
                name: "Dumbbell curl",
                setIndex: 1,
                reps: 12,
                kg: 12,
                side: "left",
              }),
              confirmation_state: "unconfirmed",
              confirmed_at: null,
              confirmed_by: null,
            } as WorkoutSet,
          ],
          { userId: USER, timezone: "America/Bogota" },
        );

        const logged = events.filter((event) => event.event_type === "set_logged");
        const completed = events.filter((event) => event.event_type === "workout_completed");
        expect(logged.length === 2, `expected 2 set_logged events, got ${logged.length}`);
        expect(completed.length === 1, "missing workout_completed");
        const volume = liveSets(events).filter(isCompletedVolumeSet);
        expect(volume.length === 1, `unconfirmed curl counted as completed volume (${volume.length})`);
        expect(volume[0]?.payload.workout_exercise_id === "ex-bench", "volume credited the skipped lift");
      },
    },
    {
      id: "3.4",
      name: "Progression nextTarget emits a trend for a classified bilateral lift",
      run() {
        const identity = resolveIdentity({ name: "Barbell Bench Press", weightKg: 60 });
        expect(identity.classified && identity.primary === "chest", "bench identity is not chest-primary");
        const sets = [8, 8, 8].map((reps, index) =>
          setLoggedEvent({
            event_id: `prog-${index}`,
            user_id: USER,
            recorded_at: `2026-12-22T15:00:0${index}.000Z`,
            seq: index + 1,
            idempotency_key: `prog:${index}`,
            local_date: ON,
            timezone: "America/Bogota",
            source: "player_confirmed",
            payload: {
              workout_id: "w-prog",
              workout_exercise_id: "ex-bench",
              exercise_instance_id: "ex-bench",
              exercise_name: "Barbell Bench Press",
              set_index: index + 1,
              set_type: "working",
              reps,
              weight_kg: 60,
              time_seconds: null,
              effort: { kind: "rir", value: 2 },
              side: null,
              rule_set_version: RULE_SET_VERSION,
              classification_version: CLASSIFICATION_VERSION,
              completion_evidence: { confirmed: true, captured_at: STAMP },
            },
          }),
        );
        const target = nextTarget({
          current: {
            workoutId: "w-prog",
            localDate: ON,
            identity,
            sets: sets.map((event) => ({ ...event, voided: false })),
            plannedRange: { min: 8, max: 10 },
            plannedSets: 3,
          },
        });
        expect(target.action !== "blocked", `nextTarget blocked: ${target.blocked_reason}`);
        expect(target.explain.rule_set_version === RULE_SET_VERSION, "progression is not pinned to muscle-rules-1.0.0");
      },
    },
    {
      id: "3.5",
      name: "stimulusPatches paints body-map fatigue on the primary muscle from confirmed working sets",
      run() {
        const session = workout({
          id: "w-map",
          type: "Workout",
          status: "Completed",
          exercises: [
            lift({
              id: "ex-bench",
              workout_id: "w-map",
              exercise_name: "Barbell Bench Press",
              sets: 3,
              reps: 8,
              weight_used: 60,
              target_muscles: ["chest", "triceps", "shoulders"],
            }),
          ],
        });
        const patches = stimulusPatches(decayedZero(), session, [
          { workout_exercise_id: "ex-bench", reps: 8, weight_kg: 60, set_type: "working" },
          { workout_exercise_id: "ex-bench", reps: 8, weight_kg: 60, set_type: "working" },
          { workout_exercise_id: "ex-bench", reps: 8, weight_kg: 60, set_type: "working" },
        ]);
        const chest = patches.find((row) => row.muscle_group === "chest");
        expect(chest != null, "chest was not painted");
        expect((chest?.fatigue_level ?? 0) > 0, "chest fatigue stayed 0");
        const secondary = patches.filter((row) => row.muscle_group === "triceps" || row.muscle_group === "shoulders");
        expect(secondary.length > 0, "secondary muscles were not painted");
      },
    },
    {
      id: "3.6",
      name: "Registry extra keys (dips) resolve; unknown custom names earn 0 credit",
      run() {
        const dips = CLASSIFICATION_REGISTRY_V1.find((row) => row.exercise_key === "dips");
        expect(dips != null, "dips missing from CLASSIFICATION_REGISTRY_V1");
        const fondos = resolveIdentity({ name: "Fondos en paralelas" });
        expect(fondos.exercise_key === "dips" && fondos.primary === "triceps", "Fondos alias did not resolve to dips/triceps");
        const unknown = resolveIdentity({ name: "Mystery Band Thing" });
        expect(!unknown.classified && unknown.primary == null, "unknown lift was classified");
        expect(muscleCredits(3, unknown).length === 0, "unknown lift earned muscle credit");
      },
    },
    {
      id: "3.7",
      name: "Catalog parity: 83 lifts, hammer press ≠ hammer curl, LatAm aliases (PR #16)",
      run() {
        expect(EXERCISE_LIBRARY.length === 83, `library size is ${EXERCISE_LIBRARY.length}, expected 83`);
        expect(
          CLASSIFICATION_REGISTRY_V1.length === EXERCISE_LIBRARY.length,
          "registry and library lengths drifted",
        );
        const curl = resolveIdentity({ name: "Hammer Curl" });
        const press = resolveIdentity({ name: "press pecho hammer" });
        expect(curl.exercise_key === "hammer_curl" && curl.primary === "biceps", "hammer_curl is not biceps");
        expect(curl.laterality === "unilateral", "hammer_curl laterality drifted");
        expect(
          press.exercise_key === "hammer_strength_chest_press" && press.primary === "chest",
          "press pecho hammer did not resolve to hammer_strength_chest_press/chest",
        );
        expect(press.laterality === "unilateral" && press.load_convention === "per_side", "hammer press stamp drifted");
        const pec = resolveIdentity({ name: "pec deck" });
        expect(pec.exercise_key === "pec_deck" && pec.primary === "chest", "pec deck alias failed");
        const prensa = resolveIdentity({ name: "prensa 45" });
        expect(prensa.exercise_key === "leg_press_45" && prensa.primary === "quads", "prensa 45 alias failed");
        for (const name of ["press pecho hammer", "pec deck", "prensa 45"]) {
          const identity = resolveIdentity({ name, weightKg: 40 });
          const credits = muscleCredits(1, identity);
          expect(
            credits.some((row) => row.role === "primary" && row.units === PRIMARY_CREDIT),
            `${name} earned 0 primary credit`,
          );
        }
      },
    },
    {
      id: "3.8",
      name: "Custom exercise with chosen primary muscle earns non-zero MI credit",
      run() {
        expect(CUSTOM_PRIMARY_MUSCLES.includes("chest"), "chest missing from custom picker groups");
        const custom = resolveIdentity({
          name: "Landmine Twist Press",
          primaryMuscle: "chest",
        });
        expect(custom.classified && custom.primary === "chest", "custom pin did not classify as chest");
        expect(custom.exercise_key.startsWith("custom:"), `expected custom key, got ${custom.exercise_key}`);
        const credits = muscleCredits(3, custom);
        expect(credits.length === 1, `custom credits ${credits.length}`);
        expect(
          credits[0]?.muscle === "chest" && credits[0]?.units === 3 * PRIMARY_CREDIT,
          "custom chest pin earned 0 (or the wrong) primary credit",
        );

        const session = workout({
          id: "w-custom-pin",
          status: "Completed",
          type: "Workout",
          date: ON,
          exercises: [
            lift({
              id: "ex-landmine",
              workout_id: "w-custom-pin",
              exercise_name: "Landmine Twist Press",
              sets: 3,
              reps: 8,
              weight_used: 30,
              target_muscles: ["chest"],
              primaryMuscle: "chest",
            }),
          ],
        });
        const patches = stimulusPatches(decayedZero(), session, [
          { workout_exercise_id: "ex-landmine", reps: 8, weight_kg: 30, set_type: "working" },
          { workout_exercise_id: "ex-landmine", reps: 8, weight_kg: 30, set_type: "working" },
          { workout_exercise_id: "ex-landmine", reps: 8, weight_kg: 30, set_type: "working" },
        ]);
        const chest = patches.find((row) => row.muscle_group === "chest");
        expect(chest != null && (chest.fatigue_level ?? 0) > 0, "custom chest pin did not paint the body map");

        const bench = resolveIdentity({
          name: "Barbell Bench Press",
          primaryMuscle: "glutes",
        });
        expect(bench.primary === "chest", "catalog lift let a custom pin override CLASSIFICATION_REGISTRY_V1");
      },
    },
    {
      id: "3.9",
      name: "Muscle Intelligence v2 weekly bands, recovery curve, and beat-last-session (no fabricated baseline)",
      run() {
        expect(CLASSIFICATION_VERSION === "muscle-class-1.0.0", `classification bumped to ${CLASSIFICATION_VERSION}`);
        expect(INSIGHT_MUSCLES.length === 11, `canonical insight muscles are ${INSIGHT_MUSCLES.length}`);
        expect(WEEKLY_VOLUME_BANDS.chest.low === 10 && WEEKLY_VOLUME_BANDS.chest.high === 18, "chest band drifted");
        expect(classifyWeeklyVolume(0, WEEKLY_VOLUME_BANDS.chest) === "under", "0 sets was not under");
        expect(classifyWeeklyVolume(12, WEEKLY_VOLUME_BANDS.chest) === "optimal", "12 chest sets was not optimal");
        expect(classifyWeeklyVolume(20, WEEKLY_VOLUME_BANDS.chest) === "high", "20 chest sets was not high");

        const empty = insightsFromLogs({
          userId: USER,
          workouts: [],
          sets: [],
          now: new Date("2026-12-22T18:00:00.000Z"),
          timezone: "America/Bogota",
        });
        const chest = empty.muscles.find((row) => row.muscle_group === "chest");
        expect(chest?.effective_sets_7d === 0, "empty history invented weekly sets");
        expect(chest?.recovery_state === "recovered" && chest.recovery_score === 100, "empty history invented fatigue");
        expect(empty.recovering.length === 0, "empty history marked muscles recovering");

        const justTrained = recoveryFromStimulus({
          hoursSince: 0,
          lastSessionEffectiveSets: 4,
          muscle: "chest",
        });
        expect(justTrained.state === "fatigued" && justTrained.score === 0, "just-trained was not fatigued");
        expect(justTrained.hours_until_ready > 0, "just-trained had no hours until ready");

        const custom = insightsFromLogs({
          userId: USER,
          workouts: [
            workout({
              id: "w-exam-custom",
              user_id: USER,
              status: "Completed",
              date: ON,
              created_at: STAMP,
              exercises: [
                lift({
                  id: "ex-landmine-v2",
                  workout_id: "w-exam-custom",
                  exercise_name: "Landmine Twist Press",
                  sets: 6,
                  reps: 8,
                  weight_used: 30,
                  target_muscles: ["chest"],
                  primaryMuscle: "chest",
                }),
              ],
            }),
          ],
          sets: [1, 2, 3, 4, 5, 6].map((setIndex) =>
            confirmedWorking({
              workoutId: "w-exam-custom",
              exerciseId: "ex-landmine-v2",
              name: "Landmine Twist Press",
              setIndex,
              reps: 8,
              kg: 30,
            }),
          ),
          now: new Date("2026-12-22T18:00:00.000Z"),
          timezone: "America/Bogota",
        });
        const customChest = custom.muscles.find((row) => row.muscle_group === "chest");
        expect(
          (customChest?.effective_sets_7d ?? 0) === 6,
          `custom primary did not credit chest (${customChest?.effective_sets_7d ?? 0})`,
        );

        const bump = progressionCueFromWorkingSets({
          sets: [
            { reps: 10, weight_kg: 80, set_type: "working" },
            { reps: 10, weight_kg: 80, set_type: "working" },
          ],
          plannedReps: 8,
          unit: "kg",
        });
        expect(bump?.action === "increase_load" && bump.targetWeightKg === 82.5, "top-of-range did not bump 2.5 kg");
        const plusOne = progressionCueFromWorkingSets({
          sets: [{ reps: 8, weight_kg: 80, set_type: "working" }],
          plannedReps: 8,
          unit: "kg",
        });
        expect(plusOne?.action === "add_rep" && plusOne.targetReps === 9, "mid-range did not add 1 rep");
        expect(
          progressionCueFromWorkingSets({
            sets: [{ reps: 10, weight_kg: 40, set_type: "warmup" }],
            plannedReps: 8,
          }) == null,
          "warmup-only invented a beat-last-session cue",
        );
        expect(
          beatLastSession({ exerciseName: "Barbell Bench Press", workouts: [], sets: [] }) == null,
          "empty history fabricated a beat-last-session baseline",
        );
      },
    },
    {
      id: "3.10",
      name: "Home / Body Map and workout player wire Muscle Intelligence v2 insights",
      run() {
        expectSrcMatch(
          "src/lib/muscleIntelligence/insights.ts",
          /classifyWeeklyVolume|recoveryFromStimulus|beatLastSession/,
          "insights engine is missing weekly volume, recovery, or beat-last-session",
        );
        expectSrcMatch(
          "src/lib/muscleIntelligence/index.ts",
          /buildMuscleInsights|beatLastSession/,
          "MI index does not export v2 insights",
        );
        expectSrcMatch(
          "app/(tabs)/index.tsx",
          /MuscleInsightsStrip|useMuscleInsights|muscleInsights/,
          "Today does not mount the Inteligencia Muscular strip",
        );
        expectSrcMatch(
          "src/components/today/MuscleInsightsStrip.tsx",
          /insights\.title|Falta estímulo|underKicker/,
          "insight strip dropped Inteligencia Muscular copy",
        );
        expectSrcMatch(
          "src/components/avatar/MuscleSheet.tsx",
          /formatVolumeLine|formatRecoveryLine/,
          "muscle sheet does not show 7-day sets vs band or recovery",
        );
        expectSrcMatch(
          "src/components/session/PreWorkoutSheet.tsx",
          /BeatLastSessionPill|beatCues/,
          "pre-workout sheet does not show beat-last-session pills",
        );
        expectSrcMatch(
          "src/components/session/WorkoutPlayer.tsx",
          /BeatLastSessionPill|beatCues|cuesForExercises/,
          "WorkoutPlayer does not show beat-last-session pills",
        );
        expectSrcMatch(
          "src/i18n/es.ts",
          /Inteligencia Muscular/,
          "Spanish copy is missing Inteligencia Muscular",
        );
        expectSrcMatch(
          "src/i18n/es.ts",
          /Supera tu última sesión/,
          "Spanish copy is missing Supera tu última sesión",
        );
        expectSrcNoMatch(
          "src/lib/muscleIntelligence/versions.ts",
          /muscle-class-1\.[1-9]/,
          "muscle-class-1.0.0 was bumped",
        );
      },
    },
  ],
};
