import type { ZyncIntelligenceInsight } from "@/lib/intelligence/insights";
import { hidesCalories, hidesMacros, stripCalorieFields } from "@/lib/nutritionIntelligence/calorieVisibility";
import type { DailyNutritionRow, DayCompleteness } from "@/lib/nutritionIntelligence/daily";
import type { NutritionLedgerEventV1, ActiveMealV1 } from "@/lib/nutritionIntelligence/ledger";
import { projectActiveMeals } from "@/lib/nutritionIntelligence/ledger";
import type { MuscleReadModel } from "@/lib/nutritionIntelligence/muscleBridge";
import { computeCrossDomainInsights } from "@/lib/nutritionIntelligence/muscleBridge";
import { computeNutritionInsights } from "@/lib/nutritionIntelligence/insights";
import { buildNutritionIntelligence } from "@/lib/nutritionIntelligence/snapshot";
import type { CalorieVisibilityMode, MealSlotV1 } from "@/lib/nutritionIntelligence/types";
import type { WeeklyNutritionSummary } from "@/lib/nutritionIntelligence/weekly";

export type LedgerHonesty =
  | "empty"
  | "incomplete"
  | "estimated"
  | "unresolved"
  | "affirmed";

export type DashboardMealRow = {
  meal_id: string;
  slot: MealSlotV1 | null;
  name: string;
  confirmation: "confirmed" | "estimated" | "unresolved";
  calories: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
};

export type DashboardQuestion1 = {
  honesty: LedgerHonesty;
  meals: DashboardMealRow[];
  confirmed_meal_count: number;
  estimated_item_count: number;
  unresolved_item_count: number;
  unknown_protein_count: number;
  recorded_kcal: number | null;
  protein_g: number | null;
};

export type DashboardObservation = {
  insight_id: string;
  insight_type: string;
  confidence: ZyncIntelligenceInsight["confidence_class"];
  coverage_met: boolean;
  weekly: boolean;
  originating_engine: ZyncIntelligenceInsight["originating_engine"];
};

export type DashboardQuestion2 = {
  observations: DashboardObservation[];
  weekly_suppressed: boolean;
  coverage_status: WeeklyNutritionSummary["coverage_status"];
  subgroup_coverage_met: boolean;
};

export type DashboardQuestion3 = {
  association_only: true;
  shown: boolean;
  insight_type: string | null;
  suppressed_reason: "insufficient_coverage" | "no_training_context" | null;
};

export type NutritionDashboardModel = {
  local_date: string;
  mode: CalorieVisibilityMode;
  q1: DashboardQuestion1;
  q2: DashboardQuestion2;
  q3: DashboardQuestion3;
  adaptive_tdee_enabled: false;
  autonomous_calorie_prescription_enabled: false;
};

function honestyOf(row: DailyNutritionRow, meals: readonly DashboardMealRow[]): LedgerHonesty {
  if (row.completeness === "empty") return "empty";
  if (row.completeness === "affirmed_complete" || row.completeness === "fasted_affirmed") return "affirmed";
  if (meals.some((m) => m.confirmation === "unresolved")) return "unresolved";
  if (row.e4_item_count > 0 || meals.some((m) => m.confirmation === "estimated")) return "estimated";
  return "incomplete";
}

function mealRows(active: readonly ActiveMealV1[], localDate: string): DashboardMealRow[] {
  const out: DashboardMealRow[] = [];
  for (const meal of active.filter((m) => m.local_date === localDate && m.live)) {
    for (const item of meal.items) {
      const unresolved = item.food_id == null && item.confirmation_state === "unconfirmed" && item.calories === 0;
      const estimated =
        item.confirmation_state === "unconfirmed" || item.evidence_class === "E4_unconfirmed_estimate";
      out.push({
        meal_id: meal.meal_id,
        slot: meal.slot,
        name: item.name,
        confirmation: unresolved ? "unresolved" : estimated ? "estimated" : "confirmed",
        calories: unresolved ? null : item.calories,
        protein_g: unresolved ? null : item.protein_g,
        carbs_g: item.carbs_g,
        fat_g: item.fat_g,
      });
    }
  }
  return out;
}

function visibleMeals(meals: readonly DashboardMealRow[], mode: CalorieVisibilityMode): DashboardMealRow[] {
  return meals.map((meal) => ({
    ...meal,
    calories: hidesCalories(mode) ? null : meal.calories,
    protein_g: hidesMacros(mode) ? null : meal.protein_g,
    carbs_g: hidesMacros(mode) ? null : meal.carbs_g,
    fat_g: hidesMacros(mode) ? null : meal.fat_g,
  }));
}

export function buildNutritionDashboard(input: {
  userId: string;
  events: readonly NutritionLedgerEventV1[];
  localDate: string;
  timezone?: string;
  mode?: CalorieVisibilityMode;
  objective?: string;
  muscle?: MuscleReadModel | null;
  asOf?: Date | string;
}): NutritionDashboardModel {
  const mode = input.mode ?? "standard";
  const events = input.events.filter((event) => event.user_id === input.userId);
  const snap = buildNutritionIntelligence({
    events,
    localDate: input.localDate,
    timezone: input.timezone,
    asOf: input.asOf,
  });
  const active = projectActiveMeals(events, input.asOf);
  const meals = visibleMeals(mealRows(active, input.localDate), mode);
  const today = snap.today;
  const q1: DashboardQuestion1 = {
    honesty: honestyOf(today, meals),
    meals,
    confirmed_meal_count: today.confirmed_meal_count,
    estimated_item_count: today.e4_item_count,
    unresolved_item_count: meals.filter((m) => m.confirmation === "unresolved").length,
    unknown_protein_count: today.protein.unknown_count,
    recorded_kcal: hidesCalories(mode) ? null : today.recorded_kcal,
    protein_g: hidesMacros(mode) ? null : today.protein.recorded_partial,
  };

  const insights = computeNutritionInsights({
    userId: input.userId,
    events,
    localDate: input.localDate,
    timezone: input.timezone,
    objective: input.objective,
    calorieVisibilityMode: mode,
    asOf: input.asOf,
  });
  const weeklyShown =
    snap.week.coverage_status === "affirmed_coverage_met" && snap.week.weekend_vs_weekday.subgroup_coverage_met;
  const observations: DashboardObservation[] = insights
    .filter((insight) => {
      if (insight.insight_type === "nutrition.weekend_weekday_pattern") return weeklyShown;
      if (insight.insight_type === "nutrition.protein_consistency") {
        return insight.data_coverage.meets_minimum_gate;
      }
      return true;
    })
    .map((insight) => ({
      insight_id: insight.insight_id,
      insight_type: insight.insight_type,
      confidence: insight.confidence_class,
      coverage_met: insight.data_coverage.meets_minimum_gate,
      weekly: insight.observation_period.window_kind === "week_sun_sat",
      originating_engine: insight.originating_engine,
    }));

  const cross = computeCrossDomainInsights({
    userId: input.userId,
    events,
    localDate: input.localDate,
    timezone: input.timezone,
    objective: input.objective,
    calorieVisibilityMode: mode,
    muscle: input.muscle ?? null,
    asOf: input.asOf,
  });
  const shownCross = cross[0] ?? null;

  const model: NutritionDashboardModel = {
    local_date: input.localDate,
    mode,
    q1,
    q2: {
      observations,
      weekly_suppressed: !weeklyShown,
      coverage_status: snap.week.coverage_status,
      subgroup_coverage_met: snap.week.weekend_vs_weekday.subgroup_coverage_met,
    },
    q3: {
      association_only: true,
      shown: shownCross != null,
      insight_type: shownCross?.insight_type ?? null,
      suppressed_reason:
        shownCross != null
          ? null
          : input.muscle == null
            ? "no_training_context"
            : "insufficient_coverage",
    },
    adaptive_tdee_enabled: false,
    autonomous_calorie_prescription_enabled: false,
  };
  return hidesCalories(mode) ? stripCalorieFields(model, mode) : model;
}

export function completenessCopyKey(honesty: LedgerHonesty): string {
  return `nutrition.honesty.${honesty}`;
}
