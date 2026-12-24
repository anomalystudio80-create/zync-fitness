/**
 * Shared Intelligence Insight Registry contract (ZYNC-NUTRITION-INT-V1 v1.0-rc3 §5.2).
 * 17 fields. Insights are computed on read; only acknowledgements persist.
 */

export type IntelligenceEngine =
  | "muscle"
  | "nutrition"
  | "cross_domain"
  | "recovery"
  | "body"
  | "behavior"
  | "adaptive";

export type ConfidenceClass = "high" | "moderate" | "low" | "insufficient";

export type InsightWindowKind = "day" | "week_sun_sat" | "rolling_7d" | "rolling_14d" | "rolling_28d";

export type InsightSuggestedActionKind =
  | "confirm_pending_meal"
  | "log_from_meal_memory"
  | "review_protein_distribution"
  | "keep_logging_for_coverage"
  | "discuss_with_coach";

export type ZyncIntelligenceInsight = {
  insight_id: string;
  user_id: string;
  originating_engine: IntelligenceEngine;
  insight_type: string;
  observation_period: {
    start_local_date: string;
    end_local_date: string;
    timezone: string;
    window_kind: InsightWindowKind;
  };
  supporting_metric_refs: Array<{
    metric_key: string;
    value: number | string | boolean | null;
    unit: string | null;
    source_snapshot_ref: string;
  }>;
  evidence_provenance: {
    epistemic_category:
      | "measured"
      | "user_reported"
      | "reference_composition"
      | "ai_estimated"
      | "formula_derived"
      | "observational_association";
    source_breakdown: {
      e1_share: number;
      e2_share: number;
      e3_ai_share: number;
      e4_excluded_count: number;
    };
    is_causal_claim: false;
  };
  rule_set_version: string;
  data_coverage: {
    observed_units: number;
    expected_units: number;
    coverage_ratio: number;
    meets_minimum_gate: boolean;
  };
  confidence_class: ConfidenceClass;
  confidence_justification: string;
  known_limitations: string[];
  goal_relevance: {
    user_objective: string;
    relevance_level: "primary" | "supporting" | "informational";
  };
  permitted_suggested_actions: Array<{
    action_id: string;
    label_es: string;
    action_kind: InsightSuggestedActionKind;
    mutates_target: false;
  }>;
  safety_restrictions: {
    hide_calories_when_user_opted_out: boolean;
    prohibited_framing: string[];
    escalation_flag: "none" | "gentle_underfueling_check" | "professional_support_note";
  };
  created_at: string;
  expires_at: string;
  user_ack_or_dismissal: {
    status: "unread" | "acknowledged" | "dismissed";
    evidence_fingerprint: string;
    suppressed_by_prior_ack: boolean;
    updated_at: string | null;
  };
  recommendation_outcome_ref: string | null;
};

/** 17 logical contract fields; timestamps and confidence split into sibling keys. */
export const ZYNC_INSIGHT_FIELD_KEYS = [
  "insight_id",
  "user_id",
  "originating_engine",
  "insight_type",
  "observation_period",
  "supporting_metric_refs",
  "evidence_provenance",
  "rule_set_version",
  "data_coverage",
  "confidence_class",
  "confidence_justification",
  "known_limitations",
  "goal_relevance",
  "permitted_suggested_actions",
  "safety_restrictions",
  "created_at",
  "expires_at",
  "user_ack_or_dismissal",
  "recommendation_outcome_ref",
] as const;

export type StoredInsightAcknowledgement = {
  insight_id: string;
  evidence_fingerprint: string;
  status: "acknowledged" | "dismissed";
  snoozed_until?: string | null;
  updated_at: string | null;
};

export function insightHasSeventeenFields(insight: ZyncIntelligenceInsight): boolean {
  return ZYNC_INSIGHT_FIELD_KEYS.every((key) => Object.prototype.hasOwnProperty.call(insight, key));
}
