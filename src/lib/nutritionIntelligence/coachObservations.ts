import type { ZyncIntelligenceInsight } from "@/lib/intelligence/insights";
import {
  filterCoachOutput,
  hidesCalories,
  stripCalorieFields,
  stripInsightsForCoach,
} from "@/lib/nutritionIntelligence/calorieVisibility";
import { validateCoachObservationOutput } from "@/lib/nutritionIntelligence/modelOutput";
import type { CalorieVisibilityMode } from "@/lib/nutritionIntelligence/types";

/** Coach may only read verified observations. It cannot write the ledger. */
export const NUTRITION_COACH_PERMISSIONS = {
  read_verified_observations: true,
  write_ledger: false,
  override_evidence_class: false,
  invent_observations: false,
  mutate_targets: false,
  tool_access: [] as const,
} as const;

export type VerifiedCoachObservation = {
  observation_id: string;
  insight_type: string;
  headline: string;
  body: string;
  confidence_class: ZyncIntelligenceInsight["confidence_class"];
  coverage_met: boolean;
  is_causal_claim: false;
  originating_engine: ZyncIntelligenceInsight["originating_engine"];
  suggested_action_kind: string | null;
};

function observationCopy(insight: ZyncIntelligenceInsight, mode: CalorieVisibilityMode): { headline: string; body: string } {
  const type = insight.insight_type;
  const coverage = insight.data_coverage.meets_minimum_gate;
  const causalBan = "This is an observation, not a physiological cause.";
  let headline = type.replace(/[._]/g, " ");
  let body = insight.confidence_justification;
  if (type === "nutrition.logging_coverage") {
    headline = coverage ? "This week's log coverage" : "This week's log is still filling in";
    body = coverage
      ? "Enough affirmed days are on the ledger to talk about the week. Incomplete days still are not treated as low intake."
      : "Not enough affirmed complete days yet. Missing meals are missing records, not proof of low intake.";
  } else if (type === "nutrition.protein_consistency") {
    headline = "Protein logging consistency";
    body = "Protein figures below come from affirmed complete days only. Unknown macros stay unknown.";
  } else if (type === "nutrition.weekend_weekday_pattern") {
    headline = "Weekend vs weekday pattern";
    body = "Shown because both weekday and weekend coverage met the gate. It is a logging pattern, not a prescription.";
  } else if (type === "nutrition.evidence_quality") {
    headline = "How those meals were measured";
    body = "Estimated or unconfirmed items stay on their own shelf. They do not fill in as zero.";
  } else if (type.startsWith("cross.")) {
    headline = "Training and fueling, side by side";
    body = `${insight.confidence_justification} ${causalBan} No calories are inferred from lifting volume.`;
  }
  return {
    headline: filterCoachOutput(headline, mode),
    body: filterCoachOutput(body, mode),
  };
}

/**
 * Server-shaped verified observations. Code calculates; this function only
 * explains already-computed insights. The Coach cannot invent rows, override
 * evidence class, or see hidden calories.
 */
export function verifiedObservationsForCoach(input: {
  insights: readonly ZyncIntelligenceInsight[];
  mode: CalorieVisibilityMode;
}): VerifiedCoachObservation[] {
  const visible = stripInsightsForCoach(input.insights, input.mode).filter(
    (insight) =>
      !insight.user_ack_or_dismissal.suppressed_by_prior_ack &&
      insight.evidence_provenance.is_causal_claim === false,
  );
  return visible.map((insight) => {
    const copy = observationCopy(insight, input.mode);
    const raw = {
      observation_id: insight.insight_id,
      insight_type: insight.insight_type,
      headline: copy.headline,
      body: copy.body,
      confidence_class: insight.confidence_class,
      evidence_class: null,
      coverage_met: insight.data_coverage.meets_minimum_gate,
      is_causal_claim: false as const,
      calorie_hidden: hidesCalories(input.mode),
      suggested_action_kind: insight.permitted_suggested_actions[0]?.action_kind ?? null,
    };
    const validated = validateCoachObservationOutput(raw);
    return {
      observation_id: validated.observation_id,
      insight_type: validated.insight_type,
      headline: validated.headline,
      body: validated.body,
      confidence_class: validated.confidence_class,
      coverage_met: validated.coverage_met,
      is_causal_claim: false,
      originating_engine: insight.originating_engine,
      suggested_action_kind: validated.suggested_action_kind,
    };
  });
}

export function coachContextFromObservations(input: {
  observations: readonly VerifiedCoachObservation[];
  mode: CalorieVisibilityMode;
}): Record<string, unknown> {
  return stripCalorieFields(
    {
      nutrition_observations: input.observations,
      calorie_visibility_mode: input.mode,
      permissions: NUTRITION_COACH_PERMISSIONS,
      rules: [
        "Quote only these observations.",
        "Do not invent meals, totals, or evidence classes.",
        "Do not treat incomplete logging as inadequate intake.",
        "Do not claim muscle–nutrition causation.",
        "Do not calculate exercise calories from lifting volume.",
      ],
    },
    input.mode,
  );
}
