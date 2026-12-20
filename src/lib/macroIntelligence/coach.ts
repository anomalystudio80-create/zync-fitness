import type { MacroIntelligenceSnapshot } from "@/lib/macroIntelligence/types";

/**
 * Prompt block the Coach may read. Numbers come only from the snapshot;
 * the model is forbidden from inventing or recomputing them, and it must
 * never write the nutrition ledger.
 */
export function formatMacroIntelligence(
  snapshot: MacroIntelligenceSnapshot | null | undefined,
): string {
  if (!snapshot) {
    return [
      "MACRO INTELLIGENCE",
      "No engine snapshot is attached. Do not invent calories, macros, TDEE, or weigh-ins.",
    ].join("\n");
  }

  const recs = snapshot.recommendations.map((row) => {
    return `  - ${row.kind} [${row.rule_ids.join(", ")}] ${row.summary_es} (state=${row.state}, confirm=${row.requires_confirmation})`;
  });
  const flagged = snapshot.flagged_meals.map((meal) => {
    return `  - ${meal.local_date} ${meal.meal_id}: ${meal.unconfirmed_item_count} unconfirmed (${meal.source_types.join(", ")})`;
  });
  const tdee = snapshot.tdee;
  const blocked = tdee.adjustment_blocked_reason
    ? ` BLOCKED ${tdee.adjustment_blocked_reason}`
    : "";
  const target = tdee.current_target
    ? `${tdee.current_target.calories} kcal P${tdee.current_target.protein_g}/C${tdee.current_target.carbs_g}/F${tdee.current_target.fat_g}`
    : "none";
  const recommended = tdee.recommended_target
    ? `${tdee.recommended_target.calories} kcal Δ${tdee.recommended_delta_kcal}`
    : "none";

  return [
    "MACRO INTELLIGENCE (hidden — quote these numbers only; never recompute)",
    `ruleset_version: ${snapshot.ruleset_version}. as_of: ${snapshot.as_of}. local_date: ${snapshot.local_date}. week: ${snapshot.week.from}..${snapshot.week.to}.`,
    "Coach rules: numbers_source=engine_only. You must not write the nutrition ledger. Unconfirmed AI estimates are flagged, not verified truth.",
    `Today verified: ${snapshot.today.verified.calories} kcal P${snapshot.today.verified.protein_g} C${snapshot.today.verified.carbs_g} F${snapshot.today.verified.fat_g}. Flagged (excluded): ${snapshot.today.flagged.calories} kcal.`,
    `Rolling 7d verified avg: ${snapshot.rolling_7d.average_verified.calories} kcal (${snapshot.rolling_7d.confirmed_days}/${snapshot.rolling_7d.days} confirmed days).`,
    `Sun–Sat week verified avg: ${snapshot.weekly.average_verified.calories} kcal (${snapshot.weekly.from}..${snapshot.weekly.to}).`,
    `TDEE: estimated=${tdee.estimated_tdee_kcal ?? "none"} kcal, intake=${tdee.mean_confirmed_intake_kcal ?? "none"}, balance=${tdee.energy_balance ?? "unknown"}, slope=${tdee.weekly_weight_slope_kg ?? "none"} kg/week, current_target=${target}, recommended=${recommended}${blocked} rules=${tdee.explain.rationale_code} delta=${tdee.explain.recommended_delta_kcal}.`,
    flagged.length
      ? `Flagged unconfirmed meals (do not treat as verified):\n${flagged.join("\n")}`
      : "Flagged unconfirmed meals: (none).",
    recs.length
      ? `Recommendations (present as questions; never claim they were applied):\n${recs.join("\n")}`
      : "Recommendations: (none).",
    "If a value is missing from this snapshot, say you do not have it.",
  ]
    .filter(Boolean)
    .join("\n");
}
