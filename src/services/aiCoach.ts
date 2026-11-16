import { normalizeMuscleGroups } from "@/lib/muscles";
import { getSupabase, isSupabaseConfigured } from "@/services/supabase";
import type { Equipment } from "@/types/database";
import { getLanguage } from "@/i18n";

export const BIOLOGICAL_SEXES = ["male", "female"] as const;
export type BiologicalSex = (typeof BIOLOGICAL_SEXES)[number];

export const PRIMARY_GOALS = ["Hypertrophy", "Strength", "Endurance"] as const;
export type PrimaryGoal = (typeof PRIMARY_GOALS)[number];

export const FITNESS_LEVELS = ["beginner", "intermediate", "advanced"] as const;
export type FitnessLevel = (typeof FITNESS_LEVELS)[number];

export type BioProfile = {
  biologicalSex: BiologicalSex;
  primaryGoal: PrimaryGoal;
  fitnessLevel: FitnessLevel;
};

export type ProtocolExercise = {
  name: string;
  sets: number;
  reps: string;
  target_muscles: string[];
};

export type ProtocolDay = {
  day: number;
  title: string;
  focus: string;
  repRange: string;
  exercises: ProtocolExercise[];
};

export type TrainingProtocol = {
  split: [ProtocolDay, ProtocolDay, ProtocolDay];
  recovery: {
    strategy: string;
    restDays: string;
    notes: string;
  };
};

export type FlexCardWorkoutPayload = {
  title: string;
  volumeKg: number;
  durationMin: number;
  readinessBefore: number;
  readinessAfter: number;
  targetedMuscles: string[];
  isRecovery: boolean;
};

export class AiCoachError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AiCoachError";
  }
}

type ZyncAiAction = "generateProtocol" | "generateInsight";

/**
 * Builds a custom 3-day training protocol from the athlete's biological profile.
 * Live calls go through the `zync-ai` Edge Function. Network / parse failures
 * return the static template so onboarding never blocks.
 */
export async function generateTrainingProtocol(
  userProfile: BioProfile,
  equipment: Equipment[] = [],
): Promise<TrainingProtocol> {
  try {
    const payload = await invokeZyncAi("generateProtocol", {
      profile: userProfile,
      equipment,
    });
    return parseTrainingProtocol(asJsonString(payload));
  } catch {
    return fallbackTrainingProtocol(userProfile, equipment);
  }
}

/**
 * Six-word post-workout line. Falls back to a static template when the Edge
 * Function is unreachable or returns unusable JSON.
 */
export async function generateFlexCardInsight(
  userProfile: BioProfile,
  workoutData: FlexCardWorkoutPayload,
): Promise<string> {
  try {
    const payload = await invokeZyncAi("generateInsight", {
      profile: userProfile,
      workout: workoutData,
    });
    const insight = parseInsight(asJsonString(payload));
    if (!insight) throw new AiCoachError("Flex Card insight was empty");
    return insight;
  } catch {
    return fallbackFlexCardInsight(userProfile, workoutData);
  }
}

async function invokeZyncAi(
  action: ZyncAiAction,
  data: unknown,
): Promise<unknown> {
  if (!isSupabaseConfigured) {
    throw new AiCoachError("Supabase is not configured");
  }

  const { data: payload, error } = await getSupabase().functions.invoke("zync-ai", {
    body: { action, data, language: getLanguage() },
  });

  if (error) {
    throw new AiCoachError(error.message || "zync-ai invoke failed");
  }
  if (payload && typeof payload === "object" && "error" in payload) {
    const message = (payload as { error?: unknown }).error;
    throw new AiCoachError(
      typeof message === "string" && message.trim() ? message : "zync-ai returned an error",
    );
  }
  if (payload == null) {
    throw new AiCoachError("zync-ai returned an empty reply");
  }
  return payload;
}

/** Compact block the daily coach can follow instead of inventing a split. */
export function summarizeProtocol(protocol: TrainingProtocol): string {
  const days = protocol.split
    .map((day) => {
      const lifts = day.exercises
        .slice(0, 5)
        .map((exercise) => `${exercise.name} ${exercise.sets}x${exercise.reps}`)
        .join("; ");
      return `Day ${day.day} ${day.title} (${day.focus}, ${day.repRange}): ${lifts}`;
    })
    .join(" | ");
  return `${days} Recovery: ${protocol.recovery.strategy} ${protocol.recovery.restDays}`;
}

type ProtocolGear = "gym" | "dumbbell" | "bodyweight";

/** Full gym wins. Dumbbells beat a bodyweight-only list. Empty means the gym default. */
export function protocolGear(equipment: Equipment[] | undefined): ProtocolGear {
  if (!equipment || equipment.length === 0 || equipment.includes("full_gym")) return "gym";
  if (equipment.includes("dumbbells")) return "dumbbell";
  return "bodyweight";
}

const GEAR_LIFTS: Record<
  ProtocolGear,
  { push: [string, string, string]; pull: [string, string, string]; lower: [string, string, string] }
> = {
  gym: {
    push: ["Bench press", "Overhead press", "Triceps accessory"],
    pull: ["Row", "Pulldown or pull-up", "Biceps accessory"],
    lower: ["Squat pattern", "Hinge pattern", "Calf work"],
  },
  dumbbell: {
    push: ["Dumbbell bench press", "Dumbbell overhead press", "Dumbbell triceps extension"],
    pull: ["Dumbbell row", "Dumbbell pullover", "Dumbbell curl"],
    lower: ["Goblet squat", "Dumbbell Romanian deadlift", "Dumbbell calf raise"],
  },
  bodyweight: {
    push: ["Push-up", "Pike push-up", "Close-grip push-up"],
    pull: ["Inverted row", "Pull-up", "Chin-up"],
    lower: ["Bodyweight squat", "Single-leg hip hinge", "Calf raise"],
  },
};

export function fallbackTrainingProtocol(
  userProfile: BioProfile,
  equipment: Equipment[] = [],
): TrainingProtocol {
  const range =
    userProfile.primaryGoal === "Strength"
      ? "3-6"
      : userProfile.primaryGoal === "Endurance"
        ? "12-18"
        : "8-12";
  const sets = userProfile.fitnessLevel === "beginner" ? 3 : 4;
  const lifts = GEAR_LIFTS[protocolGear(equipment)];

  return {
    split: [
      {
        day: 1,
        title: "Push strength",
        focus: "Chest, shoulders, triceps",
        repRange: range,
        exercises: [
          {
            name: lifts.push[0],
            sets,
            reps: range,
            target_muscles: ["chest", "triceps", "shoulders"],
          },
          {
            name: lifts.push[1],
            sets,
            reps: range,
            target_muscles: ["shoulders", "triceps"],
          },
          {
            name: lifts.push[2],
            sets: 3,
            reps: range,
            target_muscles: ["triceps"],
          },
        ],
      },
      {
        day: 2,
        title: "Pull strength",
        focus: "Back, lats, biceps",
        repRange: range,
        exercises: [
          {
            name: lifts.pull[0],
            sets,
            reps: range,
            target_muscles: ["back", "lats", "biceps"],
          },
          {
            name: lifts.pull[1],
            sets,
            reps: range,
            target_muscles: ["lats", "biceps"],
          },
          {
            name: lifts.pull[2],
            sets: 3,
            reps: range,
            target_muscles: ["biceps"],
          },
        ],
      },
      {
        day: 3,
        title: "Lower body",
        focus: "Quads, glutes, hamstrings",
        repRange: range,
        exercises: [
          {
            name: lifts.lower[0],
            sets,
            reps: range,
            target_muscles: ["quads", "glutes", "core"],
          },
          {
            name: lifts.lower[1],
            sets,
            reps: range,
            target_muscles: ["hamstrings", "glutes"],
          },
          {
            name: lifts.lower[2],
            sets: 3,
            reps: range,
            target_muscles: ["calves"],
          },
        ],
      },
    ],
    recovery: {
      strategy:
        userProfile.biologicalSex === "female"
          ? "Prioritise sleep and slightly longer rest between heavy lower-body days."
          : "Sleep, protein, and 48 hours before repeating the same region.",
      restDays: "One full rest or active-recovery day after each training day when possible.",
      notes: `${userProfile.fitnessLevel} ${userProfile.primaryGoal} fallback protocol.`,
    },
  };
}

export function fallbackFlexCardInsight(
  userProfile: BioProfile,
  workout: FlexCardWorkoutPayload,
): string {
  if (workout.isRecovery) return "Recovery locked the streak in.";
  const muscle = workout.targetedMuscles[0];
  if (muscle) {
    const words = `${muscle} feeds ${userProfile.primaryGoal} today.`.split(" ");
    return words.slice(0, 6).join(" ");
  }
  return `${userProfile.primaryGoal} session in the bank.`;
}

export function isBiologicalSex(value: unknown): value is BiologicalSex {
  return value === "male" || value === "female";
}

export function isPrimaryGoal(value: unknown): value is PrimaryGoal {
  return (
    value === "Hypertrophy" || value === "Strength" || value === "Endurance"
  );
}

export function isFitnessLevel(value: unknown): value is FitnessLevel {
  return (
    value === "beginner" ||
    value === "intermediate" ||
    value === "advanced"
  );
}

export function isBioProfileComplete(
  bio: Partial<BioProfile> | null | undefined,
): bio is BioProfile {
  return Boolean(
    bio &&
      isBiologicalSex(bio.biologicalSex) &&
      isPrimaryGoal(bio.primaryGoal) &&
      isFitnessLevel(bio.fitnessLevel),
  );
}

export function parseTrainingProtocol(raw: string): TrainingProtocol {
  let parsed: unknown;
  try {
    parsed = JSON.parse(extractJson(raw));
  } catch {
    throw new AiCoachError("Protocol was not valid JSON");
  }
  if (!parsed || typeof parsed !== "object") {
    throw new AiCoachError("Protocol was not an object");
  }
  const record = parsed as Record<string, unknown>;
  const splitRaw = Array.isArray(record.split) ? record.split : [];
  const days = splitRaw.map(parseProtocolDay).filter((day): day is ProtocolDay => day !== null);
  if (days.length !== 3) {
    throw new AiCoachError("Protocol must contain exactly 3 days");
  }

  const recoveryRaw =
    record.recovery && typeof record.recovery === "object"
      ? (record.recovery as Record<string, unknown>)
      : {};

  return {
    split: [days[0], days[1], days[2]],
    recovery: {
      strategy: asNonEmpty(recoveryRaw.strategy) ?? "Sleep, protein, and easy movement on rest days.",
      restDays: asNonEmpty(recoveryRaw.restDays) ?? "Take a rest or recovery day between heavy sessions.",
      notes: asNonEmpty(recoveryRaw.notes) ?? "",
    },
  };
}

function parseProtocolDay(value: unknown, index: number): ProtocolDay | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const title = asNonEmpty(record.title);
  const focus = asNonEmpty(record.focus);
  const repRange = asNonEmpty(record.repRange) ?? asNonEmpty(record.rep_range);
  if (!title || !focus || !repRange) return null;

  const exercisesRaw = Array.isArray(record.exercises) ? record.exercises : [];
  const exercises = exercisesRaw
    .map(parseProtocolExercise)
    .filter((exercise): exercise is ProtocolExercise => exercise !== null);
  if (exercises.length === 0) return null;

  const dayNum = asPositiveInt(record.day) ?? index + 1;
  return {
    day: dayNum,
    title,
    focus,
    repRange,
    exercises,
  };
}

function parseProtocolExercise(value: unknown): ProtocolExercise | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const name = asNonEmpty(record.name) ?? asNonEmpty(record.exercise_name);
  if (!name) return null;
  const sets = asPositiveInt(record.sets) ?? 3;
  const reps = asNonEmpty(record.reps) ?? "8-12";
  const musclesRaw = Array.isArray(record.target_muscles)
    ? record.target_muscles.filter((entry): entry is string => typeof entry === "string")
    : [];
  const target_muscles = normalizeMuscleGroups(musclesRaw);
  return {
    name,
    sets,
    reps,
    target_muscles,
  };
}

function parseInsight(raw: string): string | null {
  try {
    const parsed = JSON.parse(extractJson(raw)) as unknown;
    if (typeof parsed === "string") return normalizeInsight(parsed);
    if (parsed && typeof parsed === "object") {
      const record = parsed as Record<string, unknown>;
      const insight = asNonEmpty(record.insight) ?? asNonEmpty(record.line);
      return insight ? normalizeInsight(insight) : null;
    }
  } catch {
    return normalizeInsight(raw);
  }
  return null;
}

function normalizeInsight(value: string): string {
  const cleaned = value.replace(/^["'\s]+|["'\s]+$/g, "").replace(/\s+/g, " ").trim();
  const words = cleaned.split(" ").filter(Boolean);
  if (words.length === 0) return "";
  return words.slice(0, 6).join(" ");
}

function extractJson(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = (fenced?.[1] ?? trimmed).trim();
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start >= 0 && end > start) return body.slice(start, end + 1);
  return body;
}

function asJsonString(payload: unknown): string {
  if (typeof payload === "string") return payload;
  return JSON.stringify(payload);
}

function asNonEmpty(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function asPositiveInt(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = typeof value === "number" ? value : Number.parseInt(String(value), 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return Math.round(parsed);
}
