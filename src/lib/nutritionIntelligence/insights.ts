import {
  insightHasSeventeenFields,
  type StoredInsightAcknowledgement,
  type ZyncIntelligenceInsight,
} from "@/lib/intelligence/insights";
import { addDays } from "@/lib/calendar";
import { fingerprintForInsight } from "@/lib/nutritionIntelligence/fingerprint";
import type { NutritionLedgerEventV1 } from "@/lib/nutritionIntelligence/ledger";
import { MIN_WEEKLY_AFFIRMED_DAYS, NUTRITION_RULE_SET_VERSION_V1_1 } from "@/lib/nutritionIntelligence/versions";
import { weeklyNutritionSummary, type WeeklyNutritionSummary } from "@/lib/nutritionIntelligence/weekly";
import type { CalorieVisibilityMode } from "@/lib/nutritionIntelligence/types";

export { insightHasSeventeenFields };

const SNAPSHOT = `nutrition_snapshot`;

function snapshotRef(end: string): string {
  return `${SNAPSHOT}:${end}:v1.1.0`;
}

function expiresEndOfDay(endLocalDate: string): string {
  return `${endLocalDate}T23:59:59.000Z`;
}

export function hydrateAcknowledgement(
  insight: ZyncIntelligenceInsight,
  ack: StoredInsightAcknowledgement | null,
  now: Date = new Date(),
): ZyncIntelligenceInsight {
  const fingerprint = insight.user_ack_or_dismissal.evidence_fingerprint;
  if (!ack || ack.insight_id !== insight.insight_id) {
    return {
      ...insight,
      user_ack_or_dismissal: {
        status: "unread",
        evidence_fingerprint: fingerprint,
        suppressed_by_prior_ack: false,
        updated_at: null,
      },
    };
  }
  const match = ack.evidence_fingerprint === fingerprint;
  const snoozedUntilMs = ack.snoozed_until ? Date.parse(ack.snoozed_until) : Number.NaN;
  const snoozeExpired = Number.isFinite(snoozedUntilMs) && snoozedUntilMs <= now.getTime();
  const suppressed = match && !snoozeExpired;
  return {
    ...insight,
    user_ack_or_dismissal: {
      status: suppressed ? ack.status : "unread",
      evidence_fingerprint: fingerprint,
      suppressed_by_prior_ack: suppressed,
      updated_at: ack.updated_at,
    },
  };
}

function baseInsight(input: {
  userId: string;
  insightType: string;
  week: WeeklyNutritionSummary;
  timezone: string;
  createdAt: string;
  objective: string;
  hideCalories: boolean;
  metrics: ZyncIntelligenceInsight["supporting_metric_refs"];
  coverageObserved: number;
  coverageExpected: number;
  meetsGate: boolean;
  confidence: ZyncIntelligenceInsight["confidence_class"];
  justification: string;
  limitations: string[];
  relevance: "primary" | "supporting" | "informational";
  actions: ZyncIntelligenceInsight["permitted_suggested_actions"];
  epistemic: ZyncIntelligenceInsight["evidence_provenance"]["epistemic_category"];
}): ZyncIntelligenceInsight {
  const period = {
    start_local_date: input.week.week_from,
    end_local_date: input.week.week_to,
    timezone: input.timezone,
    window_kind: "week_sun_sat" as const,
  };
  const draft: ZyncIntelligenceInsight = {
    insight_id: `nutrition:${input.insightType}:${input.week.week_from}:${input.week.week_to}:${NUTRITION_RULE_SET_VERSION_V1_1}`,
    user_id: input.userId,
    originating_engine: "nutrition",
    insight_type: input.insightType,
    observation_period: period,
    supporting_metric_refs: input.metrics,
    evidence_provenance: {
      epistemic_category: input.epistemic,
      source_breakdown: {
        e1_share: input.week.evidence_quality.mean_e1_share ?? 0,
        e2_share: input.week.evidence_quality.mean_e2_share ?? 0,
        e3_ai_share: input.week.evidence_quality.mean_e3_share ?? 0,
        e4_excluded_count: input.week.evidence_quality.e4_excluded_count,
      },
      is_causal_claim: false,
    },
    rule_set_version: NUTRITION_RULE_SET_VERSION_V1_1,
    data_coverage: {
      observed_units: input.coverageObserved,
      expected_units: input.coverageExpected,
      coverage_ratio: input.week.affirmed_coverage_ratio,
      meets_minimum_gate: input.meetsGate,
    },
    confidence_class: input.confidence,
    confidence_justification: input.justification,
    known_limitations: input.limitations,
    goal_relevance: {
      user_objective: input.objective,
      relevance_level: input.relevance,
    },
    permitted_suggested_actions: input.actions,
    safety_restrictions: {
      hide_calories_when_user_opted_out: input.hideCalories,
      prohibited_framing: ["no_causal_claim", "no_medical_diagnosis", "no_restrictive_prescription"],
      escalation_flag: "none",
    },
    created_at: input.createdAt,
    expires_at: expiresEndOfDay(addDays(input.week.week_to, 1)),
    user_ack_or_dismissal: {
      status: "unread",
      evidence_fingerprint: "",
      suppressed_by_prior_ack: false,
      updated_at: null,
    },
    recommendation_outcome_ref: null,
  };
  const evidence_fingerprint = fingerprintForInsight(draft, input.week.days);
  return {
    ...draft,
    user_ack_or_dismissal: {
      ...draft.user_ack_or_dismissal,
      evidence_fingerprint,
    },
  };
}

export function computeNutritionInsights(input: {
  userId: string;
  events: readonly NutritionLedgerEventV1[];
  localDate: string;
  timezone?: string;
  objective?: string;
  calorieVisibilityMode?: CalorieVisibilityMode;
  acknowledgements?: readonly StoredInsightAcknowledgement[];
  asOf?: Date | string;
  now?: Date;
}): ZyncIntelligenceInsight[] {
  const timezone = input.timezone ?? "America/Bogota";
  const now = input.now ?? (input.asOf instanceof Date ? input.asOf : new Date());
  const createdAt = now.toISOString();
  const week = weeklyNutritionSummary(input.events, input.localDate, input.asOf ?? now);
  const hideCalories = (input.calorieVisibilityMode ?? "standard") !== "standard";
  const objective = input.objective ?? "General Health";
  const acks = input.acknowledgements ?? [];
  const ackFor = (id: string) => acks.find((a) => a.insight_id === id) ?? null;

  const insights: ZyncIntelligenceInsight[] = [];
  const limitations = [
    "Evidence-class weights are unvalidated internal heuristics (NAS-07).",
    "Full-day averages use affirmed_complete days only.",
  ];
  if (week.coverage_status !== "affirmed_coverage_met") {
    limitations.push("Insufficient affirmed days for weekly adherence claims.");
  }

  const coverageInsight = baseInsight({
    userId: input.userId,
    insightType: "nutrition.logging_coverage",
    week,
    timezone,
    createdAt,
    objective,
    hideCalories,
    coverageObserved: week.affirmed_days.length,
    coverageExpected: 7,
    meetsGate: week.coverage_status === "affirmed_coverage_met",
    confidence: week.coverage_status === "affirmed_coverage_met" ? "moderate" : "insufficient",
    justification: `${week.affirmed_days.length}/7 affirmed_complete days`,
    limitations,
    relevance: "informational",
    epistemic: "user_reported",
    metrics: [
      {
        metric_key: "affirmed_days",
        value: week.affirmed_days.length,
        unit: "days",
        source_snapshot_ref: snapshotRef(week.week_to),
      },
      {
        metric_key: "coverage_ratio",
        value: week.affirmed_coverage_ratio,
        unit: "ratio",
        source_snapshot_ref: snapshotRef(week.week_to),
      },
    ],
    actions: [
      {
        action_id: "keep_logging",
        label_es: "Sigue registrando para completar la semana",
        action_kind: "keep_logging_for_coverage",
        mutates_target: false,
      },
    ],
  });
  insights.push(hydrateAcknowledgement(coverageInsight, ackFor(coverageInsight.insight_id), now));

  if (week.protein_consistency.days_with_complete_protein >= MIN_WEEKLY_AFFIRMED_DAYS) {
    const proteinInsight = baseInsight({
      userId: input.userId,
      insightType: "nutrition.protein_consistency",
      week,
      timezone,
      createdAt,
      objective,
      hideCalories,
      coverageObserved: week.protein_consistency.days_with_complete_protein,
      coverageExpected: 7,
      meetsGate: true,
      confidence: "moderate",
      justification: `${week.protein_consistency.days_with_complete_protein} affirmed days with complete protein`,
      limitations,
      relevance: "primary",
      epistemic: "measured",
      metrics: [
        {
          metric_key: "weekly_avg_protein_g",
          value: week.avg_protein_g_affirmed,
          unit: "g",
          source_snapshot_ref: snapshotRef(week.week_to),
        },
        {
          metric_key: "protein_hit_rate",
          value: week.protein_consistency.hit_rate_90pct,
          unit: "ratio",
          source_snapshot_ref: snapshotRef(week.week_to),
        },
      ],
      actions: [
        {
          action_id: "review_protein",
          label_es: "Revisa tu proteína por comida",
          action_kind: "review_protein_distribution",
          mutates_target: false,
        },
      ],
    });
    insights.push(hydrateAcknowledgement(proteinInsight, ackFor(proteinInsight.insight_id), now));
  }

  if (
    week.coverage_status === "affirmed_coverage_met" &&
    week.weekend_vs_weekday.subgroup_coverage_met &&
    week.weekend_vs_weekday.pattern !== "insufficient_data"
  ) {
    const patternInsight = baseInsight({
      userId: input.userId,
      insightType: "nutrition.weekend_weekday_pattern",
      week,
      timezone,
      createdAt,
      objective,
      hideCalories,
      coverageObserved: week.affirmed_days.length,
      coverageExpected: 7,
      meetsGate: week.coverage_status === "affirmed_coverage_met",
      confidence: week.coverage_status === "affirmed_coverage_met" ? "low" : "insufficient",
      justification: `weekend vs weekday pattern: ${week.weekend_vs_weekday.pattern}`,
      limitations,
      relevance: "supporting",
      epistemic: "user_reported",
      metrics: [
        {
          metric_key: "weekend_avg_kcal",
          value: week.weekend_vs_weekday.weekend_avg_kcal,
          unit: "kcal",
          source_snapshot_ref: snapshotRef(week.week_to),
        },
        {
          metric_key: "weekday_avg_kcal",
          value: week.weekend_vs_weekday.weekday_avg_kcal,
          unit: "kcal",
          source_snapshot_ref: snapshotRef(week.week_to),
        },
      ],
      actions: [
        {
          action_id: "discuss_coach",
          label_es: "Coméntalo con el coach",
          action_kind: "discuss_with_coach",
          mutates_target: false,
        },
      ],
    });
    insights.push(hydrateAcknowledgement(patternInsight, ackFor(patternInsight.insight_id), now));
  }

  const qualityInsight = baseInsight({
    userId: input.userId,
    insightType: "nutrition.evidence_quality",
    week,
    timezone,
    createdAt,
    objective,
    hideCalories,
    coverageObserved: week.affirmed_days.length,
    coverageExpected: 7,
    meetsGate: week.affirmed_days.length > 0,
    confidence: week.affirmed_days.length >= MIN_WEEKLY_AFFIRMED_DAYS ? "moderate" : "low",
    justification: `mean E3 share ${week.evidence_quality.mean_e3_share ?? 0}`,
    limitations,
    relevance: "informational",
    epistemic: "ai_estimated",
    metrics: [
      {
        metric_key: "mean_e1_share",
        value: week.evidence_quality.mean_e1_share,
        unit: "ratio",
        source_snapshot_ref: snapshotRef(week.week_to),
      },
      {
        metric_key: "mean_e3_share",
        value: week.evidence_quality.mean_e3_share,
        unit: "ratio",
        source_snapshot_ref: snapshotRef(week.week_to),
      },
      {
        metric_key: "e4_excluded_count",
        value: week.evidence_quality.e4_excluded_count,
        unit: "count",
        source_snapshot_ref: snapshotRef(week.week_to),
      },
    ],
    actions: [
      {
        action_id: "confirm_pending",
        label_es: "Confirma las comidas estimadas pendientes",
        action_kind: "confirm_pending_meal",
        mutates_target: false,
      },
    ],
  });
  insights.push(hydrateAcknowledgement(qualityInsight, ackFor(qualityInsight.insight_id), now));

  return insights;
}
