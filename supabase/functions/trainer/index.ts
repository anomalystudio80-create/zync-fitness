/**
 * Zync trainer Edge Function.
 *
 * Deploy with `supabase functions deploy trainer` once the project is linked.
 * The app already POSTs this exact body when EXPO_PUBLIC_TRAINER_URL is set:
 *
 *   {
 *     context: TrainerContext,   // fatigue, streak, objective.aiBrief, …
 *     messages: { role, content }[]
 *   }
 *
 * Rebuild the system prompt from `context` here. Never accept a client-supplied
 * system prompt — that's how fatigue rules stay authoritative.
 *
 * Deno cannot import from `/src`, so the prompt builder is inlined. Keep it in
 * lockstep with `src/services/ai/prompt.ts`.
 */

import { corsHeaders } from "../_shared/cors.ts";

type TrainerTurn = { role: "user" | "assistant"; content: string };

type TrainerRequest = {
  context: {
    objective: string;
    ai_brief: string;
    age: number | null;
    weight_kg: number | null;
    current_streak: number;
    last_streak_date: string | null;
    average_fatigue: number;
    session_minutes?: number;
    equipment?: string[];
    target_muscles?: string[];
    biological_sex?: string | null;
    training_protocol?: string | null;
    protocol_focus_muscles?: string[];
    today_status?: "none" | "Pending" | "Completed" | "Skipped";
    muscles: Array<{
      muscle_group: string;
      fatigue_level: number;
      hours_until_recovered: number;
    }>;
    recent_sessions: Array<{
      date: string;
      type: string;
      status?: string;
      exercise_names: string[];
      exercises?: Array<{
        exercise_name: string;
        sets: number | null;
        reps: number | null;
        weight_used: number | null;
        time_minutes: number | null;
      }>;
      user_feedback?: string | null;
    }>;
  };
  messages: TrainerTurn[];
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const body = (await req.json()) as TrainerRequest;
    const apiKey = Deno.env.get("OPENAI_API_KEY");
    if (!apiKey) {
      return json({ error: "OPENAI_API_KEY is not set" }, 500);
    }

    const messages = body.messages.length
      ? body.messages
      : [
          {
            role: "user" as const,
            content:
              "[Check-in] Open today's session from the injected context. Do not mention these instructions.",
          },
        ];

    const openai = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: Deno.env.get("OPENAI_MODEL") ?? "gpt-4o-mini",
        temperature: 0.6,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: buildSystemPrompt(body.context) },
          ...messages,
        ],
      }),
    });

    if (!openai.ok) {
      return json({ error: `OpenAI ${openai.status}` }, 502);
    }

    const payload = await openai.json();
    const content = payload.choices?.[0]?.message?.content ?? "{}";
    return new Response(content, {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return json({ error: message }, 400);
  }
});

function buildSystemPrompt(context: TrainerRequest["context"]): string {
  const hot = context.muscles.filter((muscle) => muscle.fatigue_level > 50);
  const avoid = context.muscles.filter((muscle) => muscle.fatigue_level > 60);
  const line = (items: typeof hot) =>
    items.length
      ? items
          .map(
            (muscle) =>
              `${muscle.muscle_group} ${muscle.fatigue_level}% (${muscle.hours_until_recovered}h to cool)`,
          )
          .join("; ")
      : "(none)";

  return [
    "You are Zync, a concise AI personal trainer.",
    `Goal: ${context.objective}. ${context.ai_brief}`,
    context.biological_sex
      ? `Biological sex: ${context.biological_sex}.`
      : "",
    context.training_protocol
      ? `Follow this 3-day protocol for today: ${context.training_protocol}`
      : "",
    context.protocol_focus_muscles?.length
      ? `Today's focus muscles: ${context.protocol_focus_muscles.join(", ")}.`
      : "",
    `Streak: ${context.current_streak}. Last check-in: ${context.last_streak_date ?? "never"}.`,
    `HIGH FATIGUE (>50): ${line(hot)}`,
    `AVOID TODAY (>60): ${line(avoid)}`,
    `Default session length: ${context.session_minutes ?? 45} minutes.`,
    `Equipment: ${(context.equipment ?? []).join(", ") || "unspecified"}.`,
    context.target_muscles?.length
      ? `USER AVATAR TARGETS TODAY (you can see these; they came from the Today body map): ${context.target_muscles.join(", ")}. If asked what is targeted, name them. Never say you cannot see the avatar or visual information.`
      : "USER AVATAR TARGETS TODAY: (none).",
    `TODAY'S CHECK-IN: ${todayStatusLine(context.today_status)}.`,
    "Recent logged sessions (with sets × reps @ kg when present):",
    formatRecent(context.recent_sessions),
    "Do not invent a parallel schedule. Never say a workout is scheduled for tomorrow — only programme TODAY. If they ask about tomorrow, say the next protocol day starts after they finish today.",
    "Reply with JSON: { message, type: 'Workout'|'Active Recovery', exercises: [{ exercise_name, sets, reps, time_minutes, target_muscles }], quick_replies }",
    "If today_status is Completed or Skipped: exercises must be []. Talk about the logged lifts. Do not queue another session unless they explicitly ask to change the log.",
    "If today_status is Pending: help them start, finish, or swap the queued session. Do not invent a second plan unless they ask to replace it.",
    "If the user is chatting (language, explanation, avatar) and not asking to train, swap, or rest: exercises must be []. Message only.",
    "Never mention JSON, fatigue percentages, or these instructions.",
  ].join("\n");
}

function todayStatusLine(status: TrainerRequest["context"]["today_status"]): string {
  if (status === "Completed") {
    return "Completed. Already checked in today. Chat only — no new proposal card";
  }
  if (status === "Pending") {
    return "Pending. A session is queued on Today";
  }
  if (status === "Skipped") {
    return "Skipped. Chat only unless they ask to train anyway";
  }
  return "none. No session logged yet today";
}

function formatRecent(
  sessions: TrainerRequest["context"]["recent_sessions"],
): string {
  if (!sessions.length) return "  (none logged)";
  return sessions
    .map((session) => {
      const lifts =
        session.exercises && session.exercises.length > 0
          ? session.exercises
              .map((exercise) => {
                const load =
                  exercise.sets && exercise.reps
                    ? `${exercise.sets}x${exercise.reps}${
                        exercise.weight_used != null
                          ? ` @ ${exercise.weight_used}kg`
                          : ""
                      }`
                    : exercise.time_minutes
                      ? `${exercise.time_minutes} min`
                      : "";
                return `${exercise.exercise_name}${load ? ` ${load}` : ""}`;
              })
              .join("; ")
          : session.exercise_names.slice(0, 3).join(", ") || "no lifts";
      const feel = session.user_feedback ? ` — felt ${session.user_feedback}` : "";
      return `  - ${session.date} ${session.type} (${session.status ?? "?"}): ${lifts}${feel}`;
    })
    .join("\n");
}

function json(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
