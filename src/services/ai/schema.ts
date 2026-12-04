import { getLanguage } from "@/i18n";
import { defaultQuickReplies } from "@/lib/coachReplies";
import { swapBlockedExercises } from "@/lib/liftSwaps";
import { trimExercisesToMinutes } from "@/lib/sessionDuration";
import { describeTodayPlan } from "@/services/ai/todayPlan";
import { normalizeMuscleGroups } from "@/lib/muscles";
import { avoidMuscles } from "@/services/ai/context";
import type {
  TrainerContext,
  TrainerExercise,
  TrainerResponse,
} from "@/services/ai/types";
import { WORKOUT_TYPES, type WorkoutType } from "@/types/database";

/**
 * Turns a model string into a TrainerResponse. Models wrap JSON in fences,
 * invent muscle names, and occasionally load a cooked group — all of that is
 * normalised here so the UI and the database never see garbage.
 */
export function parseTrainerResponse(
  raw: string,
  context: TrainerContext,
): TrainerResponse {
  const parsed = JSON.parse(extractJson(raw)) as unknown;
  if (!parsed || typeof parsed !== "object") {
    throw new Error("Trainer returned a non-object");
  }

  const record = parsed as Record<string, unknown>;
  const message =
    asString(record.message) ||
    asString(record.text) ||
    describeTodayPlan(context.today_plan);
  if (!message) throw new Error("Trainer reply was missing a message");

  const type = asWorkoutType(record.type);
  const exercises = asExercises(record.exercises);
  const quick_replies = asStringList(record.quick_replies);

  return sanitizeResponse(
    {
      message,
      type,
      exercises,
      quick_replies: quick_replies.length > 0 ? quick_replies.slice(0, 4) : defaultQuickReplies(getLanguage()),
    },
    context,
  );
}

function sanitizeResponse(
  response: TrainerResponse,
  context: TrainerContext,
): TrainerResponse {
  const avoid = new Set(avoidMuscles(context).map((muscle) => muscle.muscle_group));
  const prefer = context.target_muscles.length
    ? context.target_muscles
    : context.protocol_focus_muscles;

  if (context.today_status === "Completed" || context.today_status === "Skipped") {
    return {
      ...response,
      exercises: [],
    };
  }

  if (response.type === "Active Recovery") {
    return {
      ...response,
      exercises: capToSession(
        swapBlockedExercises(response.exercises, avoid, prefer, context.equipment).slice(0, 5),
        context.session_minutes,
      ),
    };
  }

  return {
    ...response,
    exercises: capToSession(
      swapBlockedExercises(response.exercises, avoid, prefer, context.equipment).slice(0, 5),
      context.session_minutes,
    ),
  };
}

function capToSession<T extends TrainerResponse["exercises"][number]>(
  exercises: T[],
  sessionMinutes: number | undefined,
): T[] {
  if (!sessionMinutes) return exercises;
  return trimExercisesToMinutes(exercises, sessionMinutes);
}

function extractJson(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) return fenced[1].trim();

  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start >= 0 && end > start) return trimmed.slice(start, end + 1);

  throw new Error("Trainer reply did not contain JSON");
}

function asString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function asWorkoutType(value: unknown): WorkoutType {
  if (typeof value === "string" && (WORKOUT_TYPES as readonly string[]).includes(value)) {
    return value as WorkoutType;
  }
  return "Workout";
}

function asExercises(value: unknown): TrainerExercise[] {
  if (!Array.isArray(value)) return [];

  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const record = item as Record<string, unknown>;
    const name = asString(record.exercise_name);
    if (!name) return [];

    const muscles = Array.isArray(record.target_muscles)
      ? normalizeMuscleGroups(record.target_muscles.map((entry) => String(entry)))
      : [];

    return [
      {
        exercise_name: name,
        sets: asOptionalInt(record.sets),
        reps: asOptionalInt(record.reps),
        time_minutes: asOptionalInt(record.time_minutes),
        target_muscles: muscles,
      },
    ];
  });
}

function asStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((entry): entry is string => typeof entry === "string")
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function asOptionalInt(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = typeof value === "number" ? value : Number.parseInt(String(value), 10);
  if (!Number.isFinite(parsed)) return null;
  return Math.max(0, Math.round(parsed));
}
