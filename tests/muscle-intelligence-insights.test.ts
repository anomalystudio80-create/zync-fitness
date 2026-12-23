import assert from "node:assert/strict";
import { test } from "node:test";

import i18n from "../src/i18n/index.ts";
import {
  beatLastSession,
  buildMuscleInsights,
  classifyWeeklyVolume,
  eventsFromWorkouts,
  formatRecoveryLine,
  formatVolumeLine,
  INSIGHT_MUSCLES,
  insightsFromLogs,
  progressionCueFromWorkingSets,
  recoveryFromStimulus,
  recoveryWindowHours,
  WEEKLY_VOLUME_BANDS,
} from "../src/lib/muscleIntelligence/index.ts";
import type { WorkoutSet } from "../src/types/database.ts";
import { lift, workout } from "./fixtures.ts";

const USER = "user-insights";
const ON = "2026-12-22";
const AT = "2026-12-22T15:00:00.000Z";
const NOW = new Date("2026-12-22T18:00:00.000Z");

function confirmedSet(input: {
  workoutId: string;
  exerciseId: string;
  setIndex: number;
  reps: number;
  kg: number;
  at?: string;
  setType?: "working" | "warmup";
}): WorkoutSet {
  const at = input.at ?? AT;
  return {
    id: `${input.exerciseId}-${input.setIndex}`,
    user_id: USER,
    workout_id: input.workoutId,
    workout_exercise_id: input.exerciseId,
    set_index: input.setIndex,
    reps: input.reps,
    weight_kg: input.kg,
    rir: 2,
    side: null,
    created_at: at,
    set_type: input.setType ?? "working",
    source: "player",
    confirmation_state: "confirmed",
    confirmed_at: at,
    confirmed_by: "player",
    value_origin: "typed",
    load_convention: "total",
    assistance_kg: null,
    updated_at: at,
  };
}

function completedSession(input: {
  id: string;
  date?: string;
  createdAt?: string;
  name: string;
  exerciseId: string;
  sets: number;
  reps: number;
  kg: number;
  primaryMuscle?: "chest";
}) {
  const date = input.date ?? ON;
  const createdAt = input.createdAt ?? AT;
  const session = workout({
    id: input.id,
    user_id: USER,
    status: "Completed",
    type: "Workout",
    date,
    created_at: createdAt,
    exercises: [
      lift({
        id: input.exerciseId,
        workout_id: input.id,
        exercise_name: input.name,
        sets: input.sets,
        reps: input.reps,
        weight_used: input.kg,
        target_muscles: input.primaryMuscle ? [input.primaryMuscle] : ["chest"],
        primaryMuscle: input.primaryMuscle,
      }),
    ],
  });
  const sets = Array.from({ length: input.sets }, (_, index) =>
    confirmedSet({
      workoutId: input.id,
      exerciseId: input.exerciseId,
      setIndex: index + 1,
      reps: input.reps,
      kg: input.kg,
      at: createdAt,
    }),
  );
  return { session, sets };
}

test("weekly bands classify under / optimal / high", () => {
  const chest = WEEKLY_VOLUME_BANDS.chest;
  assert.equal(classifyWeeklyVolume(0, chest), "under");
  assert.equal(classifyWeeklyVolume(9.9, chest), "under");
  assert.equal(classifyWeeklyVolume(10, chest), "optimal");
  assert.equal(classifyWeeklyVolume(12, chest), "optimal");
  assert.equal(classifyWeeklyVolume(18, chest), "optimal");
  assert.equal(classifyWeeklyVolume(18.1, chest), "high");
  assert.equal(classifyWeeklyVolume(22, chest), "high");

  const biceps = WEEKLY_VOLUME_BANDS.biceps;
  assert.equal(classifyWeeklyVolume(5, biceps), "under");
  assert.equal(classifyWeeklyVolume(6, biceps), "optimal");
  assert.equal(classifyWeeklyVolume(12, biceps), "optimal");
  assert.equal(classifyWeeklyVolume(13, biceps), "high");

  assert.equal(INSIGHT_MUSCLES.length, 11);
  assert.equal(WEEKLY_VOLUME_BANDS.lats.low, 10);
  assert.equal(WEEKLY_VOLUME_BANDS.shoulders.low, 8);
  assert.equal(WEEKLY_VOLUME_BANDS.core.high, 12);
});

test("rolling 7-day effective sets land in the weekly band from real completed volume", () => {
  const { session, sets } = completedSession({
    id: "w-vol",
    name: "Barbell Bench Press",
    exerciseId: "ex-bench",
    sets: 12,
    reps: 8,
    kg: 80,
  });
  const snapshot = insightsFromLogs({
    userId: USER,
    workouts: [session],
    sets,
    now: NOW,
    timezone: "America/Bogota",
  });
  const chest = snapshot.muscles.find((row) => row.muscle_group === "chest");
  assert.ok(chest);
  assert.equal(chest.effective_sets_7d, 12);
  assert.equal(chest.volume_status, "optimal");
  assert.deepEqual(chest.band, { low: 10, high: 18 });
  assert.ok(snapshot.undertrained.includes("back"));
});

test("custom-exercise primaryMuscle contributes to weekly chest volume", () => {
  const { session, sets } = completedSession({
    id: "w-custom",
    name: "Landmine Twist Press",
    exerciseId: "ex-landmine",
    sets: 6,
    reps: 8,
    kg: 30,
    primaryMuscle: "chest",
  });
  const events = eventsFromWorkouts([session], sets, {
    userId: USER,
    timezone: "America/Bogota",
    asOf: NOW,
  });
  const snapshot = buildMuscleInsights({
    events,
    now: NOW,
    timezone: "America/Bogota",
  });
  const chest = snapshot.muscles.find((row) => row.muscle_group === "chest");
  assert.ok(chest);
  assert.equal(chest.effective_sets_7d, 6);
  assert.equal(chest.volume_status, "under");
  const unknown = insightsFromLogs({
    userId: USER,
    workouts: [
      workout({
        id: "w-mystery",
        user_id: USER,
        status: "Completed",
        date: ON,
        created_at: AT,
        exercises: [
          lift({
            id: "ex-mystery",
            workout_id: "w-mystery",
            exercise_name: "Mystery Band Thing",
            sets: 6,
            reps: 8,
            weight_used: 20,
            target_muscles: ["chest", "triceps"],
          }),
        ],
      }),
    ],
    sets: Array.from({ length: 6 }, (_, index) =>
      confirmedSet({
        workoutId: "w-mystery",
        exerciseId: "ex-mystery",
        setIndex: index + 1,
        reps: 8,
        kg: 20,
      }),
    ),
    now: NOW,
    timezone: "America/Bogota",
  });
  const mysteryChest = unknown.muscles.find((row) => row.muscle_group === "chest");
  assert.equal(mysteryChest?.effective_sets_7d, 0);
});

test("recovery readiness curve: zero-history, just-trained, mid-recovery, recovered, fresh", () => {
  const zero = recoveryFromStimulus({
    hoursSince: null,
    lastSessionEffectiveSets: 0,
    muscle: "chest",
  });
  assert.equal(zero.score, 100);
  assert.equal(zero.state, "recovered");
  assert.equal(zero.hours_until_ready, 0);

  const window = recoveryWindowHours(4, "chest");
  assert.ok(window >= 24 && window <= 72);

  const justTrained = recoveryFromStimulus({
    hoursSince: 0,
    lastSessionEffectiveSets: 4,
    muscle: "chest",
  });
  assert.equal(justTrained.state, "fatigued");
  assert.equal(justTrained.score, 0);
  assert.equal(justTrained.hours_until_ready, window);

  const mid = recoveryFromStimulus({
    hoursSince: window / 2,
    lastSessionEffectiveSets: 4,
    muscle: "chest",
  });
  assert.equal(mid.state, "recovering");
  assert.ok(mid.score >= 40 && mid.score < 100);
  assert.ok(mid.hours_until_ready > 0);

  const recovered = recoveryFromStimulus({
    hoursSince: window + 1,
    lastSessionEffectiveSets: 4,
    muscle: "chest",
  });
  assert.equal(recovered.state, "recovered");
  assert.equal(recovered.score, 100);
  assert.equal(recovered.hours_until_ready, 0);

  const empty = insightsFromLogs({
    userId: USER,
    workouts: [],
    sets: [],
    now: NOW,
    timezone: "America/Bogota",
  });
  for (const row of empty.muscles) {
    assert.equal(row.effective_sets_7d, 0);
    assert.equal(row.recovery_state, "recovered");
    assert.equal(row.recovery_score, 100);
    assert.equal(row.hours_until_ready, 0);
    assert.equal(row.volume_status, "under");
  }
  assert.equal(empty.recovering.length, 0);

  const trainedAt = "2026-12-22T12:00:00.000Z";
  const { session, sets } = completedSession({
    id: "w-rec",
    name: "Barbell Bench Press",
    exerciseId: "ex-rec",
    sets: 4,
    reps: 8,
    kg: 80,
    createdAt: trainedAt,
  });
  const freshNow = new Date("2026-12-25T18:00:00.000Z");
  const fresh = insightsFromLogs({
    userId: USER,
    workouts: [session],
    sets,
    now: freshNow,
    timezone: "America/Bogota",
  });
  const chest = fresh.muscles.find((row) => row.muscle_group === "chest");
  assert.equal(chest?.recovery_state, "recovered");
  assert.equal(chest?.recovery_score, 100);
  assert.equal(chest?.hours_until_ready, 0);
  assert.ok((chest?.effective_sets_7d ?? 0) > 0);
});

test("beat last session cue: weight bump, +1 rep, kg vs lb, warmups ignored, null without history", async () => {
  const previous = i18n.language;
  await i18n.changeLanguage("es");
  try {
    const atTop = progressionCueFromWorkingSets({
      sets: [
        { reps: 10, weight_kg: 80, set_type: "working" },
        { reps: 10, weight_kg: 80, set_type: "working" },
        { reps: 10, weight_kg: 80, set_type: "working" },
      ],
      plannedReps: 8,
      unit: "kg",
    });
    assert.ok(atTop);
    assert.equal(atTop.action, "increase_load");
    assert.equal(atTop.targetWeightKg, 82.5);
    assert.equal(atTop.targetReps, 8);
    assert.equal(atTop.headline, "Sube a 82.5 kg × 8");

    const midRange = progressionCueFromWorkingSets({
      sets: [
        { reps: 8, weight_kg: 80, set_type: "working" },
        { reps: 8, weight_kg: 80, set_type: "working" },
        { reps: 8, weight_kg: 80, set_type: "working" },
      ],
      plannedReps: 8,
      unit: "kg",
    });
    assert.ok(midRange);
    assert.equal(midRange.action, "add_rep");
    assert.equal(midRange.targetWeightKg, 80);
    assert.equal(midRange.targetReps, 9);
    assert.equal(midRange.headline, "Supera tu última sesión: 80 kg × 9");

    const lbCue = progressionCueFromWorkingSets({
      sets: [{ reps: 10, weight_kg: 80, set_type: "working" }],
      plannedReps: 8,
      unit: "lbs",
    });
    assert.ok(lbCue);
    assert.equal(lbCue.action, "increase_load");
    assert.match(lbCue.headline, /Sube a \d+ lb × 8/);

    const warmupOnly = progressionCueFromWorkingSets({
      sets: [
        { reps: 10, weight_kg: 60, set_type: "warmup" },
        { reps: 10, weight_kg: 60, set_type: "warmup" },
      ],
      plannedReps: 8,
      unit: "kg",
    });
    assert.equal(warmupOnly, null);

    const mixed = progressionCueFromWorkingSets({
      sets: [
        { reps: 10, weight_kg: 40, set_type: "warmup" },
        { reps: 8, weight_kg: 80, set_type: "working" },
      ],
      plannedReps: 8,
      unit: "kg",
    });
    assert.ok(mixed);
    assert.equal(mixed.action, "add_rep");
    assert.equal(mixed.lastWeightKg, 80);
    assert.equal(mixed.targetReps, 9);

    assert.equal(
      beatLastSession({
        exerciseName: "Barbell Bench Press",
        workouts: [],
        sets: [],
        unit: "kg",
      }),
      null,
    );

    const prior = completedSession({
      id: "w-old",
      date: "2026-12-15",
      createdAt: "2026-12-15T15:00:00.000Z",
      name: "Barbell Bench Press",
      exerciseId: "ex-old",
      sets: 3,
      reps: 10,
      kg: 80,
    });
    const pending = workout({
      id: "w-now",
      user_id: USER,
      status: "Pending",
      date: ON,
      exercises: [
        lift({
          id: "ex-now",
          workout_id: "w-now",
          exercise_name: "Barbell Bench Press",
          sets: 3,
          reps: 8,
          weight_used: 80,
        }),
      ],
    });
    const cue = beatLastSession({
      exerciseName: "Barbell Bench Press",
      workouts: [prior.session, pending],
      sets: prior.sets,
      currentWorkoutId: "w-now",
      unit: "kg",
      plannedReps: 8,
      userId: USER,
      timezone: "America/Bogota",
      now: NOW,
    });
    assert.ok(cue);
    assert.equal(cue.action, "increase_load");
    assert.equal(cue.headline, "Sube a 82.5 kg × 8");

    const skipped = beatLastSession({
      exerciseName: "Barbell Bench Press",
      workouts: [
        workout({
          id: "w-skip",
          user_id: USER,
          status: "Completed",
          date: "2026-12-15",
          exercises: [
            lift({
              id: "ex-skip",
              exercise_name: "Barbell Bench Press",
              sets: 0,
              reps: null,
              weight_used: null,
            }),
          ],
        }),
      ],
      sets: [],
      unit: "kg",
      plannedReps: 8,
    });
    assert.equal(skipped, null);
  } finally {
    await i18n.changeLanguage(previous.startsWith("es") ? "es" : "en");
  }
});

test("LatAm Spanish volume and recovery lines never invent a last session", async () => {
  const previous = i18n.language;
  await i18n.changeLanguage("es");
  try {
    const empty = insightsFromLogs({
      userId: USER,
      workouts: [],
      sets: [],
      now: NOW,
      timezone: "America/Bogota",
    });
    const chest = empty.muscles.find((row) => row.muscle_group === "chest");
    assert.ok(chest);
    assert.equal(formatVolumeLine(chest), "0 / 10–18 series · Falta estímulo");
    assert.equal(formatRecoveryLine(chest), "Recuperado · 100%");
  } finally {
    await i18n.changeLanguage(previous.startsWith("es") ? "es" : "en");
  }
});
