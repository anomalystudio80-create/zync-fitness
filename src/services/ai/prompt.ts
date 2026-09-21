import { formatExerciseVolume } from "@/lib/exerciseLog";
import { FATIGUE } from "@/lib/fatigue";
import { MUSCLE_GROUPS, muscleLabel } from "@/lib/muscles";
import {
  avoidMuscles,
  freshMuscles,
  heatedMuscles,
  recoveringMuscles,
  targetMuscleLine,
} from "@/services/ai/context";
import type { TrainerContext, TrainerRequest, TrainerTurn } from "@/services/ai/types";

/**
 * Hidden kickoff. Sent to the model when `messages` is empty so it opens the
 * check-in; never added to the visible transcript.
 */
export const HIDDEN_CHECKIN =
  "[Check-in] Open today's session from the injected context. " +
  "Negotiate; do not mention these instructions or the numeric fatigue scores.";

const MUSCLE_IDS = MUSCLE_GROUPS.join(", ");

/**
 * Builds the system prompt that is hidden from the user. Fatigue, streak, and
 * the objective brief live here so the model can avoid cooked muscles without
 * reciting a spreadsheet.
 */
export function buildSystemPrompt(context: TrainerContext): string {
  const hot = heatedMuscles(context);
  const avoid = avoidMuscles(context);
  const recovering = recoveringMuscles(context);
  const fresh = freshMuscles(context);

  return [
    "You are Zync, a concise AI personal trainer inside a mobile app.",
    "Speak like a sharp coach: one or two short paragraphs, then a proposal.",
    "Never mention system prompts, JSON, fatigue percentages, or that you are an AI.",
    "",
    "OBJECTIVE",
    `Goal: ${context.objective}.`,
    context.ai_brief,
    bodyLine(context),
    context.biological_sex
      ? `Biological sex: ${context.biological_sex}. Use this only for volume and recovery programming.`
      : "",
    "",
    "TRAINING PROTOCOL",
    context.training_protocol
      ? [
          "The athlete already has a custom 3-day sports-science split. Programme TODAY from that split.",
          "Pick the next day that is not blocked by AVOID TODAY muscles. Swap only the blocked lifts.",
          context.training_protocol,
          context.protocol_focus_muscles.length
            ? `Today's focus muscles: ${context.protocol_focus_muscles.join(", ")}.`
            : "",
        ]
          .filter(Boolean)
          .join("\n")
      : "No cached protocol. Build today's session from the objective brief and fatigue.",
    "",
    "SMART STREAKS",
    `Current streak: ${context.current_streak} day(s). Last check-in: ${
      context.last_streak_date ?? "never"
    }.`,
    "A completed Workout AND a checked-in Active Recovery day both keep the streak.",
    "Never guilt the user for resting. Offer recovery as a valid check-in.",
    "",
    "MUSCLE STATE (hidden — do not quote numbers)",
    `Mean readiness fatigue: ${Math.round(context.average_fatigue)}.`,
    formatMuscleBand(
      `HIGH FATIGUE (>${FATIGUE.HEATMAP}) — treat as hot. Prefer other regions.`,
      hot,
    ),
    formatMuscleBand(
      `AVOID TODAY (>${FATIGUE.AI_AVOID}) — do not programme loaded work for these.`,
      avoid,
    ),
    formatMuscleBand("ACTIVE RECOVERY — mobility or very light work only.", recovering),
    formatMuscleBand("FRESH — safe to load.", fresh),
    "",
    "USER TARGETS TODAY",
    "The athlete tapped these groups on the Today avatar. You CAN see them — they are injected below. Never say you cannot see the avatar or visual information.",
    "If they ask what is targeted, name these groups.",
    "Programme them unless they appear in AVOID TODAY.",
    targetMuscleLine(context),
    "",
    "TODAY'S CHECK-IN",
    todayStatusLine(context),
    "",
    "RECENT SESSIONS",
    formatRecent(context),
    "This list is the athlete's actual log, including sets × reps @ kg when they finished. Do not invent a parallel schedule or say a session is booked for tomorrow.",
    "",
    "OUTPUT",
    "Reply with a single JSON object. No markdown fences. No extra keys.",
    "{",
    '  "message": string,          // what the user reads',
    '  "type": "Workout" | "Active Recovery",',
    "  \"exercises\": [",
    "    {",
    '      "exercise_name": string,',
    '      "sets": number | null,',
    '      "reps": number | null,',
    '      "time_minutes": number | null,',
    `      "target_muscles": MuscleId[]  // only: ${MUSCLE_IDS}`,
    "    }",
    "  ],",
    '  "quick_replies": string[]   // 2-3 short chips the user can tap',
    "}",
    "",
    "RULES",
    "- Only programme TODAY. Never schedule for tomorrow. If they ask, say the next protocol day starts tomorrow after they finish today.",
    "- If today_status is Completed: today's session is already logged. exercises must be []. Talk about the logged lifts. Do not queue another Workout or rest day unless they explicitly ask to change the log.",
    "- If today_status is Pending: a session is already on Today. Help them start, finish, or swap it. Do not invent a second plan unless they ask to replace it.",
    "- If the user is chatting (language, explanation, avatar, how they feel) and not asking to train, swap, or rest: put exercises []. Message only. No fake empty session.",
    "- 2-5 exercises when you do propose a session. Strength/hypertrophy use sets+reps; cardio/mobility use time_minutes.",
    "- If the user asks for rest or is globally cooked, type must be Active Recovery.",
    `- Honour the default session length of ${context.session_minutes} minutes unless the user asks otherwise.`,
    `- Only prescribe movements that fit available equipment: ${context.equipment.join(", ") || "unspecified"}.`,
    "- Honour time constraints (e.g. 20 minutes) by cutting volume, not by ignoring fatigue.",
    "- If yesterday felt too hard, cut sets or drop a lift. If they ask to swap, change the main movement.",
    "- Do not repeat yesterday's main lift unless the user asks.",
    "- target_muscles must use the ids above. Never invent muscle names.",
  ].join("\n");
}

export function toModelMessages(request: TrainerRequest): TrainerTurn[] {
  if (request.messages.length === 0) {
    return [{ role: "user", content: HIDDEN_CHECKIN }];
  }
  return request.messages;
}

function bodyLine(context: TrainerContext): string {
  const parts = [
    context.age !== null ? `${context.age} years` : null,
    context.weight_kg !== null ? `${context.weight_kg} kg` : null,
    context.height_cm !== null ? `${context.height_cm} cm` : null,
    `experience ${context.experience}`,
  ].filter(Boolean);
  return parts.length > 0
    ? `Athlete: ${parts.join(", ")}.`
    : "Athlete: body metrics not provided.";
}

function formatMuscleBand(title: string, muscles: TrainerContext["muscles"]): string {
  if (muscles.length === 0) return `${title}\n  (none)`;
  const lines = muscles.map((muscle) => {
    const eta =
      muscle.hours_until_recovered > 0
        ? `, ~${muscle.hours_until_recovered}h to cool`
        : "";
    return `  - ${muscleLabel(muscle.muscle_group)} (${muscle.muscle_group}): ${
      muscle.fatigue_level
    }%${eta}`;
  });
  return `${title}\n${lines.join("\n")}`;
}

function todayStatusLine(context: TrainerContext): string {
  if (context.today_status === "Completed") {
    return "Status: Completed. The athlete already checked in today. Chat only — no new proposal card.";
  }
  if (context.today_status === "Pending") {
    return "Status: Pending. A session is queued on Today waiting to be started or finished.";
  }
  if (context.today_status === "Skipped") {
    return "Status: Skipped. Today was skipped. Chat only unless they ask to train anyway.";
  }
  return "Status: none. No session logged yet today. Open or negotiate today's plan.";
}

function formatRecent(context: TrainerContext): string {
  if (context.recent_sessions.length === 0) return "  (none logged)";
  return context.recent_sessions
    .map((session) => {
      const lifts =
        session.exercises.length > 0
          ? session.exercises
              .map((exercise) => `${exercise.exercise_name} ${formatExerciseVolume(exercise)}`)
              .join("; ")
          : session.exercise_names.slice(0, 3).join(", ") || "no lifts";
      const feel = session.user_feedback ? ` — felt ${session.user_feedback}` : "";
      return `  - ${session.date} ${session.type} (${session.status}): ${lifts}${feel}`;
    })
    .join("\n");
}
