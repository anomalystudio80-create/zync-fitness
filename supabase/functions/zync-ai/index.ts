/**
 * Zync sports-science Edge Function.
 *
 * Deploy: `supabase functions deploy zync-ai`
 * Secret: `supabase secrets set OPENAI_API_KEY=...`
 *
 * Body: { action: "generateProtocol" | "generateInsight", data: object }
 *
 * Deno cannot import from /src — keep prompts in lockstep with aiCoach.ts.
 */

import { corsHeaders } from "../_shared/cors.ts";
import {
  enforceAiQuota,
  languageInstruction,
  normalizeLanguage,
  requireUser,
} from "../_shared/auth.ts";

const OPENAI_URL = "https://api.openai.com/v1/chat/completions";
const MUSCLE_IDS =
  "chest, back, lats, shoulders, biceps, triceps, forearms, core, glutes, quads, hamstrings, calves";

type Action = "generateProtocol" | "generateInsight";

type RequestBody = {
  action?: Action;
  data?: unknown;
  language?: unknown;
};

type BioProfile = {
  biologicalSex?: string;
  primaryGoal?: string;
  fitnessLevel?: string;
  equipment?: string[];
};

type WorkoutData = {
  title?: string;
  volumeKg?: number;
  durationMin?: number;
  readinessBefore?: number;
  readinessAfter?: number;
  targetedMuscles?: string[];
  isRecovery?: boolean;
};

const PROTOCOL_SYSTEM = [
  "You are Zync's elite sports scientist. Programme like a high-performance coach, not a chatbot.",
  "Return a single JSON object. No markdown fences. No extra keys.",
  "Account for typical sex-specific recovery and volume tolerance as sports-science context, never as medical advice, and never as a stereotype about capability.",
  `target_muscles must use only these ids: ${MUSCLE_IDS}.`,
  "Hypertrophy: 8-12 reps, moderate-high volume. Strength: 3-6 reps, heavier compounds. Endurance: denser sets, 12-20 reps or aerobic work.",
  "Beginners get fewer exercises and more technique margin. Advanced athletes get more volume.",
  "Only programme movements the athlete can do with the listed equipment.",
  "full_gym may use barbells and machines. dumbbells without full_gym means dumbbells and bodyweight only. bodyweight alone means no external load.",
  "JSON shape:",
  "{",
  '  "split": [',
  "    {",
  '      "day": 1,',
  '      "title": string,',
  '      "focus": string,',
  '      "repRange": string,',
  '      "exercises": [{ "name": string, "sets": number, "reps": string, "target_muscles": string[] }]',
  "    }",
  "  ],",
  '  "recovery": { "strategy": string, "restDays": string, "notes": string }',
  "}",
  "split MUST contain exactly 3 days, numbered 1, 2, 3.",
].join("\n");

const INSIGHT_SYSTEM = [
  "You write Zync Flex Card insights: one punchy post-workout line.",
  'Return a JSON object: { "insight": string }.',
  "The insight MUST be exactly 6 words. Title case or sentence case is fine.",
  "Ground it in biological sex, the athlete's program goal, and what this session actually trained.",
  "No emojis. No quotes. No hashtags.",
].join("\n");

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  const auth = await requireUser(req);
  if (auth instanceof Response) return auth;

  try {
    const body = (await req.json()) as RequestBody;
    const apiKey = Deno.env.get("OPENAI_API_KEY");
    if (!apiKey) {
      return json({ error: "OPENAI_API_KEY is not set" }, 500);
    }

    if (body.action !== "generateProtocol" && body.action !== "generateInsight") {
      return json({ error: "Unknown action" }, 400);
    }

    const overQuota = await enforceAiQuota(auth.admin, auth.user.id, body.action);
    if (overQuota) return overQuota;

    if (body.action === "generateProtocol") {
      const content = await completeJson(
        apiKey,
        `${PROTOCOL_SYSTEM}\n\n${languageInstruction(normalizeLanguage(body.language))}`,
        protocolUserMessage(asRecord(body.data)),
        0.5,
      );
      return json(JSON.parse(content), 200);
    }

    if (body.action === "generateInsight") {
      const content = await completeJson(
        apiKey,
        `${INSIGHT_SYSTEM}\n\n${languageInstruction(normalizeLanguage(body.language))}`,
        insightUserMessage(asRecord(body.data)),
        0.7,
      );
      return json(JSON.parse(content), 200);
    }

    return json({ error: "Unknown action" }, 400);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return json({ error: message }, 400);
  }
});

async function completeJson(
  apiKey: string,
  system: string,
  user: string,
  temperature: number,
): Promise<string> {
  const openai = await fetch(OPENAI_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: Deno.env.get("OPENAI_MODEL") ?? "gpt-4o-mini",
      temperature,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
  });

  if (!openai.ok) {
    const detail = (await openai.text()).slice(0, 240);
    throw new Error(`OpenAI ${openai.status}: ${detail || openai.statusText}`);
  }

  const payload = (await openai.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = payload.choices?.[0]?.message?.content;
  if (!content) throw new Error("OpenAI returned an empty reply");
  return content;
}

function protocolUserMessage(data: Record<string, unknown>): string {
  const profile = (data.profile && typeof data.profile === "object"
    ? data.profile
    : data) as BioProfile;
  const listed = Array.isArray(data.equipment)
    ? data.equipment.filter((item) => typeof item === "string")
    : Array.isArray(profile.equipment)
      ? profile.equipment
      : [];
  const gear = listed.length > 0 ? listed.join(", ") : "full_gym, dumbbells, bodyweight";
  return [
    `Biological sex: ${profile.biologicalSex ?? "unspecified"}.`,
    `Primary goal: ${profile.primaryGoal ?? "unspecified"}.`,
    `Fitness level: ${profile.fitnessLevel ?? "unspecified"}.`,
    `Equipment: ${gear}.`,
    "Write a custom 3-day workout split with specific rep ranges and a targeted recovery strategy.",
    "Every exercise must be possible with that equipment.",
  ].join(" ");
}

function insightUserMessage(data: Record<string, unknown>): string {
  const profile = (data.profile && typeof data.profile === "object"
    ? (data.profile as BioProfile)
    : data) as BioProfile;
  const workout = (data.workout && typeof data.workout === "object"
    ? (data.workout as WorkoutData)
    : data) as WorkoutData;
  const muscles = Array.isArray(workout.targetedMuscles) && workout.targetedMuscles.length > 0
    ? workout.targetedMuscles.join(", ")
    : "none listed";
  return [
    `Sex: ${profile.biologicalSex ?? "unspecified"}.`,
    `Goal: ${profile.primaryGoal ?? "unspecified"}.`,
    `Level: ${profile.fitnessLevel ?? "unspecified"}.`,
    `Session: ${workout.title ?? "Session"}.`,
    workout.isRecovery ? "This was active recovery." : "This was a loaded session.",
    `Volume ${workout.volumeKg ?? 0} kg, ${workout.durationMin ?? 0} min.`,
    `Readiness ${workout.readinessBefore ?? 0} to ${workout.readinessAfter ?? 0}.`,
    `Muscles: ${muscles}.`,
  ].join(" ");
}

function asRecord(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

function json(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
