import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

import { defaultQuickReplies } from "../src/lib/coachReplies.ts";
import {
  coachStyleBlock,
  sanitizeCoachTone,
} from "../src/lib/coachStyle.ts";
import {
  exerciseFitsEquipment,
  swapBlockedExercises,
} from "../src/lib/liftSwaps.ts";
import { trimExercisesToMinutes } from "../src/lib/sessionDuration.ts";
import type { TrainerExercise } from "../src/services/ai/types.ts";

const root = path.resolve(import.meta.dirname, "..");

test("sanitizeCoachTone allowlists the three ids and drops everything else", () => {
  assert.equal(sanitizeCoachTone("motivador"), "motivador");
  assert.equal(sanitizeCoachTone("directo"), "directo");
  assert.equal(sanitizeCoachTone("tranquilo"), "tranquilo");
  assert.equal(sanitizeCoachTone("aggressive"), null);
  assert.equal(sanitizeCoachTone(""), null);
  assert.equal(sanitizeCoachTone(undefined), null);
  assert.equal(sanitizeCoachTone({ tone: "motivador" }), null);
});

test("coachStyleBlock is wording-only and omitted for unknown tones", () => {
  assert.equal(coachStyleBlock(null), "");
  assert.equal(coachStyleBlock("nope" as never), "");
  const motivador = coachStyleBlock("motivador");
  const directo = coachStyleBlock("directo");
  const tranquilo = coachStyleBlock("tranquilo");
  for (const block of [motivador, directo, tranquilo]) {
    assert.match(block, /STYLE \(wording only\)/);
    assert.match(block, /never changes exercises/);
  }
  assert.match(motivador, /warm and energetic/);
  assert.match(directo, /direct and concise/);
  assert.match(tranquilo, /calm and reassuring/);
  assert.notEqual(motivador, directo);
  assert.notEqual(directo, tranquilo);
});

test("default quick replies are in Latin American Spanish or English by language", () => {
  assert.deepEqual(defaultQuickReplies("es"), [
    "Se ve bien, ¡vamos!",
    "Solo tengo 20 minutos",
    "Necesito un día de descanso",
  ]);
  assert.deepEqual(defaultQuickReplies("en"), [
    "Looks good, let's go",
    "I've only got 20 minutes",
    "I need a rest day",
  ]);
});

test("swapBlockedExercises replaces gym-only lifts when the athlete has dumbbells", () => {
  const proposed: TrainerExercise[] = [
    {
      exercise_name: "Barbell Bench Press",
      sets: 4,
      reps: 8,
      time_minutes: null,
      target_muscles: ["chest"],
    },
  ];
  const next = swapBlockedExercises(proposed, new Set(), ["chest"], ["dumbbells"]);
  assert.ok(next.length >= 1);
  for (const exercise of next) {
    assert.equal(exerciseFitsEquipment(exercise.exercise_name, ["dumbbells"]), true);
    assert.doesNotMatch(exercise.exercise_name, /barbell/i);
  }
});

test("trimExercisesToMinutes drops accessories and never adds sets", () => {
  const exercises = [
    { exercise_name: "Push-Up", sets: 4, reps: 10, time_minutes: null },
    { exercise_name: "Inverted Row", sets: 4, reps: 10, time_minutes: null },
    { exercise_name: "Lunge", sets: 3, reps: 12, time_minutes: null },
    { exercise_name: "Plank", sets: 3, reps: 12, time_minutes: null },
  ];
  const trimmed = trimExercisesToMinutes(exercises, 20);
  assert.ok(trimmed.length <= 3);
  for (const [index, exercise] of trimmed.entries()) {
    const before = exercises[index];
    if (before && exercise.exercise_name === before.exercise_name) {
      assert.ok((exercise.sets ?? 0) <= (before.sets ?? 0));
    }
  }
});

test("trainer and app prompts both include equipment, time, swap, body, muscle ids, and STYLE", () => {
  const trainer = readFileSync(path.join(root, "supabase/functions/trainer/index.ts"), "utf8");
  const prompt = readFileSync(path.join(root, "src/services/ai/prompt.ts"), "utf8");

  assert.match(trainer, /Only prescribe movements that fit available equipment/);
  assert.match(trainer, /Honour time constraints/);
  assert.match(trainer, /If they ask to swap or skip a lift, change the main movement/);
  assert.match(trainer, /function bodyLine/);
  assert.match(trainer, /Athlete first name/);
  assert.match(trainer, /chest, back, lats, shoulders, biceps, triceps, forearms, core, glutes, quads, hamstrings, calves/);
  assert.match(trainer, /styleBlock\(context\.coach_tone\)/);
  assert.match(trainer, /COACH_TONES/);
  assert.match(trainer, /STYLE \(wording only\)/);
  assert.match(trainer, /safeDisplayName/);

  assert.match(prompt, /Only prescribe movements that fit available equipment/);
  assert.match(prompt, /Honour time constraints/);
  assert.match(prompt, /coachStyleBlock\(context\.coach_tone\)/);
  assert.match(prompt, /function nameLine/);
  assert.match(prompt, /Athlete first name/);

  const styleCallAt = trainer.indexOf("styleBlock(context.coach_tone)");
  const restAt = trainer.indexOf("restTurnDirective");
  const languageAt = trainer.indexOf("languageInstruction(restOpen");
  assert.ok(styleCallAt > restAt, "STYLE is applied after rest rules");
  assert.ok(languageAt > styleCallAt, "language comes after STYLE");
});
