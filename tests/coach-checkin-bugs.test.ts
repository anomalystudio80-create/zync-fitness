import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

import {
  coachQuotaBannerState,
  coachRemainingCopy,
  isCoachExhaustedNotice,
} from "../src/lib/coachQuota.ts";
import { defaultQuickReplies } from "../src/lib/coachReplies.ts";
import { detectRestRequest } from "../src/lib/restIntent.ts";
import { hasActiveScheduledSession } from "../src/lib/scheduledSession.ts";
import { groundTrainerReply } from "../src/services/ai/todayPlan.ts";
import type { TodayPlan, TrainerResponse } from "../src/services/ai/types.ts";
import { t } from "../src/i18n/index.ts";
import i18n from "../src/i18n/index.ts";

const root = path.resolve(import.meta.dirname, "..");

const pendingPush: TodayPlan = {
  protocol_day: 1,
  protocol_title: "Push",
  other_titles: ["Pull", "Legs"],
  status: "Pending",
  type: "Workout",
  exercises: [
    {
      exercise_name: "Barbell Bench Press",
      sets: 3,
      reps: 8,
      weight_used: null,
      time_minutes: null,
      target_muscles: ["chest"],
    },
  ],
  user_feedback: null,
};

function restCard(message = "Hoy toca descanso."): TrainerResponse {
  return {
    message,
    type: "Active Recovery",
    exercises: [
      {
        exercise_name: "Easy Walk",
        sets: null,
        reps: null,
        time_minutes: 20,
        target_muscles: ["calves"],
      },
    ],
    quick_replies: ["Me tomo el descanso"],
  };
}

test("remaining banner and exhausted notice never show together", () => {
  assert.deepEqual(
    coachQuotaBannerState({ isPremium: false, remaining: 1, exhaustedNotice: true }),
    { kind: "hidden" },
  );
  assert.deepEqual(
    coachQuotaBannerState({ isPremium: false, remaining: 0, exhaustedNotice: false }),
    { kind: "hidden" },
  );
  assert.deepEqual(
    coachQuotaBannerState({ isPremium: false, remaining: 0, exhaustedNotice: true }),
    { kind: "hidden" },
  );
  assert.deepEqual(
    coachQuotaBannerState({ isPremium: false, remaining: 1, exhaustedNotice: false }),
    { kind: "remaining", count: 1 },
  );
  assert.deepEqual(
    coachQuotaBannerState({ isPremium: false, remaining: 3, exhaustedNotice: false }),
    { kind: "remaining", count: 3 },
  );
  assert.deepEqual(
    coachQuotaBannerState({ isPremium: true, remaining: 3, exhaustedNotice: false }),
    { kind: "hidden" },
  );
  assert.equal(
    isCoachExhaustedNotice(
      "Ya usaste tus mensajes gratis con el coach. Con Premium seguimos sin límite.",
      "Ya usaste tus mensajes gratis con el coach. Con Premium seguimos sin límite.",
    ),
    true,
  );
});

test("Spanish remaining copy uses singular and plural correctly", () => {
  assert.equal(coachRemainingCopy(1, "es"), "Te queda 1 mensaje gratis con el Coach");
  assert.equal(coachRemainingCopy(2, "es"), "Te quedan 2 mensajes gratis con el Coach");
  assert.doesNotMatch(coachRemainingCopy(1, "es"), /Te quedan 1 mensajes/);
  assert.equal(coachRemainingCopy(1, "en"), "1 free Coach message left");
  assert.equal(coachRemainingCopy(3, "en"), "3 free Coach messages left");
});

test("i18n paywall.coachRemaining pluralizes in Spanish", async () => {
  const previous = i18n.language;
  await i18n.changeLanguage("es");
  try {
    assert.equal(t("paywall.coachRemaining", { count: 1 }), "Te queda 1 mensaje gratis con el Coach");
    assert.equal(t("paywall.coachRemaining", { count: 2 }), "Te quedan 2 mensajes gratis con el Coach");
  } finally {
    await i18n.changeLanguage(previous.startsWith("es") ? "es" : "en");
  }
});

test("stating an active split is not a rest request", () => {
  for (const text of [
    "hoy toca Push",
    "hoy toca Empuje",
    "mi split es PPL",
    "cuánto descanso entre series",
    "Se ve bien, ¡vamos!",
    "el descanso de hoy no es, toca Push",
  ]) {
    assert.equal(detectRestRequest(text).rest, false, text);
  }
});

test("explicit rest requests still fire", () => {
  assert.equal(detectRestRequest("Necesito un día de descanso").rest, true);
  assert.equal(detectRestRequest("necesito descansar").rest, true);
  assert.equal(detectRestRequest("Me tomo el descanso").rest, true);
  assert.equal(detectRestRequest("I need a rest day").rest, true);
});

test("an active scheduled workout is not overwritten with a rest-day card", () => {
  assert.equal(hasActiveScheduledSession(pendingPush), true);
  assert.equal(
    hasActiveScheduledSession({
      type: "Workout",
      status: "none",
      exercises: [],
      protocol_title: "Push",
    }),
    true,
  );
  assert.equal(
    hasActiveScheduledSession({
      type: "Active Recovery",
      status: "Pending",
      exercises: [],
      protocol_title: null,
    }),
    false,
  );

  const grounded = groundTrainerReply(restCard(), "hoy toca Push, mi split es PPL", pendingPush);
  assert.equal(grounded.type, "Workout");
  assert.equal(grounded.exercises.length, 0);
  assert.doesNotMatch(grounded.message, /Hoy toca descanso/);
  assert.doesNotMatch(grounded.message, /Registrar día de descanso/);
});

test("an explicit rest ask on a training day still becomes Active Recovery", () => {
  const grounded = groundTrainerReply(
    restCard("Toma el día."),
    "Necesito un día de descanso",
    pendingPush,
  );
  assert.equal(grounded.type, "Active Recovery");
  assert.ok(grounded.exercises.length > 0);
});

test("go chip is Se ve bien, ¡vamos! and ívamos is gone", () => {
  assert.equal(t("chat.qr.go"), "Se ve bien, ¡vamos!");
  assert.deepEqual(defaultQuickReplies("es")[0], "Se ve bien, ¡vamos!");
  const files = [
    "src/i18n/es.ts",
    "src/lib/coachReplies.ts",
    "tests/coach-proposals.test.ts",
    "tests/today-plan.test.ts",
  ];
  for (const file of files) {
    const body = readFileSync(path.join(root, file), "utf8");
    assert.doesNotMatch(body, /ívamos/, file);
  }
  const es = readFileSync(path.join(root, "src/i18n/es.ts"), "utf8");
  assert.match(es, /Se ve bien, ¡vamos!/);
});
