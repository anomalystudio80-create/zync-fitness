import assert from "node:assert/strict";
import { test } from "node:test";

import {
  EXERCISE_LIBRARY,
  generateRoutineFromSplit,
  liftPrimaryMuscle,
  pickLiftsForFocus,
  SPLIT_OPTIONS,
  splitDayBlueprints,
} from "../src/lib/routines/index.ts";
import type { Equipment } from "../src/types/database.ts";

const EQUIPMENT_PROFILES: Equipment[][] = [
  ["full_gym"],
  ["dumbbells"],
  ["bodyweight"],
  ["dumbbells", "bodyweight"],
];

test("pickLiftsForFocus never returns a lift whose primary is outside the focus", () => {
  const focus = ["shoulders", "biceps", "triceps", "forearms"] as const;
  for (const equipment of EQUIPMENT_PROFILES) {
    const lifts = pickLiftsForFocus([...focus], equipment, 6);
    assert.ok(lifts.length > 0, `equipment ${equipment.join("+")}`);
    const ids = new Set(lifts.map((lift) => lift.id));
    assert.equal(ids.size, lifts.length, "no duplicate lifts");
    for (const lift of lifts) {
      assert.ok(
        focus.includes(liftPrimaryMuscle(lift)),
        `${lift.id} primary ${liftPrimaryMuscle(lift)} not in focus`,
      );
    }
    assert.ok(!lifts.some((lift) => lift.id === "barbell_bench_press"));
    assert.ok(!lifts.some((lift) => lift.id === "back_squat"));
  }
});

test("arms+core focus never picks squat or bench", () => {
  const focus = ["biceps", "triceps", "forearms", "core"] as const;
  const lifts = pickLiftsForFocus([...focus], ["full_gym"], 8);
  assert.ok(lifts.length >= 4);
  for (const lift of lifts) {
    assert.ok(focus.includes(liftPrimaryMuscle(lift)), lift.id);
  }
  assert.ok(!lifts.some((lift) => lift.id.includes("squat")));
  assert.ok(!lifts.some((lift) => lift.id === "barbell_bench_press"));
});

test("every generated split × day × equipment keeps primaries on focus", () => {
  for (const option of SPLIT_OPTIONS) {
    for (const equipment of EQUIPMENT_PROFILES) {
      for (const trainingDays of option.dayChoices) {
        const routine = generateRoutineFromSplit({
          kind: option.kind,
          trainingDays,
          sessionMinutes: option.sessionMinutes,
          equipment,
        });
        const blueprints = splitDayBlueprints(option.kind, trainingDays);
        assert.equal(routine.days.length, blueprints.length, `${option.kind} day count`);
        for (let i = 0; i < routine.days.length; i += 1) {
          const day = routine.days[i]!;
          const focus = blueprints[i]!.muscles;
          const names = day.exercises.map((exercise) => exercise.name);
          assert.equal(new Set(names).size, names.length, `${option.kind} ${day.name} duplicates`);
          assert.ok(day.exercises.length > 0, `${option.kind} ${day.name} empty`);
          for (const exercise of day.exercises) {
            const primary = exercise.target_muscles[0];
            assert.ok(primary, `${exercise.name} missing primary`);
            assert.ok(
              focus.includes(primary),
              `${option.kind} ${day.name}: ${exercise.name} primary ${primary} ∉ [${focus.join(",")}]`,
            );
          }
        }
      }
    }
  }
});

test("library primaries are stable for focus filtering", () => {
  for (const lift of EXERCISE_LIBRARY) {
    assert.equal(liftPrimaryMuscle(lift), lift.target_muscles[0]);
  }
});
