import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

import { FACE_DRAWN } from "../src/lib/bodyMap.ts";
import { CLASSIFICATION_VERSION } from "../src/lib/muscleIntelligence/versions.ts";
import {
  buildWorkoutShareCard,
  e1rmKg,
  formatShareVolume,
  formatShareWeight,
  isShareWorkingSet,
  prBadgeLabel,
  SHARE_BRAND,
  SHARE_ACTIVATION_FATIGUE,
} from "../src/lib/shareCard.ts";
import { lift, workout } from "./fixtures.ts";

const root = path.resolve(import.meta.dirname, "..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

function benchSession(patch: Parameters<typeof workout>[0] = {}) {
  return workout({
    status: "Completed",
    date: "2026-12-22",
    exercises: [
      lift({
        id: "ex-bench",
        exercise_name: "Barbell Bench Press",
        sets: 3,
        reps: 8,
        weight_used: 80,
        target_muscles: ["chest", "triceps", "shoulders"],
        position: 0,
      }),
      lift({
        id: "ex-row",
        exercise_name: "Barbell Row",
        sets: 3,
        reps: 8,
        weight_used: 70,
        target_muscles: ["back", "lats", "biceps"],
        position: 1,
      }),
    ],
    ...patch,
  });
}

test("volume sums working-set load and falls back to exercise summaries", () => {
  const session = benchSession();
  const fromSummary = buildWorkoutShareCard({ workout: session, title: "Push" });
  assert.equal(fromSummary.volumeKg, 3 * 8 * 80 + 3 * 8 * 70);
  assert.equal(fromSummary.completedSets, 6);
  assert.equal(fromSummary.exerciseCount, 2);
  assert.equal(fromSummary.empty, false);
  assert.match(fromSummary.volumeLabel, /kg/);

  const fromSets = buildWorkoutShareCard({
    workout: session,
    title: "Push",
    sets: [
      { workout_exercise_id: "ex-bench", reps: 8, weight_kg: 90, set_type: "working" },
      { workout_exercise_id: "ex-bench", reps: 8, weight_kg: 90, set_type: "working" },
      { workout_exercise_id: "ex-bench", reps: 8, weight_kg: 40, set_type: "warmup" },
      { workout_exercise_id: "ex-row", reps: 10, weight_kg: 60, set_type: "working" },
    ],
  });
  assert.equal(fromSets.volumeKg, 90 * 8 * 2 + 60 * 10);
  assert.equal(fromSets.completedSets, 3);
  assert.equal(fromSets.exerciseCount, 2);
});

test("kg/lb formatting uses the athlete unit without changing stored kilograms", () => {
  assert.equal(formatShareWeight(90, "kg"), "90 kg");
  assert.match(formatShareWeight(90, "lbs"), /lb/);
  const kgCard = buildWorkoutShareCard({ workout: benchSession(), title: "Push", unit: "kg" });
  const lbCard = buildWorkoutShareCard({ workout: benchSession(), title: "Push", unit: "lbs" });
  assert.equal(kgCard.volumeKg, lbCard.volumeKg);
  assert.match(kgCard.volumeLabel, /kg/);
  assert.match(lbCard.volumeLabel, /lb/);
  assert.notEqual(kgCard.volumeLabel, lbCard.volumeLabel);
  assert.equal(formatShareVolume(0, "kg"), "0");
});

test("trained muscle mapping reuses Muscle Intelligence identity, including custom primaryMuscle", () => {
  const session = workout({
    status: "Completed",
    date: "2026-12-22",
    exercises: [
      lift({
        id: "ex-bench",
        exercise_name: "Barbell Bench Press",
        sets: 3,
        reps: 8,
        weight_used: 80,
        target_muscles: ["glutes"],
      }),
      lift({
        id: "ex-custom",
        exercise_name: "Landmine Twist Press",
        sets: 4,
        reps: 10,
        weight_used: 20,
        target_muscles: ["chest"],
        primaryMuscle: "chest",
      }),
    ],
  });
  const card = buildWorkoutShareCard({ workout: session, title: "Push" });
  const ids = card.activations.map((row) => row.muscle);
  assert.ok(ids.includes("chest"), `expected chest, got ${ids.join(",")}`);
  assert.ok(!ids.includes("glutes"), "catalog bench must not take stored glutes as primary");
  const chest = card.activations.find((row) => row.muscle === "chest");
  assert.ok((chest?.units ?? 0) >= 4, "custom primaryMuscle lift must earn chest credit");
  assert.ok(card.frontMuscles.includes("chest"));
  assert.ok(card.frontMuscles.every((muscle) => FACE_DRAWN.front.includes(muscle)));
  assert.ok(card.backMuscles.every((muscle) => FACE_DRAWN.back.includes(muscle)));
  assert.equal(card.states.chest?.fatigue_level, SHARE_ACTIVATION_FATIGUE);
  assert.ok(card.targeted.includes("chest"));
});

test("PR detection fires when a set beats prior best weight or e1RM", () => {
  const prior = workout({
    id: "w-old",
    status: "Completed",
    date: "2026-12-15",
    exercises: [
      lift({
        id: "ex-old-bench",
        exercise_name: "Barbell Bench Press",
        sets: 3,
        reps: 8,
        weight_used: 80,
      }),
    ],
  });
  const current = workout({
    id: "w-now",
    status: "Completed",
    date: "2026-12-22",
    exercises: [
      lift({
        id: "ex-bench",
        exercise_name: "Barbell Bench Press",
        sets: 3,
        reps: 8,
        weight_used: 90,
      }),
    ],
  });
  const weightPr = buildWorkoutShareCard({
    workout: current,
    title: "Push",
    priorWorkouts: [prior],
    sets: [{ workout_exercise_id: "ex-bench", reps: 8, weight_kg: 90, set_type: "working" }],
  });
  assert.equal(weightPr.prs.length, 1);
  assert.equal(weightPr.prs[0]?.kind, "weight");
  assert.equal(weightPr.prs[0]?.label, "PR · Barbell Bench Press 90 kg × 8");

  const e1rmPrior = workout({
    id: "w-old-2",
    status: "Completed",
    date: "2026-12-15",
    exercises: [
      lift({
        id: "ex-old-bench",
        exercise_name: "Press de banca",
        sets: 1,
        reps: 1,
        weight_used: 100,
      }),
    ],
  });
  const e1rmNow = buildWorkoutShareCard({
    workout: current,
    title: "Push",
    priorWorkouts: [e1rmPrior],
    sets: [{ workout_exercise_id: "ex-bench", reps: 8, weight_kg: 90, set_type: "working" }],
  });
  assert.ok(e1rmKg(90, 8) > e1rmKg(100, 1));
  assert.equal(e1rmNow.prs[0]?.kind, "e1rm");

  const firstTime = buildWorkoutShareCard({ workout: current, title: "Push", priorWorkouts: [] });
  assert.equal(firstTime.prs.length, 0);

  const noBeat = buildWorkoutShareCard({
    workout: current,
    title: "Push",
    priorWorkouts: [
      workout({
        id: "w-heavier",
        status: "Completed",
        date: "2026-12-10",
        exercises: [
          lift({
            id: "ex-old",
            exercise_name: "Barbell Bench Press",
            sets: 3,
            reps: 8,
            weight_used: 100,
          }),
        ],
      }),
    ],
  });
  assert.equal(noBeat.prs.length, 0);
});

test("hide-weights privacy mode strips exact loads from volume and PR badges", () => {
  const prior = workout({
    id: "w-old",
    status: "Completed",
    date: "2026-12-15",
    exercises: [
      lift({
        id: "ex-old-bench",
        exercise_name: "Barbell Bench Press",
        sets: 3,
        reps: 8,
        weight_used: 80,
      }),
    ],
  });
  const hidden = buildWorkoutShareCard({
    workout: benchSession({
      exercises: [
        lift({
          id: "ex-bench",
          exercise_name: "Barbell Bench Press",
          sets: 3,
          reps: 8,
          weight_used: 90,
        }),
      ],
    }),
    title: "Push",
    unit: "kg",
    showWeights: false,
    priorWorkouts: [prior],
  });
  assert.equal(hidden.showWeights, false);
  assert.equal(hidden.volumeLabel, "");
  assert.ok(hidden.volumeKg > 0);
  assert.ok(hidden.prs.length > 0);
  for (const badge of hidden.prs) {
    assert.equal(badge.label, `PR · ${badge.exerciseName}`);
    assert.doesNotMatch(badge.label, /\d/);
  }
  assert.equal(
    prBadgeLabel({
      exerciseName: "Barbell Bench Press",
      weightKg: 90,
      reps: 8,
      unit: "lbs",
      showWeights: true,
    }).includes("lb"),
    true,
  );
});

test("empty or zero-set sessions stay shareable without invented volume or muscles", () => {
  const skipped = workout({
    status: "Completed",
    date: "2026-12-22",
    exercises: [
      lift({
        id: "ex-skip",
        exercise_name: "Barbell Bench Press",
        sets: 0,
        reps: 0,
        weight_used: 80,
      }),
    ],
  });
  const card = buildWorkoutShareCard({
    workout: skipped,
    title: "Push",
    sets: [{ workout_exercise_id: "ex-skip", reps: 0, weight_kg: 80, set_type: "working" }],
  });
  assert.equal(card.empty, true);
  assert.equal(card.volumeKg, 0);
  assert.equal(card.completedSets, 0);
  assert.equal(card.exerciseCount, 0);
  assert.deepEqual(card.activations, []);
  assert.deepEqual(card.prs, []);
  assert.equal(card.durationMin, 0);
  assert.equal(card.title, "Push");
  assert.equal(card.brand.tagline, SHARE_BRAND.tagline);
  assert.equal(card.brand.domain, "zyncprotocol.com");
  assert.ok(card.formattedDate.length > 0);

  const noLifts = buildWorkoutShareCard({
    workout: workout({ status: "Completed", date: "2026-12-22", exercises: [] }),
  });
  assert.equal(noLifts.empty, true);
  assert.equal(noLifts.title, "Session");
});

test("warmup and unclassified sets do not count as share volume", () => {
  assert.equal(isShareWorkingSet({ workout_exercise_id: "x", reps: 8, set_type: "warmup" }), false);
  assert.equal(isShareWorkingSet({ workout_exercise_id: "x", reps: 8, set_type: "working" }), true);
  assert.equal(isShareWorkingSet({ workout_exercise_id: "x", reps: 0, set_type: "working" }), false);
});

test("share card builder does not duplicate Muscle Intelligence classification", () => {
  const src = read("src/lib/shareCard.ts");
  assert.match(src, /resolveIdentity/);
  assert.match(src, /muscleCredits/);
  assert.match(src, /FACE_DRAWN/);
  assert.doesNotMatch(src, /CLASSIFICATION_REGISTRY/);
  assert.doesNotMatch(src, /muscle-class-/);
  assert.equal(CLASSIFICATION_VERSION, "muscle-class-1.0.0");
});
