import { addDays, daysBetween } from "@/lib/calendar";
import {
  dailyRows,
  latestTarget,
  liveWeighIns,
} from "@/lib/macroIntelligence/averages";
import {
  ADHERENCE_CALORIE_WEIGHT,
  ADHERENCE_PARTIAL_MISS_SPAN,
  ADHERENCE_PROTEIN_THRESHOLD,
  ADHERENCE_PROTEIN_WEIGHT,
  BMR_FLOOR_FACTOR,
  KCAL_PER_KG,
  MAX_TDEE_KCAL,
  MAX_WEEKLY_KCAL_STEP,
  MIN_ADHERENCE_7D,
  MIN_AVG_DAY_TRUST,
  MIN_DAILY_KCAL,
  MIN_LOGGING_DAYS_PER_WEEK,
  MIN_WEIGH_INS,
  MIN_WEIGH_IN_SPAN_DAYS,
  NUTRITION_RULE_SET_VERSION,
  PROTEIN_FLOOR_GENERAL_G_PER_KG,
  PROTEIN_FLOOR_G_PER_KG,
  TDEE_HOLD_BAND_KCAL,
  TREND_WINDOW_DAYS,
  WEEKLY_STEP_HARD_PCT,
  WEEKLY_STEP_PCT,
} from "@/lib/macroIntelligence/versions";
import type {
  AdjustmentBlockedReason,
  DailyMacroRow,
  EnergyBalance,
  EngineRecommendation,
  LedgerEvent,
  MacroTotals,
  NutritionExplain,
  TdeeAdjustment,
} from "@/lib/macroIntelligence/types";
import type { BiologicalSex, DateString, Objective } from "@/types/database";

export type TdeeProfile = {
  biological_sex?: BiologicalSex | null;
  age?: number | null;
  height_cm?: number | null;
  weight_kg?: number | null;
};

export type TdeeInput = {
  events: readonly LedgerEvent[];
  onDate: DateString;
  asOf?: Date | string;
  objective?: Objective | null;
  profile?: TdeeProfile | null;
};

export function proteinFloorPerKg(objective: Objective | null | undefined): number {
  switch (objective) {
    case "Hypertrophy":
    case "Strength":
    case "Fat Loss":
      return PROTEIN_FLOOR_G_PER_KG;
    case "Marathon":
    case "General Health":
    default:
      return PROTEIN_FLOOR_GENERAL_G_PER_KG;
  }
}

export function mifflinBmr(
  profile: TdeeProfile | null | undefined,
  weightKg: number | null,
): number | null {
  const kg = profile?.weight_kg ?? weightKg;
  const cm = profile?.height_cm;
  const age = profile?.age;
  if (kg == null || cm == null || age == null) return null;
  if (kg <= 0 || cm <= 0 || age <= 0) return null;
  const sexOffset = profile?.biological_sex === "female" ? -161 : 5;
  return 10 * kg + 6.25 * cm - 5 * age + sexOffset;
}

/** Calorie floor: max(1400, BMR * 1.1). Without BMR inputs, 1400. */
export function calorieFloorKcal(
  profile: TdeeProfile | null | undefined,
  weightKg: number | null,
): number {
  const bmr = mifflinBmr(profile, weightKg);
  if (bmr == null) return MIN_DAILY_KCAL;
  return Math.max(MIN_DAILY_KCAL, Math.round(bmr * BMR_FLOOR_FACTOR));
}

export function weeklyStepCap(currentKcal: number): number {
  const abs = Math.abs(currentKcal);
  return Math.min(
    MAX_WEEKLY_KCAL_STEP,
    abs * WEEKLY_STEP_PCT,
    abs * WEEKLY_STEP_HARD_PCT,
  );
}

/** Objective trend bands in % body-mass per week. */
export type ObjectiveTrendBand = { min: number; max: number };

export function objectiveTrendBand(
  objective: Objective | null | undefined,
): ObjectiveTrendBand {
  switch (objective) {
    case "Fat Loss":
      return { min: -1.0, max: -0.5 };
    case "Hypertrophy":
      return { min: 0.25, max: 0.5 };
    case "Strength":
      return { min: 0, max: 0.25 };
    default:
      return { min: -0.25, max: 0.25 };
  }
}

export function adaptiveTdee(input: TdeeInput): TdeeAdjustment {
  const from = addDays(input.onDate, -(TREND_WINDOW_DAYS - 1));
  const window = { from, to: input.onDate, days: TREND_WINDOW_DAYS };
  const weighIns = liveWeighIns(input.events, from, input.onDate, input.asOf);
  const rows = dailyRows(input.events, from, input.onDate, input.asOf);
  const confirmedDays = rows.filter((row) => row.has_confirmed_intake);
  const loggedDays = rows.filter((row) => row.logged_meal_count > 0);
  const current = latestTarget(input.events, input.onDate, input.asOf);
  const latestKg = weighIns.at(-1)?.weight_kg ?? input.profile?.weight_kg ?? null;
  const proteinPerKg = proteinFloorPerKg(input.objective ?? null);
  const proteinFloor =
    latestKg != null ? Math.round(latestKg * proteinPerKg) : null;
  const floorKcal = calorieFloorKcal(input.profile, latestKg);

  const currentWeek = rows.slice(-7);
  const priorWeek = rows.slice(0, 7);
  const loggingCurrent = currentWeek.filter((row) => row.logged_meal_count > 0).length;
  const loggingPrior = priorWeek.filter((row) => row.logged_meal_count > 0).length;
  const avgTrust =
    rows.length === 0
      ? 0
      : rows.reduce((sum, row) => sum + row.day_trust, 0) / rows.length;
  const adherence = adherenceScore7d(currentWeek, current);

  const blocked = completenessGate({
    weighIns,
    confirmedDays: confirmedDays.length,
    loggedDays: loggedDays.length,
    loggingCurrent,
    loggingPrior,
    avgTrust,
    adherence,
  });
  if (blocked) {
    return blockedAdjustment({
      window,
      current,
      proteinFloor,
      reason: blocked,
      weighIns: weighIns.length,
      confirmedDays: confirmedDays.length,
      loggedDays: loggedDays.length,
      span:
        weighIns.length >= 2
          ? daysBetween(weighIns[0]!.local_date, weighIns.at(-1)!.local_date)
          : 0,
    });
  }

  const meanIntake =
    confirmedDays.reduce((sum, row) => sum + row.verified.calories, 0) /
    confirmedDays.length;
  const weekDelta = sevenVsSeven(weighIns, input.onDate);
  if (weekDelta == null) {
    return blockedAdjustment({
      window,
      current,
      proteinFloor,
      reason: "insufficient_trend_span",
      weighIns: weighIns.length,
      confirmedDays: confirmedDays.length,
      loggedDays: loggedDays.length,
      span:
        weighIns.length >= 2
          ? daysBetween(weighIns[0]!.local_date, weighIns.at(-1)!.local_date)
          : 0,
    });
  }
  const dailySlope = weekDelta / 7;
  const estimated = clamp(
    Math.round(meanIntake - dailySlope * KCAL_PER_KG),
    floorKcal,
    MAX_TDEE_KCAL,
  );
  const weeklySlope = weekDelta;
  const energy = energyBalance(meanIntake, estimated);
  const priorKg = mean(
    weighIns
      .filter((row) => {
        const from = addDays(input.onDate, -13);
        const to = addDays(input.onDate, -7);
        return row.local_date >= from && row.local_date <= to;
      })
      .map((row) => row.weight_kg),
  );
  const trendPct = priorKg != null && priorKg > 0 ? (weekDelta / priorKg) * 100 : 0;
  const band = objectiveTrendBand(input.objective ?? null);

  let recommendedDelta = 0;
  let rationale = "N-HOLD-01";
  let recommendedCalories = current
    ? Math.max(floorKcal, current.calories)
    : Math.max(floorKcal, estimated);
  if (current) {
    const cap = weeklyStepCap(current.calories);
    if (trendPct > band.max) {
      recommendedDelta = -cap;
      rationale = "N-TDEE-01";
    } else if (trendPct < band.min) {
      recommendedDelta = cap;
      rationale = "N-TDEE-01";
    } else {
      recommendedDelta = 0;
      rationale = "N-HOLD-01";
    }
    recommendedCalories = Math.max(floorKcal, current.calories + recommendedDelta);
    recommendedDelta = recommendedCalories - current.calories;
  }

  const macros = macrosFor(
    recommendedCalories,
    current,
    proteinFloor ?? 0,
    latestKg,
    input.objective ?? null,
  );
  const proteinFloorApplied =
    proteinFloor != null && macros.protein_g >= proteinFloor &&
    (current == null || current.protein_g < proteinFloor);

  const explain = makeExplain({
    window,
    trigger: [
      `weight_slope_kg_per_week:${round2(weeklySlope)}`,
      `trend_pct_per_week:${round2(trendPct)}`,
      `intake_kcal:${Math.round(meanIntake)}`,
      `tdee_kcal:${estimated}`,
      `adherence_7d:${round2(adherence)}`,
      `avg_day_trust:${round2(avgTrust)}`,
    ].join("|"),
    delta: recommendedDelta,
    rationale: proteinFloorApplied ? "N-PROT-01" : rationale,
  });

  return {
    estimated_tdee_kcal: estimated,
    current_target: current,
    recommended_target: macros,
    recommended_delta_kcal: recommendedDelta,
    energy_balance: energy,
    weekly_weight_slope_kg: round2(weeklySlope),
    mean_confirmed_intake_kcal: Math.round(meanIntake),
    protein_floor_g: proteinFloor,
    protein_floor_applied: proteinFloorApplied,
    adjustment_blocked_reason: null,
    explain,
  };
}

export function tdeeRecommendations(tdee: TdeeAdjustment): EngineRecommendation[] {
  const explain = tdee.explain;
  if (tdee.adjustment_blocked_reason) {
    return [
      rec(
        "blocked",
        [explain.rationale_code],
        blockedSummary(tdee.adjustment_blocked_reason),
        explain,
      ),
    ];
  }
  const out: EngineRecommendation[] = [];
  if (tdee.protein_floor_applied && tdee.protein_floor_g != null) {
    out.push(
      rec(
        "protein_floor",
        ["N-PROT-01"],
        `El piso de proteína es ${tdee.protein_floor_g} g (${PROTEIN_FLOOR_G_PER_KG} g/kg). No bajes de ahí.`,
        { ...explain, rationale_code: "N-PROT-01" },
      ),
    );
  }
  if (tdee.recommended_delta_kcal === 0) {
    out.push(
      rec(
        "hold",
        ["N-HOLD-01"],
        "El TDEE estimado está cerca de tu objetivo actual. Te sugiero mantener las calorías esta semana.",
        { ...explain, rationale_code: "N-HOLD-01" },
      ),
    );
    return out;
  }
  const abs = Math.abs(tdee.recommended_delta_kcal);
  const direction = tdee.recommended_delta_kcal > 0 ? "subir" : "bajar";
  out.push(
    rec(
      "tdee_adjust",
      ["N-TDEE-01"],
      `Por la tendencia de 7 vs 7 días, te sugiero ${direction} ${abs} kcal al día esta semana. Confirma antes de cambiar el objetivo.`,
      { ...explain, rationale_code: "N-TDEE-01" },
    ),
  );
  return out;
}

function completenessGate(input: {
  weighIns: readonly { local_date: DateString }[];
  confirmedDays: number;
  loggedDays: number;
  loggingCurrent: number;
  loggingPrior: number;
  avgTrust: number;
  adherence: number;
}): AdjustmentBlockedReason | null {
  if (input.weighIns.length < MIN_WEIGH_INS) return "insufficient_weigh_ins";
  const span = daysBetween(input.weighIns[0]!.local_date, input.weighIns.at(-1)!.local_date);
  if (span < MIN_WEIGH_IN_SPAN_DAYS) return "insufficient_trend_span";
  if (
    input.loggingCurrent < MIN_LOGGING_DAYS_PER_WEEK ||
    input.loggingPrior < MIN_LOGGING_DAYS_PER_WEEK
  ) {
    return "insufficient_logged_days";
  }
  if (input.avgTrust < MIN_AVG_DAY_TRUST) return "insufficient_confirmed_intake";
  if (input.adherence < MIN_ADHERENCE_7D) return "low_adherence";
  return null;
}

function blockedAdjustment(input: {
  window: NutritionExplain["source_window"];
  current: MacroTotals | null;
  proteinFloor: number | null;
  reason: AdjustmentBlockedReason;
  weighIns: number;
  confirmedDays: number;
  loggedDays: number;
  span: number;
}): TdeeAdjustment {
  const code = blockedCode(input.reason);
  return {
    estimated_tdee_kcal: null,
    current_target: input.current,
    recommended_target: input.current,
    recommended_delta_kcal: 0,
    energy_balance: null,
    weekly_weight_slope_kg: null,
    mean_confirmed_intake_kcal: null,
    protein_floor_g: input.proteinFloor,
    protein_floor_applied: false,
    adjustment_blocked_reason: input.reason,
    explain: makeExplain({
      window: input.window,
      trigger: `weigh_ins:${input.weighIns}|span_days:${input.span}|logged_days:${input.loggedDays}|confirmed_days:${input.confirmedDays}`,
      delta: 0,
      rationale: code,
    }),
  };
}

function blockedCode(reason: AdjustmentBlockedReason): string {
  switch (reason) {
    case "insufficient_weigh_ins":
      return "N-BLOCK-WEIGH";
    case "insufficient_trend_span":
      return "N-BLOCK-SPAN";
    case "insufficient_logged_days":
      return "N-BLOCK-LOG";
    case "insufficient_confirmed_intake":
      return "N-BLOCK-CONFIRM";
    case "low_adherence":
      return "N-BLOCK-ADHERE";
  }
}

function blockedSummary(reason: AdjustmentBlockedReason): string {
  switch (reason) {
    case "insufficient_weigh_ins":
      return "Faltan pesajes en 14 días para ajustar el objetivo. No voy a adivinar el TDEE.";
    case "insufficient_trend_span":
      return "Los pesajes no cubren suficientes días. Registra el peso durante al menos una semana.";
    case "insufficient_logged_days":
      return "Faltan días con comida registrada. Sin eso no ajusto calorías.";
    case "insufficient_confirmed_intake":
      return "Hay estimaciones de IA sin confirmar. Confírmalas antes de usarlas como verdad nutricional.";
    case "low_adherence":
      return "La adherencia de 7 días está por debajo de 75%. No ajusto calorías hasta que el registro se estabilice.";
  }
}

function macrosFor(
  calories: number,
  current: MacroTotals | null,
  proteinFloor: number,
  weightKg: number | null | undefined,
  objective: Objective | null,
): MacroTotals {
  const proteinPerKg = proteinRate(objective);
  const fromRate =
    weightKg != null ? Math.round(weightKg * proteinPerKg) : proteinFloor;
  const protein_g = Math.max(proteinFloor, fromRate, current?.protein_g ?? 0);
  const fatShare = 0.25;
  let fat_g = Math.round((calories * fatShare) / 9);
  let carbKcal = calories - protein_g * 4 - fat_g * 9;
  if (carbKcal < 0) {
    fat_g = Math.max(0, Math.floor((calories - protein_g * 4) / 9));
    carbKcal = calories - protein_g * 4 - fat_g * 9;
  }
  return {
    calories,
    protein_g,
    carbs_g: Math.max(0, Math.round(carbKcal / 4)),
    fat_g,
  };
}

function proteinRate(objective: Objective | null): number {
  switch (objective) {
    case "Fat Loss":
      return 2.2;
    case "Hypertrophy":
    case "Strength":
      return 2;
    case "Marathon":
    case "General Health":
    default:
      return proteinFloorPerKg(objective);
  }
}

function energyBalance(intake: number, tdee: number): EnergyBalance {
  if (intake < tdee - TDEE_HOLD_BAND_KCAL) return "deficit";
  if (intake > tdee + TDEE_HOLD_BAND_KCAL) return "surplus";
  return "maintenance";
}

function sevenVsSeven(
  weighIns: readonly { local_date: DateString; weight_kg: number }[],
  onDate: DateString,
): number | null {
  const currentFrom = addDays(onDate, -6);
  const priorFrom = addDays(onDate, -13);
  const priorTo = addDays(onDate, -7);
  const current = mean(
    weighIns
      .filter((row) => row.local_date >= currentFrom && row.local_date <= onDate)
      .map((row) => row.weight_kg),
  );
  const prior = mean(
    weighIns
      .filter((row) => row.local_date >= priorFrom && row.local_date <= priorTo)
      .map((row) => row.weight_kg),
  );
  if (current == null || prior == null) return null;
  return current - prior;
}

/**
 * Frozen spec §3.5.2: 0.6 protein + 0.4 calorie, kcal-weighted over
 * logged days. Protein full-credits at ≥ 90% of target. Each side uses
 * partial credit `max(0, 1 - relative_miss / 0.5)` instead of a binary hit.
 */
export function adherenceScore7d(
  rows: readonly DailyMacroRow[],
  target: MacroTotals | null,
): number {
  const logged = rows.filter((row) => row.logged_meal_count > 0);
  if (logged.length === 0) return 0;
  let weighted = 0;
  let trustSum = 0;
  for (const row of logged) {
    const trust = kcalWeightedDayTrust(row);
    if (trust <= 0) continue;
    trustSum += trust;
    const dayScore =
      target == null || target.calories <= 0
        ? row.has_confirmed_intake
          ? 1
          : 0
        : ADHERENCE_PROTEIN_WEIGHT * proteinPartial(row.verified.protein_g, target.protein_g) +
          ADHERENCE_CALORIE_WEIGHT * caloriePartial(row.verified.calories, target.calories);
    weighted += trust * dayScore;
  }
  if (trustSum <= 0) return 0;
  return weighted / trustSum;
}

/** Verified kcal / (verified + flagged kcal). Unlogged or empty days are 0. */
export function kcalWeightedDayTrust(row: DailyMacroRow): number {
  const total = row.verified.calories + row.flagged.calories;
  if (total <= 0) return 0;
  return row.verified.calories / total;
}

function relativeMiss(actual: number, goal: number): number {
  if (goal <= 0) return 0;
  return Math.abs(actual - goal) / goal;
}

function partialCredit(miss: number): number {
  return Math.max(0, 1 - miss / ADHERENCE_PARTIAL_MISS_SPAN);
}

function proteinPartial(actual: number, targetProtein: number): number {
  if (targetProtein <= 0) return 1;
  const goal = targetProtein * ADHERENCE_PROTEIN_THRESHOLD;
  if (actual >= goal) return 1;
  return partialCredit((goal - actual) / goal);
}

function caloriePartial(actual: number, targetKcal: number): number {
  if (targetKcal <= 0) return 1;
  return partialCredit(relativeMiss(actual, targetKcal));
}

function mean(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function makeExplain(input: {
  window: NutritionExplain["source_window"];
  trigger: string;
  delta: number;
  rationale: string;
}): NutritionExplain {
  return {
    nutrition_rule_set_version: NUTRITION_RULE_SET_VERSION,
    source_window: input.window,
    trigger_metric: input.trigger,
    recommended_delta_kcal: input.delta,
    rationale_code: input.rationale,
  };
}

function rec(
  kind: EngineRecommendation["kind"],
  ruleIds: string[],
  summary_es: string,
  explain: NutritionExplain,
): EngineRecommendation {
  return {
    recommendation_id: `rec:${ruleIds.join("+")}:${explain.trigger_metric}`,
    kind,
    rule_ids: ruleIds,
    summary_es,
    requires_confirmation: true,
    state: "presented",
    explain,
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}
