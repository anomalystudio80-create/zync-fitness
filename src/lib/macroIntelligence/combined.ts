import type { MuscleIntelligenceSnapshot } from "@/lib/muscleIntelligence/types";
import type { MacroIntelligenceSnapshot } from "@/lib/macroIntelligence/types";

export type CombinedCoachInsight = {
  kind: "hold_volume" | "none";
  rule_ids: string[];
  summary_es: string | null;
  caloric_deficit: boolean;
  stalled_or_rising_rir: boolean;
  stalled_lifts: string[];
  high_rir_lifts: string[];
};

/**
 * Read-only join of Muscle + Macro snapshots. Coach may quote this; it
 * must never write either ledger. A caloric deficit plus stalled lifts
 * or high/rising RIR means hold volume, not push load.
 */
export function combinedCoachInsight(
  muscle: MuscleIntelligenceSnapshot | null | undefined,
  macro: MacroIntelligenceSnapshot | null | undefined,
): CombinedCoachInsight {
  const empty: CombinedCoachInsight = {
    kind: "none",
    rule_ids: [],
    summary_es: null,
    caloric_deficit: false,
    stalled_or_rising_rir: false,
    stalled_lifts: [],
    high_rir_lifts: [],
  };
  if (!muscle || !macro) return empty;

  const caloric_deficit = macro.tdee.energy_balance === "deficit";
  const stalled_lifts = muscle.exercises
    .filter(
      (exercise) =>
        exercise.flags.includes("stall") ||
        exercise.next_target.explain.rationale_code === "M-STALL-01",
    )
    .map((exercise) => exercise.exercise_name);
  const high_rir_lifts = muscle.exercises
    .filter((exercise) => meanRir(exercise.last_exposure?.working_sets) >= 4)
    .map((exercise) => exercise.exercise_name);
  const stalled_or_rising_rir = stalled_lifts.length > 0 || high_rir_lifts.length > 0;

  if (caloric_deficit && stalled_or_rising_rir) {
    const names = [...new Set([...stalled_lifts, ...high_rir_lifts])].join(", ");
    return {
      kind: "hold_volume",
      rule_ids: ["N-X-HOLD-01"],
      summary_es: `Estás en déficit calórico y ${names || "los levantamientos"} no avanzan (RIR alto o estancado). Te sugiero mantener el volumen y no subir carga hasta estar en mantenimiento.`,
      caloric_deficit,
      stalled_or_rising_rir,
      stalled_lifts,
      high_rir_lifts,
    };
  }

  return {
    ...empty,
    caloric_deficit,
    stalled_or_rising_rir,
    stalled_lifts,
    high_rir_lifts,
  };
}

/**
 * Combined read-only Coach context. Muscle and Macro ledgers stay
 * independent; this helper only formats the join. Callers still inject
 * `formatMuscleIntelligence` and `formatMacroIntelligence` separately.
 */
export function formatCombinedIntelligence(
  muscle: MuscleIntelligenceSnapshot | null | undefined,
  macro: MacroIntelligenceSnapshot | null | undefined,
): string {
  const insight = combinedCoachInsight(muscle, macro);
  if (insight.kind === "hold_volume") {
    return [
      "COMBINED INTELLIGENCE (read-only join — never write either ledger)",
      `caloric_deficit=${insight.caloric_deficit} stalled_or_rising_rir=${insight.stalled_or_rising_rir} rules=${insight.rule_ids.join(",")}`,
      insight.summary_es,
      "Recommend maintenance / holding volume. Do not push load. Present as a question; never claim a routine or target changed.",
      "Coach must not write the completion ledger. Coach must not write the nutrition ledger.",
    ].join("\n");
  }
  return [
    "COMBINED INTELLIGENCE (read-only join — never write either ledger)",
    muscle && macro
      ? `caloric_deficit=${insight.caloric_deficit} stalled_or_rising_rir=${insight.stalled_or_rising_rir}. No cross-ledger hold.`
      : "Attach both Muscle and Macro snapshots to join them. Never invent the join.",
    "Coach must not write the completion ledger. Coach must not write the nutrition ledger.",
  ].join("\n");
}

function meanRir(
  sets: Array<{ rir: number | null }> | undefined,
): number {
  if (!sets || sets.length === 0) return 0;
  const values = sets.map((set) => set.rir).filter((value): value is number => value != null);
  if (values.length === 0) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}
