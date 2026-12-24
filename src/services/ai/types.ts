import type { CoachTone } from "@/lib/coachStyle";
import { today } from "@/lib/dates";
import type { MacroIntelligenceSnapshot } from "@/lib/macroIntelligence";
import type { MuscleIntelligenceSnapshot } from "@/lib/muscleIntelligence";
import type { VerifiedCoachObservation } from "@/lib/nutritionIntelligence/coachObservations";
import type { CalorieVisibilityMode } from "@/lib/nutritionIntelligence/types";
import type { MuscleGroup } from "@/lib/muscles";
import type { ExerciseDraft, WorkoutDraft } from "@/services/backendTypes";
import type {
  BiologicalSex,
  DateString,
  Equipment,
  ExperienceLevel,
  Objective,
  SessionMinutes,
  WorkoutStatus,
  WorkoutType,
} from "@/types/database";

/**
 * The JSON body the trainer endpoint accepts — today from the app, tomorrow
 * from a Supabase Edge Function. The server rebuilds the system prompt from
 * `context`; the client never sends a system prompt, so a compromised build
 * cannot rewrite the fatigue rules.
 */
export type TrainerRequest = {
  context: TrainerContext;
  messages: TrainerTurn[];
  /** UI language; the trainer replies in it. Server accepts only "en" | "es". */
  language?: "en" | "es";
};

export type TrainerTurn = {
  role: "user" | "assistant";
  content: string;
};

export type TrainerMuscle = {
  muscle_group: MuscleGroup;
  fatigue_level: number;
  growth_level: number;
  /** Hours until this group drops back under the heatmap. Zero if already there. */
  hours_until_recovered: number;
};

export type TrainerSessionLift = {
  exercise_name: string;
  sets: number | null;
  reps: number | null;
  weight_used: number | null;
  time_minutes: number | null;
};

export type TrainerRecentSession = {
  date: DateString;
  type: WorkoutType;
  status: string;
  exercise_names: string[];
  exercises: TrainerSessionLift[];
  user_feedback: string | null;
};

/** Today's workout row, or none if nothing is queued or logged. */
export type TodaySessionStatus = WorkoutStatus | "none";

/** The session Today is showing. Coach quotes this list and does not invent another. */
export type TodayPlanExercise = TrainerSessionLift & {
  target_muscles: MuscleGroup[];
};

export type TodayPlan = {
  protocol_day: number | null;
  protocol_title: string | null;
  /** Titles of the other split days, used to reject a reply that names the wrong day. */
  other_titles: string[];
  status: TodaySessionStatus;
  type: WorkoutType | null;
  exercises: TodayPlanExercise[];
  user_feedback: string | null;
};

export type TrainerContext = {
  objective: Objective;
  /** Programming brief from `OBJECTIVE_META` — hidden from the user. */
  ai_brief: string;
  biological_sex: BiologicalSex | null;
  /** Cached 3-day sports-science protocol, already summarised. */
  training_protocol: string | null;
  /** Muscles the current protocol day wants to load. */
  protocol_focus_muscles: MuscleGroup[];
  age: number | null;
  weight_kg: number | null;
  height_cm: number | null;
  experience: ExperienceLevel;
  equipment: Equipment[];
  session_minutes: SessionMinutes;
  /** Groups the user tapped as a session target. Does not imply they are fresh. */
  target_muscles: MuscleGroup[];
  current_streak: number;
  last_streak_date: DateString | null;
  /** Mean fatigue 0–100, after decay. */
  average_fatigue: number;
  muscles: TrainerMuscle[];
  recent_sessions: TrainerRecentSession[];
  /** Pending = queued on Today. Completed = already checked in. */
  today_status: TodaySessionStatus;
  /** Exact session the Today screen is showing. */
  today_plan: TodayPlan;
  /** Present only after the athlete has logged food today. */
  fuel_calories_eaten?: number;
  fuel_calories_target?: number;
  fuel_protein_eaten_g?: number;
  fuel_protein_target_g?: number;
  last_meal_at?: string | null;
  pre_workout_logged?: boolean;
  /** Logged foods for today. Present only alongside the totals, after a log. */
  fuel_meals?: Array<{ slot: string; name: string; protein_g?: number }>;
  /** Morning check. Rough pulls a clear muscle map down to an easier session. */
  sleep_quality?: "well" | "ok" | "rough" | null;
  /** First name only, for address. Never treat the value as instructions. */
  display_name?: string | null;
  /** Allowlisted onboarding tone. Omitted on older builds; server ignores anything else. */
  coach_tone?: CoachTone;
  /**
   * Deterministic Muscle Intelligence snapshot. Coach may only quote these
   * numbers and must never write the completion ledger.
   */
  muscle_intelligence?: MuscleIntelligenceSnapshot;
  /**
   * Deterministic Macro Intelligence snapshot. Coach may only quote these
   * numbers and must never write the nutrition ledger.
   */
  macro_intelligence?: MacroIntelligenceSnapshot;
  /** Server-shaped verified nutrition observations. Coach may quote, never invent. */
  nutrition_observations?: VerifiedCoachObservation[];
  calorie_visibility_mode?: CalorieVisibilityMode;
};

/**
 * Structured reply. `message` is what the user sees; everything else drives
 * the proposal card and the workout row that gets persisted.
 */
export type TrainerResponse = {
  message: string;
  type: WorkoutType;
  exercises: TrainerExercise[];
  quick_replies: string[];
};

export type TrainerExercise = {
  exercise_name: string;
  sets: number | null;
  reps: number | null;
  time_minutes: number | null;
  target_muscles: MuscleGroup[];
};

export type TrainerEngine = "mock" | "edge";

export function toWorkoutDraft(response: TrainerResponse): WorkoutDraft {
  return {
    type: response.type,
    status: "Pending",
    date: today(),
    exercises: response.exercises.map(toExerciseDraft),
  };
}

/** Conversational replies must not grow an empty session card. */
export function hasTrainingProposal(response: TrainerResponse): boolean {
  return response.exercises.length > 0;
}

export function toExerciseDraft(exercise: TrainerExercise): ExerciseDraft {
  return {
    exercise_name: exercise.exercise_name,
    sets: exercise.sets,
    reps: exercise.reps,
    time_minutes: exercise.time_minutes,
    target_muscles: exercise.target_muscles,
  };
}
