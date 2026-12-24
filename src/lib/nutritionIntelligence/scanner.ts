import { catalogById, lookupCatalog, scaleCatalogNutrients } from "@/lib/nutritionIntelligence/catalog";
import type { FoodCatalogSeedRow } from "@/lib/nutritionIntelligence/catalogSeed";
import { deriveEvidenceClass, ignoreClientEvidenceClass } from "@/lib/nutritionIntelligence/evidence";
import { round1 } from "@/lib/nutritionIntelligence/math";
import {
  pipelinePrecisionToMeal,
  resolvePortion,
  type PipelinePrecision,
} from "@/lib/nutritionIntelligence/portions";
import { assertNoPhotoBytesInLedger } from "@/lib/nutritionIntelligence/privacy";
import type { EvidenceClass, MealItemV1, ScanProvenanceV1 } from "@/lib/nutritionIntelligence/types";
import {
  SCANNER_MAX_ITEMS,
  SCANNER_MAX_NAME,
  SCANNER_MAX_PORTION,
  SCANNER_MAX_RAW,
  UntrustedInputError,
  assertFiniteNonNegative,
  assertObject,
  assertUntrustedPayload,
  sanitizeUntrustedText,
} from "@/lib/nutritionIntelligence/untrusted";
import { resolveRegionalTerm } from "@/lib/nutritionIntelligence/vocabulary";

export type AiCandidate = {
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

export type GroundedItem = {
  item_id: string;
  food_id: string | null;
  name: string;
  grams: number | null;
  calories: number;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  precision: PipelinePrecision;
  evidence_class: EvidenceClass;
  confirmation_state: "unconfirmed" | "user_confirmed" | "user_corrected";
  source_type: "ai_photo" | "ai_text" | "nutrition_db" | "zync_recipe";
  catalog_grounded: boolean;
  unresolved: boolean;
  needs_clarification: boolean;
  clarification_question: string | null;
  /** AI-supplied totals are never used as recorded totals. */
  ai_claimed_calories: number | null;
};

export type GroundedScanResult = {
  needs_clarification: boolean;
  clarification_questions: string[];
  items: GroundedItem[];
  totals: {
    calories: number | null;
    protein_g: number | null;
    carbs_g: number | null;
    fat_g: number | null;
    complete: boolean;
  };
  scan_provenance: ScanProvenanceV1;
};

function sanitizeCandidate(raw: unknown, index: number): AiCandidate {
  const obj = assertObject(raw, `candidate[${index}]`);
  const name = sanitizeUntrustedText(obj.name, SCANNER_MAX_NAME);
  if (!name) throw new UntrustedInputError(`candidate[${index}].name is empty`);
  const portion = sanitizeUntrustedText(obj.portion ?? "", SCANNER_MAX_PORTION);
  const confidence = obj.confidence === "high" || obj.confidence === "medium" || obj.confidence === "low" ? obj.confidence : "low";
  return {
    raw_index: index,
    name,
    portion,
    grams: assertFiniteNonNegative(obj.grams, `candidate[${index}].grams`),
    calories: assertFiniteNonNegative(obj.calories, `candidate[${index}].calories`),
    protein_g: assertFiniteNonNegative(obj.protein_g, `candidate[${index}].protein_g`),
    carbs_g: assertFiniteNonNegative(obj.carbs_g, `candidate[${index}].carbs_g`),
    fat_g: assertFiniteNonNegative(obj.fat_g, `candidate[${index}].fat_g`),
    confidence,
  };
}

function groundOne(candidate: AiCandidate, region: string | null | undefined, source: "ai_photo" | "ai_text"): GroundedItem {
  const vocab = resolveRegionalTerm({ term: candidate.name, region });
  let row: FoodCatalogSeedRow | null = null;
  let question: string | null = null;
  let unresolved = false;
  let needsClarification = false;

  if (vocab.status === "needs_clarification") {
    needsClarification = true;
    question = vocab.question_es;
  } else if (vocab.status === "resolved") {
    row = catalogById(vocab.food_id);
  } else {
    const lookup = lookupCatalog({ query: candidate.name, region });
    if (lookup.status === "exact") {
      row = lookup.hits[0].row;
    } else if (lookup.status === "candidates") {
      needsClarification = true;
      question = `¿Cuál ${candidate.name} quieres registrar? ${lookup.hits.map((h) => h.row.canonical_name_es).join(" / ")}`;
    } else {
      unresolved = true;
      needsClarification = true;
      question = `No encontré «${candidate.name}» en el catálogo. ¿Puedes elegir un alimento o entrar macros?`;
    }
  }

  const portion = resolvePortion({
    phrase: candidate.portion,
    grams: candidate.grams,
    row,
    origin: candidate.grams != null ? "ai_visual" : "ai_visual",
  });
  if (portion.status === "needs_clarification") {
    needsClarification = true;
    question = question ?? portion.question_es;
  }

  const grams = portion.status === "resolved" ? portion.grams : candidate.grams;
  let calories = 0;
  let protein_g: number | null = null;
  let carbs_g: number | null = null;
  let fat_g: number | null = null;
  let catalogGrounded = false;

  if (row && grams != null && grams > 0) {
    const scaled = scaleCatalogNutrients(row, grams);
    calories = scaled.calories;
    protein_g = scaled.protein_g;
    carbs_g = scaled.carbs_g;
    fat_g = scaled.fat_g;
    catalogGrounded = true;
  } else if (unresolved) {
    calories = 0;
    protein_g = null;
    carbs_g = null;
    fat_g = null;
  }

  const precision: PipelinePrecision = portion.status === "resolved" ? portion.precision : "unknown";
  const derived = deriveEvidenceClass({
    claimed_source_type: source,
    confirmation_state: "unconfirmed",
    measurement_precision: pipelinePrecisionToMeal(precision),
    food_id: row?.food_id ?? null,
    catalog: row
      ? {
          food_id: row.food_id,
          catalog_version: row.catalog_version,
          license_tag: row.license_tag,
          kcal_per_100g: row.kcal_per_100g,
          protein_g_per_100g: row.protein_g_per_100g,
          carbs_g_per_100g: row.carbs_g_per_100g,
          fat_g_per_100g: row.fat_g_per_100g,
        }
      : null,
    catalog_version: row?.catalog_version ?? null,
    calories,
    protein_g,
    carbs_g,
    fat_g,
    grams,
    scan_verified: true,
    barcode_resolved: false,
  });

  return {
    item_id: `scan-${candidate.raw_index}`,
    food_id: row?.food_id ?? null,
    name: row?.canonical_name_es ?? candidate.name,
    grams,
    calories,
    protein_g,
    carbs_g,
    fat_g,
    precision,
    evidence_class: derived.evidence_class,
    confirmation_state: "unconfirmed",
    source_type: source,
    catalog_grounded: catalogGrounded,
    unresolved: unresolved || (!catalogGrounded && needsClarification),
    needs_clarification: needsClarification,
    clarification_question: question,
    ai_claimed_calories: candidate.calories,
  };
}

function sumKnown(items: GroundedItem[], key: "calories" | "protein_g" | "carbs_g" | "fat_g"): number | null {
  if (key === "calories") {
    if (items.some((i) => i.needs_clarification && i.unresolved)) return null;
    return round1(items.reduce((s, i) => s + i.calories, 0));
  }
  if (items.some((i) => i[key] == null)) return null;
  return round1(items.reduce((s, i) => s + (i[key] ?? 0), 0));
}

/**
 * AI identifies candidates; deterministic code calculates totals from eligible
 * catalog inputs. Client evidence_class is ignored. Unconfirmed AI stays E4.
 */
export function groundMealScan(input: {
  source: "ai_photo" | "ai_text";
  scan_id: string;
  scanner_model_version: string;
  scanner_prompt_version: string;
  region?: string | null;
  raw_text?: string | null;
  image_labels?: string[] | null;
  ai_candidates: unknown;
  image_metadata?: unknown;
}): GroundedScanResult {
  assertNoPhotoBytesInLedger(input);
  if (input.raw_text) sanitizeUntrustedText(input.raw_text, 2000);
  if (input.image_labels) {
    for (const label of input.image_labels) sanitizeUntrustedText(label, SCANNER_MAX_NAME);
  }
  if (input.image_metadata != null) {
    const rawMeta = JSON.stringify(input.image_metadata);
    if (rawMeta.length > 2000) {
      throw new UntrustedInputError("image_metadata exceeds 2000 characters");
    }
    assertUntrustedPayload(input.image_metadata, "image_metadata");
  }
  assertUntrustedPayload(input.ai_candidates, "ai_candidates");

  if (!Array.isArray(input.ai_candidates)) {
    throw new UntrustedInputError("ai_candidates must be an array");
  }
  if (input.ai_candidates.length > SCANNER_MAX_ITEMS) {
    throw new UntrustedInputError(`ai_candidates exceeds ${SCANNER_MAX_ITEMS}`);
  }

  const candidates = input.ai_candidates.slice(0, SCANNER_MAX_ITEMS).map(sanitizeCandidate);
  const items = candidates.map((c) => groundOne(c, input.region, input.source));
  const questions = items
    .filter((i) => i.needs_clarification && i.clarification_question)
    .map((i) => i.clarification_question!);
  const calories = sumKnown(items, "calories");
  const protein_g = sumKnown(items, "protein_g");
  const carbs_g = sumKnown(items, "carbs_g");
  const fat_g = sumKnown(items, "fat_g");

  const raw_input: ScanProvenanceV1["raw_input"] = candidates.slice(0, SCANNER_MAX_RAW).map((c) => ({
    raw_index: c.raw_index,
    name: c.name,
    portion: c.portion,
    grams: c.grams,
    calories: c.calories ?? 0,
    protein_g: c.protein_g,
    carbs_g: c.carbs_g,
    fat_g: c.fat_g,
    confidence: c.confidence,
  }));

  return {
    needs_clarification: questions.length > 0,
    clarification_questions: questions,
    items,
    totals: {
      calories,
      protein_g,
      carbs_g,
      fat_g,
      complete: calories != null && protein_g != null && carbs_g != null && fat_g != null,
    },
    scan_provenance: {
      scan_id: input.scan_id,
      scanner_model_version: input.scanner_model_version,
      scanner_prompt_version: input.scanner_prompt_version,
      raw_input,
      item_user_actions: [],
    },
  };
}

export function confirmGroundedItems(
  items: readonly GroundedItem[],
  confirmation: "user_confirmed" | "user_corrected",
): GroundedItem[] {
  return items.map((item) => {
    const derived = deriveEvidenceClass({
      claimed_source_type: item.source_type === "nutrition_db" || item.source_type === "zync_recipe" ? item.source_type : item.source_type,
      confirmation_state: confirmation,
      measurement_precision: pipelinePrecisionToMeal(item.precision),
      food_id: item.food_id,
      catalog:
        item.catalog_grounded && item.food_id
          ? (() => {
              const row = catalogById(item.food_id);
              return row
                ? {
                    food_id: row.food_id,
                    catalog_version: row.catalog_version,
                    license_tag: row.license_tag,
                    kcal_per_100g: row.kcal_per_100g,
                    protein_g_per_100g: row.protein_g_per_100g,
                    carbs_g_per_100g: row.carbs_g_per_100g,
                    fat_g_per_100g: row.fat_g_per_100g,
                  }
                : null;
            })()
          : null,
      catalog_version: item.food_id ? catalogById(item.food_id)?.catalog_version ?? null : null,
      calories: item.calories,
      protein_g: item.protein_g,
      carbs_g: item.carbs_g,
      fat_g: item.fat_g,
      grams: item.grams,
      scan_verified: true,
      barcode_resolved: false,
    });
    return {
      ...item,
      confirmation_state: confirmation,
      evidence_class: derived.evidence_class,
    };
  });
}

export function groundedToMealItems(items: readonly GroundedItem[]): MealItemV1[] {
  return items.map((item) => {
    const row = item.food_id ? catalogById(item.food_id) : null;
    const meal: MealItemV1 = {
      item_id: item.item_id,
      food_id: item.food_id,
      name: item.name,
      display_qty: item.grams,
      display_unit: item.grams != null ? "g" : null,
      grams: item.grams,
      ml: null,
      preparation_method: row?.preparation_method ?? "unknown",
      calories: item.calories,
      protein_g: item.protein_g,
      carbs_g: item.carbs_g,
      fat_g: item.fat_g,
      catalog_version: row?.catalog_version ?? null,
      source_type: item.source_type === "nutrition_db" || item.source_type === "zync_recipe" ? item.source_type : item.source_type,
      composition_source: row?.composition_source ?? "ai_vision_estimate",
      confirmation_state: item.confirmation_state,
      measurement_precision: pipelinePrecisionToMeal(item.precision),
      item_completeness:
        item.protein_g != null && item.carbs_g != null && item.fat_g != null
          ? "full_macros"
          : "calories_only_missing_macros",
      evidence_class: item.evidence_class,
    };
    return ignoreClientEvidenceClass(meal) as MealItemV1;
  });
}
