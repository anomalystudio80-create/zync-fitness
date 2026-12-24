import { isCoachTone, type CoachTone } from "@/lib/coachStyle";
import { today } from "@/lib/dates";
import { FATIGUE, hoursUntilRecovered } from "@/lib/fatigue";
import { muscleLabel, normalizeMuscleGroups, type MuscleGroup } from "@/lib/muscles";
import { OBJECTIVE_META } from "@/lib/objectives";
import { activeProtocolDay, protocolDayMuscleGroups } from "@/lib/protocolSession";
import {
  DEFAULT_EQUIPMENT,
  DEFAULT_EXPERIENCE,
  DEFAULT_SESSION_MINUTES,
  EQUIPMENT_LABELS,
} from "@/lib/profilePrefs";
import type { TrainingProtocol } from "@/services/aiCoach";
import { summarizeProtocol } from "@/services/aiCoach";
import type { FuelPrompt } from "@/lib/fuel/summary";
import type { SleepNight } from "@/lib/sleepCheck";
import type { MacroIntelligenceSnapshot } from "@/lib/macroIntelligence";
import type { MuscleIntelligenceSnapshot } from "@/lib/muscleIntelligence";
import { hidesCalories, hidesMacros, stripCalorieFields } from "@/lib/nutritionIntelligence/calorieVisibility";
import type { VerifiedCoachObservation } from "@/lib/nutritionIntelligence/coachObservations";
import type { CalorieVisibilityMode } from "@/lib/nutritionIntelligence/types";
import type {
  TodayPlan,
  TrainerContext,
  TrainerMuscle,
  TrainerRecentSession,
} from "@/services/ai/types";
import type { MuscleState, UserProfile, WorkoutWithExercises } from "@/types/database";

/** Optional Premium custom-routine day that owns Today (title + focus muscles). */
export type CustomPlanDay = {
  day: number;
  title: string;
  focusMuscles: MuscleGroup[];
  otherTitles?: string[];
};

/** Packs live app state into the JSON the trainer endpoint expects. */
export function buildTrainerContext(
  profile: UserProfile,
  snapshot: { averageFatigue: number; states: MuscleState[] },
  recent: WorkoutWithExercises[] = [],
  targetMuscles: MuscleGroup[] = [],
  protocol: TrainingProtocol | null = null,
  fuel: FuelPrompt | null = null,
  sleep: SleepNight | null = null,
  selectedProtocolDay: number | null = null,
  coachTone: CoachTone | null = null,
  customPlan: CustomPlanDay | null = null,
  muscleIntelligence: MuscleIntelligenceSnapshot | null = null,
  macroIntelligence: MacroIntelligenceSnapshot | null = null,
  nutritionObservations: VerifiedCoachObservation[] | null = null,
  calorieVisibilityMode: CalorieVisibilityMode = "standard",
): TrainerContext {
  const plan = toTodayPlan(recent, protocol, selectedProtocolDay, customPlan);
  const hideKcal = hidesCalories(calorieVisibilityMode);
  const hideMacros = hidesMacros(calorieVisibilityMode);
  const ctx: TrainerContext = {
    objective: profile.objective,
    ai_brief: [OBJECTIVE_META[profile.objective].aiBrief, prefsBrief(profile)]
      .filter(Boolean)
      .join(" "),
    biological_sex: profile.biological_sex,
    training_protocol: protocol ? summarizeProtocol(protocol) : null,
    protocol_focus_muscles: customPlan
      ? customPlan.focusMuscles
      : protocolFocusMuscles(protocol, recent, selectedProtocolDay),
    display_name: safeDisplayName(profile.display_name),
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
    today_status: plan.status,
    today_plan: plan,
    ...(isCoachTone(coachTone) ? { coach_tone: coachTone } : {}),
    ...(fuel
      ? {
          ...(hideKcal
            ? {}
            : {
                fuel_calories_eaten: fuel.caloriesEaten,
                fuel_calories_target: fuel.caloriesTarget,
              }),
          ...(hideMacros
            ? {}
            : {
                fuel_protein_eaten_g: fuel.proteinEaten,
                fuel_protein_target_g: fuel.proteinTarget,
                fuel_meals: fuel.meals,
              }),
          last_meal_at: fuel.lastMealAt,
          pre_workout_logged: fuel.preWorkoutLogged,
          ...(hideMacros
            ? {
                fuel_meals: fuel.meals.map((meal) => ({ slot: meal.slot, name: meal.name })),
              }
            : {}),
        }
      : {}),
    ...(sleep ? { sleep_quality: sleep } : {}),
    ...(muscleIntelligence ? { muscle_intelligence: muscleIntelligence } : {}),
    ...(macroIntelligence ? { macro_intelligence: macroIntelligence } : {}),
    ...(nutritionObservations ? { nutrition_observations: nutritionObservations } : {}),
    calorie_visibility_mode: calorieVisibilityMode,
  };
  return hideKcal ? stripCalorieFields(ctx, calorieVisibilityMode) : ctx;
}


function safeDisplayName(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.replace(/[\r\n\u2028\u2029]+/g, " ").trim().slice(0, 40);
  return cleaned || null;
}

function protocolFocusMuscles(
  protocol: TrainingProtocol | null,
  recent: WorkoutWithExercises[],
  selectedDay: number | null,
): MuscleGroup[] {
  const day = resolveProtocolDay(protocol, recent, selectedDay);
  if (!day) return [];
  return protocolDayMuscleGroups(day);
}

function resolveProtocolDay(
  protocol: TrainingProtocol | null,
  recent: WorkoutWithExercises[],
  selectedDay: number | null,
) {
  if (!protocol) return null;
  const picked =
    selectedDay != null
      ? protocol.split.find((entry) => entry.day === selectedDay)
      : null;
  return picked ?? activeProtocolDay(protocol, recent);
}

function toTodayPlan(
  recent: WorkoutWithExercises[],
  protocol: TrainingProtocol | null,
  selectedDay: number | null,
  customPlan: CustomPlanDay | null = null,
): TodayPlan {
  const day = customPlan ? null : resolveProtocolDay(protocol, recent, selectedDay);
  const row = recent.find((workout) => workout.date === today()) ?? null;
  const exercises = row
    ? row.exercises.map((exercise) => ({
        exercise_name: exercise.exercise_name,
        sets: exercise.sets,
        reps: exercise.reps,
        weight_used: exercise.weight_used,
        time_minutes: exercise.time_minutes,
        target_muscles: exercise.target_muscles,
      }))
    : (day?.exercises ?? []).map((exercise) => ({
        exercise_name: exercise.name,
        sets: exercise.sets,
        reps: leadingInt(exercise.reps),
        weight_used: null,
        time_minutes: null,
        target_muscles: normalizeMuscleGroups(exercise.target_muscles),
      }));
  const status = row?.status;
  return {
    protocol_day: customPlan?.day ?? day?.day ?? null,
    protocol_title: customPlan?.title ?? day?.title ?? null,
    other_titles: customPlan
      ? (customPlan.otherTitles ?? [])
      : protocol
        ? protocol.split
            .filter((entry) => entry.day !== day?.day)
            .map((entry) => entry.title)
        : [],
    status:
      status === "Completed" || status === "Pending" || status === "Skipped"
        ? status
        : "none",
    type: row?.type ?? (day || customPlan ? "Workout" : null),
    exercises,
    user_feedback: row?.user_feedback ?? null,
  };
}

function leadingInt(value: string): number | null {
  const match = value.match(/\d+/);
  if (!match) return null;
  const parsed = Number.parseInt(match[0], 10);
  return Number.isFinite(parsed) ? parsed : null;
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
