import { addDays, daysBetween } from "@/lib/calendar";
import {
  dailyRows,
  latestTarget,
  liveWeighIns,
} from "@/lib/macroIntelligence/averages";
import {
  KCAL_PER_KG,
  MAX_TDEE_KCAL,
  MAX_WEEKLY_KCAL_STEP,
  MIN_CONFIRMED_LOG_DAYS,
  MIN_TDEE_KCAL,
  MIN_WEIGH_INS,
  MIN_WEIGH_IN_SPAN_DAYS,
  NUTRITION_RULE_SET_VERSION,
  PROTEIN_FLOOR_G_PER_KG,
  TDEE_HOLD_BAND_KCAL,
  TREND_WINDOW_DAYS,
} from "@/lib/macroIntelligence/versions";
import type {
  AdjustmentBlockedReason,
  EnergyBalance,
  EngineRecommendation,
  LedgerEvent,
  MacroTotals,
  NutritionExplain,
  TdeeAdjustment,
} from "@/lib/macroIntelligence/types";
import type { DateString, Objective } from "@/types/database";

export type TdeeInput = {
  events: readonly LedgerEvent[];
  onDate: DateString;
  asOf?: Date | string;
  objective?: Objective | null;
};

export function adaptiveTdee(input: TdeeInput): TdeeAdjustment {
  const from = addDays(input.onDate, -(TREND_WINDOW_DAYS - 1));
  const window = { from, to: input.onDate, days: TREND_WINDOW_DAYS };
  const weighIns = liveWeighIns(input.events, from, input.onDate, input.asOf);
  const rows = dailyRows(input.events, from, input.onDate, input.asOf);
  const confirmedDays = rows.filter((row) => row.has_confirmed_intake);
  const loggedDays = rows.filter((row) => row.logged_meal_count > 0);
  const current = latestTarget(input.events, input.onDate, input.asOf);
  const latestKg = weighIns.at(-1)?.weight_kg ?? null;
  const proteinFloor =
    latestKg != null ? Math.round(latestKg * PROTEIN_FLOOR_G_PER_KG) : null;

  const blocked = completenessGate(weighIns, confirmedDays.length, loggedDays.length);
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
  const slope = olsSlope(
    weighIns.map((row) => ({
      x: daysBetween(from, row.local_date),
      y: row.weight_kg,
    })),
  );
  const estimated = clamp(
    Math.round(meanIntake - slope * KCAL_PER_KG),
    MIN_TDEE_KCAL,
    MAX_TDEE_KCAL,
  );
  const goalDelta = objectiveDelta(input.objective ?? null);
  const rawTarget = roundTo10(estimated + goalDelta);
  const weeklySlope = slope * 7;
  const energy = energyBalance(meanIntake, estimated);

  let recommendedDelta = 0;
  let rationale = "N-TDEE-01";
  let recommendedCalories = rawTarget;
  if (current) {
    const gap = rawTarget - current.calories;
    if (Math.abs(gap) < TDEE_HOLD_BAND_KCAL) {
      recommendedDelta = 0;
      recommendedCalories = current.calories;
      rationale = "N-HOLD-01";
    } else {
      recommendedDelta = clamp(gap, -MAX_WEEKLY_KCAL_STEP, MAX_WEEKLY_KCAL_STEP);
      recommendedCalories = current.calories + recommendedDelta;
    }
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
      `Por la tendencia de 14 días, te sugiero ${direction} ${abs} kcal al día esta semana. Confirma antes de cambiar el objetivo.`,
      { ...explain, rationale_code: "N-TDEE-01" },
    ),
  );
  return out;
}

function completenessGate(
  weighIns: readonly { local_date: DateString }[],
  confirmedDays: number,
  loggedDays: number,
): AdjustmentBlockedReason | null {
  if (weighIns.length < MIN_WEIGH_INS) return "insufficient_weigh_ins";
  const span = daysBetween(weighIns[0]!.local_date, weighIns.at(-1)!.local_date);
  if (span < MIN_WEIGH_IN_SPAN_DAYS) return "insufficient_trend_span";
  if (loggedDays < MIN_CONFIRMED_LOG_DAYS && confirmedDays < MIN_CONFIRMED_LOG_DAYS) {
    return "insufficient_logged_days";
  }
  if (confirmedDays < MIN_CONFIRMED_LOG_DAYS) return "insufficient_confirmed_intake";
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
      return Math.max(PROTEIN_FLOOR_G_PER_KG, 1.6);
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

function olsSlope(points: Array<{ x: number; y: number }>): number {
  if (points.length < 2) return 0;
  const n = points.length;
  const meanX = points.reduce((sum, p) => sum + p.x, 0) / n;
  const meanY = points.reduce((sum, p) => sum + p.y, 0) / n;
  let num = 0;
  let den = 0;
  for (const point of points) {
    const dx = point.x - meanX;
    num += dx * (point.y - meanY);
    den += dx * dx;
  }
  if (den === 0) return 0;
  return num / den;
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
