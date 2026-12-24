import { addDays, startOfLocalWeek } from "@/lib/calendar";
import type { DateString } from "@/types/database";
import { atwaterHolds } from "@/lib/nutritionIntelligence/evidence";
import {
  effectiveDayStatus,
  projectActiveMeals,
  projectDayStatuses,
  projectTargetHistory,
  targetAsOfDate,
  type ActiveMealV1,
  type MacroTargetSetV1,
  type NutritionLedgerEventV1,
} from "@/lib/nutritionIntelligence/ledger";
import { round0, round1, round2 } from "@/lib/nutritionIntelligence/math";
import type { EvidenceClass, MealItemV1 } from "@/lib/nutritionIntelligence/types";
import {
  AI_ESTIMATED_SHARE_BADGE,
  E4_AFFIRM_BLOCK_SHARE,
  EVIDENCE_HEURISTIC_WEIGHTS,
  HEURISTIC_KCAL_FLOOR_WITHOUT_TARGET,
  HEURISTIC_MIN_CONFIRMED_MEALS,
  HEURISTIC_TARGET_KCAL_FRACTION,
} from "@/lib/nutritionIntelligence/versions";

export type DayCompleteness =
  | "empty"
  | "fasted_affirmed"
  | "affirmed_complete"
  | "heuristic_sufficient_unaffirmed"
  | "incomplete";

export type NutrientSeries = {
  complete: boolean;
  recorded_complete: number | null;
  recorded_partial: number | null;
  unknown_count: number;
};

export type DailyNutritionRow = {
  local_date: DateString;
  recorded_kcal: number;
  pending_unconfirmed_kcal: number;
  calorie_completeness: "complete" | "empty";
  protein: NutrientSeries;
  carbs: NutrientSeries;
  fat: NutrientSeries;
  macros_complete: boolean;
  completeness: DayCompleteness;
  day_status_conflict: "fasted_overridden_by_logged_meals" | null;
  confirmed_meal_count: number;
  confirmed_item_count: number;
  e4_item_count: number;
  day_quality: number | null;
  ai_estimated_kcal_share: number;
  e3_non_ai_kcal_share: number;
  ai_estimated_data_heavy: boolean;
  non_ai_unverified_heavy: boolean;
  evidence_shares: { e1: number; e2: number; e3: number; e4_count: number };
  atwater: {
    consistent: boolean | null;
    expected_kcal: number | null;
    recorded_kcal: number;
    delta: number | null;
  };
  target: MacroTargetSetV1 | null;
  kcal_progress_pct: number | null;
  protein_progress_pct: number | null;
  kcal_remaining: number | null;
  kcal_delta: number | null;
};

function isConfirmedItem(item: MealItemV1): boolean {
  return item.evidence_class !== "E4_unconfirmed_estimate" && item.confirmation_state !== "unconfirmed";
}

function weightOf(cls: EvidenceClass | undefined): number {
  if (!cls) return EVIDENCE_HEURISTIC_WEIGHTS.E3_ai_confirmed;
  return EVIDENCE_HEURISTIC_WEIGHTS[cls];
}

function nutrientSeries(items: readonly MealItemV1[], key: "protein_g" | "carbs_g" | "fat_g"): NutrientSeries {
  let known = 0;
  let unknown = 0;
  let sum = 0;
  for (const item of items) {
    const value = item[key];
    if (value == null) unknown += 1;
    else {
      known += 1;
      sum += value;
    }
  }
  const complete = items.length > 0 && unknown === 0;
  return {
    complete,
    recorded_complete: complete ? round1(sum) : null,
    recorded_partial: known > 0 ? round1(sum) : null,
    unknown_count: unknown,
  };
}

export function classifyCompleteness(input: {
  confirmedMealCount: number;
  recordedKcal: number;
  pendingUnconfirmedKcal: number;
  effectiveStatus: "complete_confirmed" | "incomplete_marked" | "fasted" | null;
  targetCalories: number | null;
  e4ItemCount: number;
  macrosComplete: boolean;
}): { completeness: DayCompleteness; day_status_conflict: DailyNutritionRow["day_status_conflict"] } {
  const {
    confirmedMealCount,
    recordedKcal,
    pendingUnconfirmedKcal,
    effectiveStatus,
    targetCalories,
    e4ItemCount,
    macrosComplete,
  } = input;
  const totalLogged = recordedKcal + pendingUnconfirmedKcal;
  const e4Share = pendingUnconfirmedKcal / Math.max(1, totalLogged);
  let conflict: DailyNutritionRow["day_status_conflict"] = null;
  const hasLoggedItems = confirmedMealCount > 0 || e4ItemCount > 0;

  if (effectiveStatus === "fasted" && hasLoggedItems) {
    conflict = "fasted_overridden_by_logged_meals";
  }
  if (!hasLoggedItems) {
    if (effectiveStatus === "fasted") {
      return { completeness: "fasted_affirmed", day_status_conflict: null };
    }
    return { completeness: "empty", day_status_conflict: null };
  }
  if (
    effectiveStatus === "complete_confirmed" &&
    e4Share < E4_AFFIRM_BLOCK_SHARE &&
    e4ItemCount === 0 &&
    macrosComplete
  ) {
    return { completeness: "affirmed_complete", day_status_conflict: conflict };
  }
  const heuristicFloor =
    targetCalories != null ? HEURISTIC_TARGET_KCAL_FRACTION * targetCalories : HEURISTIC_KCAL_FLOOR_WITHOUT_TARGET;
  if (
    effectiveStatus == null &&
    confirmedMealCount >= HEURISTIC_MIN_CONFIRMED_MEALS &&
    recordedKcal >= heuristicFloor &&
    e4Share < E4_AFFIRM_BLOCK_SHARE
  ) {
    return { completeness: "heuristic_sufficient_unaffirmed", day_status_conflict: conflict };
  }
  return { completeness: "incomplete", day_status_conflict: conflict };
}

export function dailyNutritionForDate(
  localDate: DateString,
  meals: readonly ActiveMealV1[],
  events: readonly NutritionLedgerEventV1[],
  asOf?: Date | string,
): DailyNutritionRow {
  const onDay = meals.filter((meal) => meal.local_date === localDate);
  const confirmedItems: MealItemV1[] = [];
  const e4Items: MealItemV1[] = [];
  let confirmedMealCount = 0;
  for (const meal of onDay) {
    const confirmed = meal.items.filter(isConfirmedItem);
    const unconfirmed = meal.items.filter((item) => !isConfirmedItem(item));
    confirmedItems.push(...confirmed);
    e4Items.push(...unconfirmed);
    if (confirmed.length > 0) confirmedMealCount += 1;
  }

  const recordedKcal = round0(confirmedItems.reduce((sum, item) => sum + item.calories, 0));
  const pendingKcal = round0(e4Items.reduce((sum, item) => sum + item.calories, 0));
  const protein = nutrientSeries(confirmedItems, "protein_g");
  const carbs = nutrientSeries(confirmedItems, "carbs_g");
  const fat = nutrientSeries(confirmedItems, "fat_g");
  const macrosComplete = protein.complete && carbs.complete && fat.complete;

  const e1Kcal = confirmedItems
    .filter((i) => i.evidence_class === "E1_reference_weighed")
    .reduce((s, i) => s + i.calories, 0);
  const e2Kcal = confirmedItems
    .filter((i) => i.evidence_class === "E2_reference_household")
    .reduce((s, i) => s + i.calories, 0);
  const e3Kcal = confirmedItems
    .filter((i) => i.evidence_class === "E3_ai_confirmed")
    .reduce((s, i) => s + i.calories, 0);
  const aiKcal = confirmedItems
    .filter((i) => i.source_type === "ai_photo" || i.source_type === "ai_text")
    .reduce((s, i) => s + i.calories, 0);
  const e3NonAiKcal = confirmedItems
    .filter(
      (i) =>
        i.evidence_class === "E3_ai_confirmed" && i.source_type !== "ai_photo" && i.source_type !== "ai_text",
    )
    .reduce((s, i) => s + i.calories, 0);

  const quality =
    recordedKcal === 0
      ? null
      : round2(confirmedItems.reduce((s, i) => s + i.calories * weightOf(i.evidence_class), 0) / recordedKcal);
  const aiShare = recordedKcal === 0 ? 0 : round2(aiKcal / recordedKcal);
  const e3NonAiShare = recordedKcal === 0 ? 0 : round2(e3NonAiKcal / recordedKcal);

  const targets = projectTargetHistory(events, asOf);
  const target = targetAsOfDate(targets, localDate);
  const marks = projectDayStatuses(events, asOf);
  const status = effectiveDayStatus(marks, localDate);
  const classified = classifyCompleteness({
    confirmedMealCount,
    recordedKcal,
    pendingUnconfirmedKcal: pendingKcal,
    effectiveStatus: status,
    targetCalories: target?.calories ?? null,
    e4ItemCount: e4Items.length,
    macrosComplete,
  });

  let atwater: DailyNutritionRow["atwater"] = {
    consistent: null,
    expected_kcal: null,
    recorded_kcal: recordedKcal,
    delta: null,
  };
  if (macrosComplete && protein.recorded_complete != null && carbs.recorded_complete != null && fat.recorded_complete != null) {
    const expected = round0(4 * protein.recorded_complete + 4 * carbs.recorded_complete + 9 * fat.recorded_complete);
    atwater = {
      consistent: atwaterHolds(recordedKcal, protein.recorded_complete, carbs.recorded_complete, fat.recorded_complete),
      expected_kcal: expected,
      recorded_kcal: recordedKcal,
      delta: recordedKcal - expected,
    };
  }

  const kcalProgress = target ? round1((recordedKcal / target.calories) * 100) : null;
  const proteinProgress =
    target && protein.complete && protein.recorded_complete != null && target.protein_g
      ? round1((protein.recorded_complete / target.protein_g) * 100)
      : null;

  return {
    local_date: localDate,
    recorded_kcal: recordedKcal,
    pending_unconfirmed_kcal: pendingKcal,
    calorie_completeness: confirmedItems.length > 0 ? "complete" : "empty",
    protein,
    carbs,
    fat,
    macros_complete: macrosComplete,
    completeness: classified.completeness,
    day_status_conflict: classified.day_status_conflict,
    confirmed_meal_count: confirmedMealCount,
    confirmed_item_count: confirmedItems.length,
    e4_item_count: e4Items.length,
    day_quality: quality,
    ai_estimated_kcal_share: aiShare,
    e3_non_ai_kcal_share: e3NonAiShare,
    ai_estimated_data_heavy: aiShare >= AI_ESTIMATED_SHARE_BADGE,
    non_ai_unverified_heavy: e3NonAiShare >= AI_ESTIMATED_SHARE_BADGE,
    evidence_shares: {
      e1: recordedKcal === 0 ? 0 : round2(e1Kcal / recordedKcal),
      e2: recordedKcal === 0 ? 0 : round2(e2Kcal / recordedKcal),
      e3: recordedKcal === 0 ? 0 : round2(e3Kcal / recordedKcal),
      e4_count: e4Items.length,
    },
    atwater,
    target,
    kcal_progress_pct: kcalProgress,
    protein_progress_pct: proteinProgress,
    kcal_remaining: target ? target.calories - recordedKcal : null,
    kcal_delta: target ? recordedKcal - target.calories : null,
  };
}

export function dailyRowsForRange(
  events: readonly NutritionLedgerEventV1[],
  from: DateString,
  to: DateString,
  asOf?: Date | string,
): DailyNutritionRow[] {
  const meals = projectActiveMeals(events, asOf);
  const rows: DailyNutritionRow[] = [];
  let cursor = from;
  while (cursor <= to) {
    rows.push(dailyNutritionForDate(cursor, meals, events, asOf));
    cursor = addDays(cursor, 1);
  }
  return rows;
}

export function sunSatWeekDates(localDate: DateString): DateString[] {
  const start = startOfLocalWeek(localDate);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}
