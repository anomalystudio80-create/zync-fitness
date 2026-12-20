import { addDays, daysBetween } from "@/lib/calendar";
import {
  dailyRows,
  latestTarget,
  liveWeighIns,
} from "@/lib/macroIntelligence/averages";
import {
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
  const adherence = adherence7d(currentWeek, current?.calories ?? null);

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
  const goalDelta = objectiveDelta(input.objective ?? null);
  const rawTarget = roundTo10(Math.max(floorKcal, estimated + goalDelta));
  const weeklySlope = weekDelta;
  const energy = energyBalance(meanIntake, estimated);

  let recommendedDelta = 0;
  let rationale = "N-TDEE-01";
  let recommendedCalories = rawTarget;
  if (current) {
    const gap = rawTarget - current.calories;
    const band = Math.max(TDEE_HOLD_BAND_KCAL, Math.abs(current.calories) * WEEKLY_STEP_PCT);
    if (Math.abs(gap) < band) {
      recommendedDelta = 0;
      recommendedCalories = Math.max(floorKcal, current.calories);
      rationale = "N-HOLD-01";
    } else {
      const cap = weeklyStepCap(current.calories);
      recommendedDelta = clamp(gap, -cap, cap);
      recommendedCalories = Math.max(floorKcal, current.calories + recommendedDelta);
      recommendedDelta = recommendedCalories - current.calories;
    }
  } else {
    recommendedCalories = Math.max(floorKcal, rawTarget);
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
      `intake_kcal:${Math.round(meanIntake)}`,
      `tdee_kcal:${estimated}`,
      `goal_delta:${goalDelta}`,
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

function objectiveDelta(objective: Objective | null): number {
  switch (objective) {
    case "Hypertrophy":
    case "Strength":
      return 250;
    case "Fat Loss":
      return -400;
    case "Marathon":
      return 150;
    case "General Health":
    default:
      return 0;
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

function adherence7d(rows: readonly DailyMacroRow[], targetKcal: number | null): number {
  if (rows.length === 0) return 0;
  if (targetKcal != null && targetKcal > 0) {
    const sum = rows.reduce(
      (acc, row) => acc + Math.min(1, row.verified.calories / targetKcal),
      0,
    );
    return sum / rows.length;
  }
  return rows.filter((row) => row.has_confirmed_intake).length / rows.length;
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

function roundTo10(value: number): number {
  return Math.round(value / 10) * 10;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}
