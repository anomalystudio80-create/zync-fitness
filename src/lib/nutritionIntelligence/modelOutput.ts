import {
  SCANNER_MAX_ITEMS,
  SCANNER_MAX_NAME,
  SCANNER_MAX_PORTION,
  UntrustedInputError,
  assertFiniteNonNegative,
  assertNoForbiddenModelKeys,
  assertObject,
  assertUntrustedPayload,
  sanitizeUntrustedText,
} from "@/lib/nutritionIntelligence/untrusted";

export const SCANNER_CANDIDATE_KEYS = [
  "raw_index",
  "name",
  "portion",
  "grams",
  "calories",
  "kcal",
  "protein_g",
  "carbs_g",
  "fat_g",
  "confidence",
] as const;

export const COACH_OBSERVATION_KEYS = [
  "observation_id",
  "insight_type",
  "headline",
  "body",
  "confidence_class",
  "evidence_class",
  "coverage_met",
  "is_causal_claim",
  "calorie_hidden",
  "suggested_action_kind",
] as const;

const CONFIDENCE = new Set(["high", "medium", "low"]);
const COACH_CONFIDENCE = new Set(["high", "moderate", "low", "insufficient"]);
const EVIDENCE = new Set([
  "E1_reference_weighed",
  "E2_reference_household",
  "E3_ai_confirmed",
  "E4_unconfirmed_estimate",
]);

function rejectUnknownKeys(obj: Record<string, unknown>, allowed: readonly string[], label: string): void {
  for (const key of Object.keys(obj)) {
    if (!allowed.includes(key)) {
      throw new UntrustedInputError(`${label} has unexpected key: ${key}`);
    }
  }
}

export type ValidatedScannerCandidate = {
  raw_index: number;
  name: string;
  portion: string;
  grams: number | null;
  calories: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  confidence: "high" | "medium" | "low";
};

/**
 * Strict scanner-model output: allowlisted fields, bounded types, no tool-call
 * payloads, unknown macros stay null (never coerced to 0).
 */
export function validateScannerModelOutput(raw: unknown): ValidatedScannerCandidate[] {
  assertUntrustedPayload(raw, "scanner_model_output");
  if (!Array.isArray(raw)) throw new UntrustedInputError("scanner_model_output must be an array");
  if (raw.length > SCANNER_MAX_ITEMS) {
    throw new UntrustedInputError(`scanner_model_output exceeds ${SCANNER_MAX_ITEMS}`);
  }
  return raw.map((entry, index) => {
    const obj = assertObject(entry, `scanner_model_output[${index}]`);
    rejectUnknownKeys(obj, SCANNER_CANDIDATE_KEYS, `scanner_model_output[${index}]`);
    const name = sanitizeUntrustedText(obj.name, SCANNER_MAX_NAME);
    if (!name) throw new UntrustedInputError(`scanner_model_output[${index}].name is empty`);
    const calories = assertFiniteNonNegative(obj.calories ?? obj.kcal ?? null, `calories[${index}]`);
    const protein = assertFiniteNonNegative(obj.protein_g, `protein_g[${index}]`);
    const carbs = assertFiniteNonNegative(obj.carbs_g, `carbs_g[${index}]`);
    const fat = assertFiniteNonNegative(obj.fat_g, `fat_g[${index}]`);
    const confidence =
      obj.confidence === "high" || obj.confidence === "medium" || obj.confidence === "low"
        ? obj.confidence
        : "low";
    if (!CONFIDENCE.has(confidence)) {
      throw new UntrustedInputError(`scanner_model_output[${index}].confidence invalid`);
    }
    return {
      raw_index: typeof obj.raw_index === "number" ? obj.raw_index : index,
      name,
      portion: sanitizeUntrustedText(obj.portion ?? "", SCANNER_MAX_PORTION),
      grams: assertFiniteNonNegative(obj.grams, `grams[${index}]`),
      calories,
      protein_g: protein,
      carbs_g: carbs,
      fat_g: fat,
      confidence,
    };
  });
}

export type ValidatedCoachObservation = {
  observation_id: string;
  insight_type: string;
  headline: string;
  body: string;
  confidence_class: "high" | "moderate" | "low" | "insufficient";
  evidence_class: "E1_reference_weighed" | "E2_reference_household" | "E3_ai_confirmed" | "E4_unconfirmed_estimate" | null;
  coverage_met: boolean;
  is_causal_claim: false;
  calorie_hidden: boolean;
  suggested_action_kind: string | null;
};

export function validateCoachObservationOutput(raw: unknown): ValidatedCoachObservation {
  assertNoForbiddenModelKeys(raw);
  const obj = assertObject(raw, "coach_observation");
  rejectUnknownKeys(obj, COACH_OBSERVATION_KEYS, "coach_observation");
  if (obj.is_causal_claim === true) {
    throw new UntrustedInputError("coach_observation cannot set is_causal_claim");
  }
  const confidence = String(obj.confidence_class ?? "insufficient");
  if (!COACH_CONFIDENCE.has(confidence)) {
    throw new UntrustedInputError("coach_observation.confidence_class invalid");
  }
  const evidence =
    obj.evidence_class == null || obj.evidence_class === ""
      ? null
      : String(obj.evidence_class);
  if (evidence && !EVIDENCE.has(evidence)) {
    throw new UntrustedInputError("coach_observation.evidence_class invalid");
  }
  return {
    observation_id: sanitizeUntrustedText(obj.observation_id, 180),
    insight_type: sanitizeUntrustedText(obj.insight_type, 80),
    headline: sanitizeUntrustedText(obj.headline, 160),
    body: sanitizeUntrustedText(obj.body, 600),
    confidence_class: confidence as ValidatedCoachObservation["confidence_class"],
    evidence_class: evidence as ValidatedCoachObservation["evidence_class"],
    coverage_met: obj.coverage_met === true,
    is_causal_claim: false,
    calorie_hidden: obj.calorie_hidden === true,
    suggested_action_kind:
      obj.suggested_action_kind == null ? null : sanitizeUntrustedText(obj.suggested_action_kind, 80),
  };
}
