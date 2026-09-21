import { today } from "@/lib/dates";
import { FATIGUE, hoursUntilRecovered } from "@/lib/fatigue";
import { muscleLabel, normalizeMuscleGroups, type MuscleGroup } from "@/lib/muscles";
import { OBJECTIVE_META } from "@/lib/objectives";
import { activeProtocolDay } from "@/lib/protocolSession";
import {
  DEFAULT_EQUIPMENT,
  DEFAULT_EXPERIENCE,
  DEFAULT_SESSION_MINUTES,
  EQUIPMENT_LABELS,
} from "@/lib/profilePrefs";
import type { TrainingProtocol } from "@/services/aiCoach";
import { summarizeProtocol } from "@/services/aiCoach";
import type {
  TrainerContext,
  TrainerMuscle,
  TrainerRecentSession,
} from "@/services/ai/types";
import type { MuscleState, UserProfile, WorkoutWithExercises } from "@/types/database";

/** Packs live app state into the JSON the trainer endpoint expects. */
export function buildTrainerContext(
  profile: UserProfile,
  snapshot: { averageFatigue: number; states: MuscleState[] },
  recent: WorkoutWithExercises[] = [],
  targetMuscles: MuscleGroup[] = [],
  protocol: TrainingProtocol | null = null,
): TrainerContext {
  return {
    objective: profile.objective,
    ai_brief: [OBJECTIVE_META[profile.objective].aiBrief, prefsBrief(profile)]
      .filter(Boolean)
      .join(" "),
    biological_sex: profile.biological_sex,
    training_protocol: protocol ? summarizeProtocol(protocol) : null,
    protocol_focus_muscles: protocolFocusMuscles(protocol, recent),
    age: profile.age,
    weight_kg: profile.weight_kg,
    height_cm: profile.height_cm,
    experience: profile.experience ?? DEFAULT_EXPERIENCE,
    equipment: profile.equipment?.length ? profile.equipment : [...DEFAULT_EQUIPMENT],
    session_minutes: profile.session_minutes ?? DEFAULT_SESSION_MINUTES,
    target_muscles: targetMuscles,
    current_streak: profile.current_streak,
    last_streak_date: profile.last_streak_date,
    average_fatigue: snapshot.averageFatigue,
    muscles: snapshot.states.map(toTrainerMuscle),
    recent_sessions: recent.slice(0, 7).map(toRecentSession),
    today_status: todayStatus(recent),
  };
}

function todayStatus(recent: WorkoutWithExercises[]): TrainerContext["today_status"] {
  const row = recent.find((workout) => workout.date === today());
  const status = row?.status;
  if (status === "Completed" || status === "Pending" || status === "Skipped") {
    return status;
  }
  return "none";
}

function protocolFocusMuscles(
  protocol: TrainingProtocol | null,
  recent: WorkoutWithExercises[],
): MuscleGroup[] {
  if (!protocol) return [];
  const day = activeProtocolDay(protocol, recent);
  return normalizeMuscleGroups(
    day.exercises.flatMap((exercise) => exercise.target_muscles),
  );
}

function prefsBrief(profile: UserProfile): string {
  const gear = (profile.equipment?.length ? profile.equipment : DEFAULT_EQUIPMENT)
    .map((item) => EQUIPMENT_LABELS[item])
    .join(", ");
  const minutes = profile.session_minutes ?? DEFAULT_SESSION_MINUTES;
  const experience = profile.experience ?? DEFAULT_EXPERIENCE;
  return `Athlete experience: ${experience}. Available equipment: ${gear}. Default session length: ${minutes} minutes.`;
}

function toTrainerMuscle(
  state: MuscleState,
): TrainerMuscle {
  return {
    muscle_group: state.muscle_group,
    fatigue_level: Math.round(state.fatigue_level),
    growth_level: Number(state.growth_level.toFixed(2)),
    hours_until_recovered: Math.round(hoursUntilRecovered(state) * 10) / 10,
  };
}

function toRecentSession(workout: WorkoutWithExercises): TrainerRecentSession {
  return {
    date: workout.date,
    type: workout.type,
    status: workout.status,
    exercise_names: workout.exercises.map((exercise) => exercise.exercise_name),
    exercises: workout.exercises.map((exercise) => ({
      exercise_name: exercise.exercise_name,
      sets: exercise.sets,
      reps: exercise.reps,
      weight_used: exercise.weight_used,
      time_minutes: exercise.time_minutes,
    })),
    user_feedback: workout.user_feedback,
  };
}

export function heatedMuscles(context: TrainerContext): TrainerMuscle[] {
  return context.muscles
    .filter((muscle) => muscle.fatigue_level > FATIGUE.HEATMAP)
    .sort((a, b) => b.fatigue_level - a.fatigue_level);
}

export function avoidMuscles(context: TrainerContext): TrainerMuscle[] {
  return context.muscles
    .filter((muscle) => muscle.fatigue_level > FATIGUE.AI_AVOID)
    .sort((a, b) => b.fatigue_level - a.fatigue_level);
}

export function recoveringMuscles(context: TrainerContext): TrainerMuscle[] {
  return context.muscles.filter(
    (muscle) =>
      muscle.fatigue_level > FATIGUE.FRESH_MAX &&
      muscle.fatigue_level <= FATIGUE.HEATMAP,
  );
}

export function freshMuscles(context: TrainerContext): TrainerMuscle[] {
  return context.muscles.filter(
    (muscle) => muscle.fatigue_level <= FATIGUE.FRESH_MAX,
  );
}

export function targetMuscleLine(context: TrainerContext): string {
  if (context.target_muscles.length === 0) return "  (none)";
  return context.target_muscles
    .map((muscle) => `  - ${muscleLabel(muscle)} (${muscle})`)
    .join("\n");
}
