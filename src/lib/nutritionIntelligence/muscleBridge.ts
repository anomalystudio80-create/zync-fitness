import type { StoredInsightAcknowledgement, ZyncIntelligenceInsight } from "@/lib/intelligence/insights";
import type { MuscleInsightsSnapshot } from "@/lib/muscleIntelligence/insights";
import type { MuscleIntelligenceSnapshot } from "@/lib/muscleIntelligence/types";
import { fingerprintForInsight } from "@/lib/nutritionIntelligence/fingerprint";
import { hydrateAcknowledgement } from "@/lib/nutritionIntelligence/insights";
import type { NutritionLedgerEventV1 } from "@/lib/nutritionIntelligence/ledger";
import { MIN_WEEKLY_AFFIRMED_DAYS, NUTRITION_RULE_SET_VERSION_V1_1 } from "@/lib/nutritionIntelligence/versions";
import { weeklyNutritionSummary } from "@/lib/nutritionIntelligence/weekly";
import type { CalorieVisibilityMode } from "@/lib/nutritionIntelligence/types";
import { maxSeq } from "@/lib/nutritionIntelligence/ledger";

/**
 * Read-only Muscle Intelligence projection. Never writes muscle tables,
 * ledgers, or snapshots. Callers pass already-computed Muscle outputs.
 */
export type MuscleReadModel = {
  completed_workouts: number;
  total_effective_sets: number;
  high_volume: boolean;
  stalled_or_high_rir: boolean;
};

export function muscleReadModelFromSnapshot(snapshot: MuscleIntelligenceSnapshot | null | undefined): MuscleReadModel | null {
  if (!snapshot) return null;
  const completed = snapshot.adherence.completed_sessions_14d;
  const sets = snapshot.muscles.reduce((sum, m) => sum + m.effective_sets_7d, 0);
  const highVolume = snapshot.muscles.some((m) => m.volume_status === "high" || m.volume_status === "over_mrv");
  const stalled = snapshot.exercises.some(
    (ex) => ex.flags.includes("stall") || ex.next_target.explain.rationale_code === "M-STALL-01",
  );
  const highRir = snapshot.exercises.some((ex) =>
    (ex.last_exposure?.working_sets ?? []).some((set) => (set.rir ?? 0) >= 4),
  );
  return {
    completed_workouts: completed,
    total_effective_sets: sets,
    high_volume: highVolume,
    stalled_or_high_rir: stalled || highRir,
  };
}

export function muscleReadModelFromInsights(snapshot: MuscleInsightsSnapshot | null | undefined): MuscleReadModel | null {
  if (!snapshot) return null;
  const sets = snapshot.muscles.reduce((sum, m) => sum + m.effective_sets_7d, 0);
  return {
    completed_workouts: snapshot.muscles.filter((m) => m.effective_sets_7d > 0).length > 0 ? 2 : 0,
    total_effective_sets: sets,
    high_volume: snapshot.muscles.some((m) => m.volume_status === "high"),
    stalled_or_high_rir: false,
  };
}

export function computeCrossDomainInsights(input: {
  userId: string;
  events: readonly NutritionLedgerEventV1[];
  localDate: string;
  timezone?: string;
  objective?: string;
  calorieVisibilityMode?: CalorieVisibilityMode;
  muscle: MuscleReadModel | null;
  acknowledgements?: readonly StoredInsightAcknowledgement[];
  asOf?: Date | string;
  now?: Date;
}): ZyncIntelligenceInsight[] {
  const muscle = input.muscle;
  const timezone = input.timezone ?? "America/Bogota";
  const now = input.now ?? new Date();
  const week = weeklyNutritionSummary(input.events, input.localDate, input.asOf ?? now);
  const hideCalories = (input.calorieVisibilityMode ?? "standard") !== "standard";
  const seq = maxSeq(input.events, input.asOf ?? now);
  const proteinDays = week.protein_consistency.days_with_complete_protein;
  const nutritionGate = week.affirmed_days.length >= MIN_WEEKLY_AFFIRMED_DAYS;
  const proteinGate = proteinDays >= MIN_WEEKLY_AFFIRMED_DAYS;
  const muscleGate = muscle != null && muscle.completed_workouts >= 2;

  if (!muscle || !nutritionGate || !muscleGate) {
    return [];
  }

  const insights: ZyncIntelligenceInsight[] = [];
  const period = {
    start_local_date: week.week_from,
    end_local_date: week.week_to,
    timezone,
    window_kind: "week_sun_sat" as const,
  };
  const breakdown = {
    e1_share: week.evidence_quality.mean_e1_share ?? 0,
    e2_share: week.evidence_quality.mean_e2_share ?? 0,
    e3_ai_share: week.evidence_quality.mean_e3_share ?? 0,
    e4_excluded_count: week.evidence_quality.e4_excluded_count,
  };
  const ruleSet = `muscle-1.0.0+${NUTRITION_RULE_SET_VERSION_V1_1}`;

  const make = (
    insightType: string,
    metrics: ZyncIntelligenceInsight["supporting_metric_refs"],
    justification: string,
  ): ZyncIntelligenceInsight => {
    const draft: ZyncIntelligenceInsight = {
      insight_id: `cross_domain:${insightType}:${week.week_from}:${week.week_to}:${ruleSet}`,
      user_id: input.userId,
      originating_engine: "cross_domain",
      insight_type: insightType,
      observation_period: period,
      supporting_metric_refs: metrics,
      evidence_provenance: {
        epistemic_category: "observational_association",
        source_breakdown: breakdown,
        is_causal_claim: false,
      },
      rule_set_version: ruleSet,
      data_coverage: {
        observed_units: week.affirmed_days.length,
        expected_units: 7,
        coverage_ratio: week.affirmed_coverage_ratio,
        meets_minimum_gate: true,
      },
      confidence_class: "moderate",
      confidence_justification: justification,
      known_limitations: [
        "Observational association only — not a causal claim.",
        "Muscle ledger is consumed read-only.",
      ],
      goal_relevance: {
        user_objective: input.objective ?? "General Health",
        relevance_level: "supporting",
      },
      permitted_suggested_actions: [
        {
          action_id: "discuss_with_coach",
          label_es: "Revísalo con el coach",
          action_kind: "discuss_with_coach",
          mutates_target: false,
        },
      ],
      safety_restrictions: {
        hide_calories_when_user_opted_out: hideCalories,
        prohibited_framing: ["no_causal_claim", "no_medical_diagnosis", "no_restrictive_prescription"],
        escalation_flag: "none",
      },
      created_at: now.toISOString(),
      expires_at: `${week.week_to}T23:59:59.000Z`,
      user_ack_or_dismissal: {
        status: "unread",
        evidence_fingerprint: "",
        suppressed_by_prior_ack: false,
        updated_at: null,
      },
      recommendation_outcome_ref: null,
    };
    const evidence_fingerprint = fingerprintForInsight(draft, week.days, seq);
    return hydrateAcknowledgement(
      {
        ...draft,
        user_ack_or_dismissal: { ...draft.user_ack_or_dismissal, evidence_fingerprint },
      },
      input.acknowledgements?.find((a) => a.insight_id === draft.insight_id) ?? null,
      now,
    );
  };

  const proteinAvg = week.avg_protein_g_affirmed;
  const proteinTarget = week.affirmed_days.find((d) => d.target?.protein_g)?.target?.protein_g ?? null;
  const proteinPct = proteinAvg != null && proteinTarget ? proteinAvg / proteinTarget : null;

  if (muscle.high_volume && proteinGate && proteinPct != null && proteinPct < 0.8) {
    insights.push(
      make(
        "cross.high_volume_low_protein_cooccurrence",
        [
          {
            metric_key: "total_effective_sets",
            value: muscle.total_effective_sets,
            unit: "sets",
            source_snapshot_ref: "muscle_snapshot:read_only",
          },
          {
            metric_key: "weekly_avg_protein_g",
            value: proteinAvg,
            unit: "g",
            source_snapshot_ref: `nutrition_snapshot:${week.week_to}:v1.1.0`,
          },
        ],
        "High training volume co-occurs with protein below 80% of target on affirmed days",
      ),
    );
  }

  const kcalTarget = week.affirmed_days.find((d) => d.target)?.target?.calories ?? null;
  const kcalPct =
    week.avg_recorded_kcal_affirmed != null && kcalTarget
      ? week.avg_recorded_kcal_affirmed / kcalTarget
      : null;
  if (
    !hideCalories &&
    muscle.stalled_or_high_rir &&
    kcalPct != null &&
    kcalPct <= 0.85
  ) {
    insights.push(
      make(
        "cross.lower_intake_and_flat_progression",
        [
          {
            metric_key: "kcal_vs_target_ratio",
            value: kcalPct,
            unit: "ratio",
            source_snapshot_ref: `nutrition_snapshot:${week.week_to}:v1.1.0`,
          },
        ],
        "Logged intake on affirmed days sits below target alongside demanding training",
      ),
    );
  }

  if (muscle.completed_workouts >= 3 && week.affirmed_days.length >= 5 && proteinPct != null && proteinPct >= 0.9) {
    insights.push(
      make(
        "cross.consistent_training_and_fueling",
        [
          {
            metric_key: "completed_workouts",
            value: muscle.completed_workouts,
            unit: "workouts",
            source_snapshot_ref: "muscle_snapshot:read_only",
          },
          {
            metric_key: "affirmed_days",
            value: week.affirmed_days.length,
            unit: "days",
            source_snapshot_ref: `nutrition_snapshot:${week.week_to}:v1.1.0`,
          },
        ],
        "Training frequency and affirmed protein logging both meet consistency gates",
      ),
    );
  }

  return insights;
}
