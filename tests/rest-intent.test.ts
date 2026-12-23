import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

import {
  detectRestRequest,
  enforceRestReply,
  restFallbackReply,
} from "../src/lib/restIntent.ts";

const root = path.resolve(import.meta.dirname, "..");

test("server and app copies of restIntent stay in lockstep", () => {
  const body = (file: string) =>
    readFileSync(path.join(root, file), "utf8").split("\n").slice(1).join("\n");
  assert.equal(
    body("src/lib/restIntent.ts"),
    body("supabase/functions/_shared/restIntent.ts"),
  );
});

test("English rest requests are detected", () => {
  for (const text of [
    "I need a rest day",
    "i need a rest day",
    "I'll take the rest day",
    "Can I take a day off?",
    "I want to rest today",
    "skip today please",
    "I don't want to train today",
    "need some recovery",
  ]) {
    const result = detectRestRequest(text);
    assert.equal(result.rest, true, text);
    assert.equal(result.language, "en", text);
  }
});

test("Spanish rest requests are detected as Spanish", () => {
  for (const text of [
    "necesito descansar",
    "Necesito un día de descanso",
    "hoy quiero un dia de descanso",
    "Me tomo el descanso",
    "no quiero entrenar hoy",
    "prefiero descansar hoy",
    "día libre por favor",
  ]) {
    const result = detectRestRequest(text);
    assert.equal(result.rest, true, text);
    assert.equal(result.language, "es", text);
  }
});

test("questions about rest and change-of-mind are not rest requests", () => {
  for (const text of [
    "Looks good, let's go",
    "Actually, I want to train",
    "Mejor sí quiero entrenar",
    "how long should I rest between sets?",
    "what should I eat on a rest day?",
    "¿cuánto descanso entre series?",
    "Swap the main lift",
    "I've only got 20 minutes",
    "how is my recovery looking?",
    "hoy toca Push",
    "mi split es PPL",
    "Se ve bien, ¡vamos!",
    "",
    null,
  ]) {
    assert.equal(detectRestRequest(text as string | null).rest, false, String(text));
  }
});

const pushReply = {
  message: "Day 1 Push is queued: Bench Press 4x8, Overhead Press 3x10.",
  type: "Workout",
  exercises: [
    { exercise_name: "Bench Press", sets: 4, reps: 8, time_minutes: null, target_muscles: ["chest"] },
    { exercise_name: "Overhead Press", sets: 3, reps: 10, time_minutes: null, target_muscles: ["shoulders"] },
  ],
  quick_replies: ["Looks good, let's go"],
};

test("a Workout reply to a rest request becomes Active Recovery (the push-day bug)", () => {
  const fixed = enforceRestReply(pushReply, {
    language: "en",
    planLiftNames: ["Bench Press", "Overhead Press"],
  });
  assert.equal(fixed.type, "Active Recovery");
  assert.doesNotMatch(fixed.message, /push|bench/i);
  assert.ok(fixed.exercises.length >= 2);
  for (const exercise of fixed.exercises) {
    assert.equal(exercise.sets, null);
    assert.ok((exercise.time_minutes ?? 0) > 0);
    assert.notEqual(exercise.exercise_name, "Bench Press");
  }
});

test("the fallback answers in Spanish when asked in Spanish", () => {
  const fixed = enforceRestReply(pushReply, { language: "es", planLiftNames: ["Bench Press"] });
  assert.equal(fixed.type, "Active Recovery");
  assert.match(fixed.message, /descanso/i);
  assert.doesNotMatch(fixed.message, /Hoy toca descanso/);
  assert.match(fixed.message, /Descanso, entonces/);
  assert.ok(fixed.quick_replies.includes("Me tomo el descanso"));
  assert.equal(fixed.exercises[0]?.exercise_name, "Caminata suave");
});

test("an Active Recovery reply is kept but loses today's planned lifts", () => {
  const fixed = enforceRestReply(
    {
      message: "Take it easy today.",
      type: "Active Recovery",
      exercises: [
        { exercise_name: "Bench Press", sets: 3, reps: 8, time_minutes: null, target_muscles: ["chest"] },
        { exercise_name: "Cat-Cow", sets: null, reps: null, time_minutes: 5, target_muscles: ["back"] },
      ],
      quick_replies: ["I'll take the rest day"],
    },
    { language: "en", planLiftNames: ["bench press"] },
  );
  assert.equal(fixed.message, "Take it easy today.");
  assert.deepEqual(fixed.exercises.map((exercise) => exercise.exercise_name), ["Cat-Cow"]);
});

test("an Active Recovery reply with no items gets default light work so it can be logged", () => {
  const fixed = enforceRestReply(
    { message: "Rest up.", type: "Active Recovery", exercises: [], quick_replies: [] },
    { language: "en", sessionMinutes: 20 },
  );
  assert.equal(fixed.exercises.length, 3);
  assert.equal(fixed.exercises[0]?.time_minutes, 10);
  assert.ok(fixed.quick_replies.length > 0);
});

test("restFallbackReply uses only valid muscle ids", () => {
  const valid = new Set([
    "chest", "back", "lats", "shoulders", "biceps", "triceps", "forearms",
    "core", "glutes", "quads", "hamstrings", "calves",
  ]);
  for (const language of ["en", "es"] as const) {
    for (const exercise of restFallbackReply(language).exercises) {
      for (const muscle of exercise.target_muscles) assert.ok(valid.has(muscle), muscle);
    }
  }
});
