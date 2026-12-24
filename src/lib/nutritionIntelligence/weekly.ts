import { addDays, endOfLocalWeek, startOfLocalWeek } from "@/lib/calendar";
import type { DateString } from "@/types/database";
import {
  dailyRowsForRange,
  sunSatWeekDates,
  type DailyNutritionRow,
} from "@/lib/nutritionIntelligence/daily";
import type { NutritionLedgerEventV1 } from "@/lib/nutritionIntelligence/ledger";
import { mean, round1, round2 } from "@/lib/nutritionIntelligence/math";
import {
  ADAPTIVE_TDEE_ENABLED,
  ADHERENCE_CALORIE_WEIGHT_V11,
  ADHERENCE_KCAL_HIT_BAND,
  ADHERENCE_KCAL_MISS_SPAN,
  ADHERENCE_PROTEIN_HIT,
  ADHERENCE_PROTEIN_WEIGHT_V11,
  MIN_WEEKDAY_AFFIRMED_DAYS,
  MIN_WEEKEND_AFFIRMED_DAYS,
  MIN_WEEKLY_AFFIRMED_DAYS,
} from "@/lib/nutritionIntelligence/versions";

export type WeeklyCoverageStatus =
  | "no_affirmed_days"
  | "low_coverage"
  | "affirmed_coverage_met"
  | "insufficient_data";

export type WeeklyNutritionSummary = {
  week_from: DateString;
  week_to: DateString;
  days: DailyNutritionRow[];
  affirmed_days: DailyNutritionRow[];
  unaffirmed_logged_days: DailyNutritionRow[];
  affirmed_coverage_ratio: number;
  logged_days_ratio: number;
  coverage_status: WeeklyCoverageStatus;
  avg_recorded_kcal_affirmed: number | null;
  avg_protein_g_affirmed: number | null;
  avg_recorded_kcal_unaffirmed_descriptive: number | null;
  weekly_adherence: number | null;
  weekly_protein_adherence: number | null;
  weekly_quality: number | null;
  protein_consistency: {
    days_with_complete_protein: number;
    mean_protein_g: number | null;
    stddev_protein_g: number | null;
    hit_rate_90pct: number | null;
  };
  weekend_vs_weekday: {
    weekend_avg_kcal: number | null;
    weekday_avg_kcal: number | null;
    weekend_avg_protein_g: number | null;
    weekday_avg_protein_g: number | null;
    weekend_affirmed_days: number;
    weekday_affirmed_days: number;
    subgroup_coverage_met: boolean;
    pattern: "insufficient_data" | "weekend_higher" | "weekday_higher" | "similar";
  };
  fasted_affirmed_count: number;
  evidence_quality: {
    mean_e1_share: number | null;
    mean_e2_share: number | null;
    mean_e3_share: number | null;
    e4_excluded_count: number;
  };
  calorie_claim: "none" | "insufficient_data";
  adaptive_tdee_adjustment: null;
  autonomous_calorie_prescription: null;
};

function isWeekend(date: DateString): boolean {
  const day = new Date(`${date}T12:00:00`).getDay();
  return day === 0 || day === 6;
}

export function dayAdherence(row: DailyNutritionRow): { score: number; protein_incomplete: boolean } | null {
  if (row.completeness !== "affirmed_complete" || !row.target) return null;
  const cErr = Math.abs(row.recorded_kcal - row.target.calories) / row.target.calories;
  const cScore = cErr <= ADHERENCE_KCAL_HIT_BAND ? 1 : Math.max(0, 1 - (cErr - ADHERENCE_KCAL_HIT_BAND) / ADHERENCE_KCAL_MISS_SPAN);
  if (!row.protein.complete || row.protein.recorded_complete == null || !row.target.protein_g) {
    return { score: round2(cScore), protein_incomplete: true };
  }
  const pRatio = row.protein.recorded_complete / row.target.protein_g;
  const pScore = pRatio >= ADHERENCE_PROTEIN_HIT ? 1 : Math.max(0, pRatio / ADHERENCE_PROTEIN_HIT);
  return {
    score: round2(ADHERENCE_PROTEIN_WEIGHT_V11 * pScore + ADHERENCE_CALORIE_WEIGHT_V11 * cScore),
    protein_incomplete: false,
  };
}

export function weeklyNutritionSummary(
  events: readonly NutritionLedgerEventV1[],
  localDate: DateString,
  asOf?: Date | string,
): WeeklyNutritionSummary {
  const from = startOfLocalWeek(localDate);
  const to = endOfLocalWeek(localDate);
  const days = dailyRowsForRange(events, from, to, asOf);
  const affirmed = days.filter((d) => d.completeness === "affirmed_complete");
  const unaffirmed = days.filter(
    (d) =>
      (d.completeness === "heuristic_sufficient_unaffirmed" || d.completeness === "incomplete") &&
      d.confirmed_meal_count >= 1,
  );

  let coverage_status: WeeklyCoverageStatus;
  if (affirmed.length === 0) coverage_status = "no_affirmed_days";
  else if (affirmed.length < MIN_WEEKLY_AFFIRMED_DAYS) coverage_status = "low_coverage";
  else coverage_status = "affirmed_coverage_met";

  const avgKcal = mean(affirmed.map((d) => d.recorded_kcal));
  const proteinDays = affirmed.filter((d) => d.protein.complete && d.protein.recorded_complete != null);
  const avgProtein = mean(proteinDays.map((d) => d.protein.recorded_complete!));

  const adherenceScores = affirmed
    .map(dayAdherence)
    .filter((s): s is NonNullable<typeof s> => s != null);
  const weeklyAdherence =
    coverage_status === "affirmed_coverage_met" && adherenceScores.length > 0
      ? round2(mean(adherenceScores.map((s) => s.score)) ?? 0)
      : null;
  const proteinAdherenceScores = proteinDays
    .map((d) => {
      if (!d.target?.protein_g || d.protein.recorded_complete == null) return null;
      const ratio = d.protein.recorded_complete / d.target.protein_g;
      return ratio >= ADHERENCE_PROTEIN_HIT ? 1 : Math.max(0, ratio / ADHERENCE_PROTEIN_HIT);
    })
    .filter((n): n is number => n != null);
  const weeklyProteinAdherence =
    coverage_status === "affirmed_coverage_met" && proteinAdherenceScores.length > 0
      ? round2(mean(proteinAdherenceScores) ?? 0)
      : null;

  const qualities = affirmed.map((d) => d.day_quality).filter((q): q is number => q != null);

  const weekend = affirmed.filter((d) => isWeekend(d.local_date));
  const weekday = affirmed.filter((d) => !isWeekend(d.local_date));
  const weekendKcal = mean(weekend.map((d) => d.recorded_kcal));
  const weekdayKcal = mean(weekday.map((d) => d.recorded_kcal));
  const subgroupCoverageMet =
    weekday.length >= MIN_WEEKDAY_AFFIRMED_DAYS && weekend.length >= MIN_WEEKEND_AFFIRMED_DAYS;
  let weekendPattern: WeeklyNutritionSummary["weekend_vs_weekday"]["pattern"] = "insufficient_data";
  if (
    coverage_status === "affirmed_coverage_met" &&
    subgroupCoverageMet &&
    weekendKcal != null &&
    weekdayKcal != null
  ) {
    const delta = weekendKcal - weekdayKcal;
    if (Math.abs(delta) < 75) weekendPattern = "similar";
    else weekendPattern = delta > 0 ? "weekend_higher" : "weekday_higher";
  }
  const fastedAffirmedCount = days.filter((d) => d.completeness === "fasted_affirmed").length;

  const proteinHit =
    proteinDays.length === 0
      ? null
      : round2(
          proteinDays.filter((d) => {
            if (!d.target?.protein_g || d.protein.recorded_complete == null) return false;
            return d.protein.recorded_complete / d.target.protein_g >= ADHERENCE_PROTEIN_HIT;
          }).length / proteinDays.length,
        );

  const proteinValues = proteinDays.map((d) => d.protein.recorded_complete!);
  const pMean = mean(proteinValues);
  const pVar =
    proteinValues.length < 2 || pMean == null
      ? null
      : Math.sqrt(proteinValues.reduce((acc, v) => acc + (v - pMean) ** 2, 0) / proteinValues.length);

  void ADAPTIVE_TDEE_ENABLED;

  return {
    week_from: from,
    week_to: to,
    days,
    affirmed_days: affirmed,
    unaffirmed_logged_days: unaffirmed,
    affirmed_coverage_ratio: round2(affirmed.length / 7),
    logged_days_ratio: round2((affirmed.length + unaffirmed.length) / 7),
    coverage_status,
    avg_recorded_kcal_affirmed: avgKcal == null ? null : round1(avgKcal),
    avg_protein_g_affirmed: avgProtein == null ? null : round1(avgProtein),
    avg_recorded_kcal_unaffirmed_descriptive:
      unaffirmed.length === 0 ? null : round1(mean(unaffirmed.map((d) => d.recorded_kcal)) ?? 0),
    weekly_adherence: weeklyAdherence,
    weekly_protein_adherence: weeklyProteinAdherence,
    weekly_quality: qualities.length === 0 ? null : round2(mean(qualities) ?? 0),
    protein_consistency: {
      days_with_complete_protein: proteinDays.length,
      mean_protein_g: pMean == null ? null : round1(pMean),
      stddev_protein_g: pVar == null ? null : round1(pVar),
      hit_rate_90pct: proteinHit,
    },
    weekend_vs_weekday: {
      weekend_avg_kcal: weekendKcal == null ? null : round1(weekendKcal),
      weekday_avg_kcal: weekdayKcal == null ? null : round1(weekdayKcal),
      weekend_avg_protein_g: mean(weekend.filter((d) => d.protein.complete).map((d) => d.protein.recorded_complete!)),
      weekday_avg_protein_g: mean(weekday.filter((d) => d.protein.complete).map((d) => d.protein.recorded_complete!)),
      weekend_affirmed_days: weekend.length,
      weekday_affirmed_days: weekday.length,
      subgroup_coverage_met: subgroupCoverageMet,
      pattern: weekendPattern,
    },
    fasted_affirmed_count: fastedAffirmedCount,
    evidence_quality: {
      mean_e1_share: affirmed.length === 0 ? null : round2(mean(affirmed.map((d) => d.evidence_shares.e1)) ?? 0),
      mean_e2_share: affirmed.length === 0 ? null : round2(mean(affirmed.map((d) => d.evidence_shares.e2)) ?? 0),
      mean_e3_share: affirmed.length === 0 ? null : round2(mean(affirmed.map((d) => d.evidence_shares.e3)) ?? 0),
      e4_excluded_count: days.reduce((s, d) => s + d.e4_item_count, 0),
    },
    calorie_claim: coverage_status === "affirmed_coverage_met" ? "none" : "insufficient_data",
    adaptive_tdee_adjustment: null,
    autonomous_calorie_prescription: null,
  };
}

export function rolling7dDates(end: DateString): { from: DateString; to: DateString } {
  return { from: addDays(end, -6), to: end };
}

export { sunSatWeekDates, startOfLocalWeek, endOfLocalWeek };
