import {
  CATALOG_KCAL_ABS_TOLERANCE,
  CATALOG_MACRO_REL_TOLERANCE,
} from "@/lib/nutritionIntelligence/versions";
import {
  AUTHORIZED_E1_LICENSES,
  type ConfirmationStateV1,
  type EvidenceClass,
  type ItemCompleteness,
  type LicenseTag,
  type MealItemV1,
  type MeasurementPrecision,
  type N1SourceType,
} from "@/lib/nutritionIntelligence/types";

export type CatalogMatch = {
  food_id: string;
  catalog_version: string;
  license_tag: LicenseTag;
  kcal_per_100g: number;
  protein_g_per_100g: number | null;
  carbs_g_per_100g: number | null;
  fat_g_per_100g: number | null;
};

export type DerivedItemProvenance = {
  effective_source_type: N1SourceType;
  evidence_class: EvidenceClass;
  item_completeness: ItemCompleteness;
};

export function itemCompleteness(item: Pick<MealItemV1, "protein_g" | "carbs_g" | "fat_g">): ItemCompleteness {
  return item.protein_g != null && item.carbs_g != null && item.fat_g != null
    ? "full_macros"
    : "calories_only_missing_macros";
}

export function atwaterHolds(calories: number, protein: number, carbs: number, fat: number): boolean {
  const expected = 4 * protein + 4 * carbs + 9 * fat;
  const bound = Math.max(50, 0.25 * calories);
  return Math.abs(calories - expected) <= bound;
}

export function catalogToleranceHolds(
  submitted: { calories: number; protein_g: number | null; carbs_g: number | null; fat_g: number | null; grams: number | null },
  catalog: CatalogMatch,
): boolean {
  if (submitted.grams == null || submitted.grams <= 0) return false;
  const scale = submitted.grams / 100;
  const kcal = catalog.kcal_per_100g * scale;
  const kcalOk =
    Math.abs(submitted.calories - kcal) <= Math.max(CATALOG_KCAL_ABS_TOLERANCE, CATALOG_MACRO_REL_TOLERANCE * kcal);
  if (!kcalOk) return false;
  const check = (got: number | null, per100: number | null): boolean => {
    if (got == null || per100 == null) return got == null && per100 == null;
    const expected = per100 * scale;
    return Math.abs(got - expected) <= Math.max(1, CATALOG_MACRO_REL_TOLERANCE * expected);
  };
  return (
    check(submitted.protein_g, catalog.protein_g_per_100g) &&
    check(submitted.carbs_g, catalog.carbs_g_per_100g) &&
    check(submitted.fat_g, catalog.fat_g_per_100g)
  );
}

function isAuthorizedLicense(tag: LicenseTag): boolean {
  return (AUTHORIZED_E1_LICENSES as readonly string[]).includes(tag);
}

/**
 * Server-side NDI-04b mapping. Client `evidence_class` is ignored.
 * `scanVerified` / `barcodeResolved` stand in for server-issued facts.
 */
export function deriveEvidenceClass(input: {
  claimed_source_type: N1SourceType;
  confirmation_state: ConfirmationStateV1;
  measurement_precision: MeasurementPrecision | "ai_visual_estimate";
  food_id: string | null;
  catalog: CatalogMatch | null;
  catalog_version?: string | null;
  calories: number;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  grams: number | null;
  scan_verified: boolean;
  barcode_resolved: boolean;
}): DerivedItemProvenance {
  const completeness = itemCompleteness(input);
  if (input.confirmation_state === "unconfirmed") {
    return {
      effective_source_type: input.claimed_source_type,
      evidence_class: "E4_unconfirmed_estimate",
      item_completeness: completeness,
    };
  }

  const confirmed =
    input.confirmation_state === "user_confirmed" || input.confirmation_state === "user_corrected";

  if (input.claimed_source_type === "ai_photo" || input.claimed_source_type === "ai_text") {
    if (!input.scan_verified) {
      throw new Error("400 invalid_scan_provenance");
    }
    return {
      effective_source_type: input.claimed_source_type,
      evidence_class: confirmed ? "E3_ai_confirmed" : "E4_unconfirmed_estimate",
      item_completeness: completeness,
    };
  }

  if (input.claimed_source_type === "barcode_verified" && !input.barcode_resolved) {
    return {
      effective_source_type: "user_manual",
      evidence_class: "E3_ai_confirmed",
      item_completeness: completeness,
    };
  }

  const foodId = input.food_id ?? "";
  const catalogBacked =
    input.catalog != null &&
    (foodId.startsWith("usda:") || foodId.startsWith("zync:") || foodId.startsWith("icbf:")) &&
    input.catalog.food_id === foodId &&
    input.catalog.catalog_version === (input.catalog_version ?? input.catalog.catalog_version) &&
    isAuthorizedLicense(input.catalog.license_tag);

  if (catalogBacked && input.catalog) {
    const macrosOk =
      completeness === "full_macros" &&
      input.protein_g != null &&
      input.carbs_g != null &&
      input.fat_g != null &&
      atwaterHolds(input.calories, input.protein_g, input.carbs_g, input.fat_g) &&
      catalogToleranceHolds(input, input.catalog);
    if (!macrosOk) {
      return {
        effective_source_type: "user_manual",
        evidence_class: "E3_ai_confirmed",
        item_completeness: completeness,
      };
    }
    const source: N1SourceType = foodId.startsWith("zync:") ? "zync_recipe" : "nutrition_db";
    if (input.measurement_precision === "weighed_gram_ml") {
      return { effective_source_type: source, evidence_class: "E1_reference_weighed", item_completeness: completeness };
    }
    if (input.measurement_precision === "household_unit") {
      return { effective_source_type: source, evidence_class: "E2_reference_household", item_completeness: completeness };
    }
    return {
      effective_source_type: source,
      evidence_class: "E3_ai_confirmed",
      item_completeness: completeness,
    };
  }

  const nonAiPrecision =
    input.measurement_precision === "weighed_gram_ml" || input.measurement_precision === "household_unit";

  if (input.claimed_source_type === "packaged_label_user") {
    return {
      effective_source_type: "packaged_label_user",
      evidence_class: completeness === "full_macros" && nonAiPrecision ? "E2_reference_household" : "E3_ai_confirmed",
      item_completeness: completeness,
    };
  }

  if (foodId.startsWith("custom:")) {
    return {
      effective_source_type: "user_manual",
      evidence_class: "E3_ai_confirmed",
      item_completeness: completeness,
    };
  }

  if (input.claimed_source_type === "legacy_unsourced_catalog") {
    return {
      effective_source_type: "legacy_unsourced_catalog",
      evidence_class: "E3_ai_confirmed",
      item_completeness: completeness,
    };
  }

  return {
    effective_source_type: "user_manual",
    evidence_class: "E3_ai_confirmed",
    item_completeness: completeness,
  };
}

/** Client-supplied evidence_class is never trusted. */
export function ignoreClientEvidenceClass<T extends { evidence_class?: unknown }>(item: T): Omit<T, "evidence_class"> {
  const { evidence_class: _ignored, ...rest } = item;
  return rest;
}
