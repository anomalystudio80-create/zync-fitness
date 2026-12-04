import assert from "node:assert/strict";
import { test } from "node:test";

import {
  asksToChangeSession,
  groundTrainerReply,
  requestedSessionMinutes,
} from "../src/services/ai/todayPlan.ts";
import type { TodayPlan, TrainerResponse } from "../src/services/ai/types.ts";

const pendingPlan: TodayPlan = {
  protocol_day: 1,
  protocol_title: "Empuje",
  other_titles: ["Tirón", "Piernas"],
  status: "Pending",
  type: "Workout",
  exercises: [
    {
      exercise_name: "Press de banca",
      sets: 3,
      reps: 10,
      weight_used: null,
      time_minutes: null,
      target_muscles: ["chest"],
    },
  ],
  user_feedback: null,
};

function proposal(message = "Te cambié el press."): TrainerResponse {
  return {
    message,
    type: "Workout",
    exercises: [
      {
        exercise_name: "Press con mancuernas",
        sets: 3,
        reps: 10,
        time_minutes: null,
        target_muscles: ["chest"],
      },
    ],
    quick_replies: ["Se ve bien, vamos"],
  };
}

test("asksToChangeSession catches Spanish swap, time, and pain requests", () => {
  const shouldMatch = [
    "no tengo esta máquina",
    "no tengo barra",
    "no quiero hacer esto",
    "no quiero hacer sentadillas",
    "no puedo hacer este press",
    "tengo 20 minutos",
    "tengo 30 minutos",
    "solo tengo 15 min",
    "hoy tengo poco tiempo",
    "no tengo ese equipo",
    "me duele la rodilla",
    "cámbiame el press",
    "esta máquina no está",
    "sin barra hoy",
  ];
  for (const phrase of shouldMatch) {
    assert.equal(asksToChangeSession(phrase), true, phrase);
  }

  const shouldNot = [
    "qué hago hoy",
    "cómo se siente el plan",
    "gracias",
    null,
  ];
  for (const phrase of shouldNot) {
    assert.equal(asksToChangeSession(phrase), false, String(phrase));
  }
});

test("requestedSessionMinutes reads stated caps and rejects junk", () => {
  assert.equal(requestedSessionMinutes("tengo 30 minutos"), 30);
  assert.equal(requestedSessionMinutes("solo 20 min"), 20);
  assert.equal(requestedSessionMinutes("Give me 15 minutes"), 15);
  assert.equal(requestedSessionMinutes("hola"), null);
  assert.equal(requestedSessionMinutes("2 min"), null);
  assert.equal(requestedSessionMinutes(null), null);
});

test("groundTrainerReply keeps a swap proposal when the athlete asked in Spanish", () => {
  const response = proposal();
  const kept = groundTrainerReply(response, "no tengo esta máquina", pendingPlan);
  assert.equal(kept.exercises.length, 1);
  assert.equal(kept.exercises[0]?.exercise_name, "Press con mancuernas");

  const stripped = groundTrainerReply(response, "qué hago hoy", pendingPlan);
  assert.equal(stripped.exercises.length, 0);
  assert.match(stripped.message, /Empuje|Press de banca|pending|plan/i);
});
