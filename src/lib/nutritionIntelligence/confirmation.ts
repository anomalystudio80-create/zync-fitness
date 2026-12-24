import { catalogById } from "@/lib/nutritionIntelligence/catalog";
import { deriveEvidenceClass, ignoreClientEvidenceClass } from "@/lib/nutritionIntelligence/evidence";
import { assertCatalogIngestAllowed } from "@/lib/nutritionIntelligence/license";
import { pipelinePrecisionToMeal, type PipelinePrecision } from "@/lib/nutritionIntelligence/portions";
import type { GroundedItem } from "@/lib/nutritionIntelligence/scanner";
import type { MealEventPayloadV1, MealItemV1, MeasurementPrecision, N1SourceType } from "@/lib/nutritionIntelligence/types";
import { mealPayloadForRpc } from "@/lib/nutritionIntelligence/rpc";

export type ConfirmationDecision =
  | { action: "confirm" }
  | { action: "correct"; food_id: string; grams: number; precision: PipelinePrecision }
  | { action: "replace"; food_id: string; grams: number; precision: PipelinePrecision }
  | { action: "remove" };

/**
 * Maps scanner confirmation/correction into log_meal_event items.
 * User confirmation is not proof of measurement accuracy. AI items stay
 * E3/E4 unless the user replaces them with a catalog-backed weighed row,
 * in which case the SERVER still derives evidence_class (client cannot
 * self-promote).
 */
export function applyConfirmationDecisions(
  items: readonly GroundedItem[],
  decisions: ReadonlyMap<string, ConfirmationDecision>,
): MealItemV1[] {
  const out: MealItemV1[] = [];
  for (const item of items) {
    const decision = decisions.get(item.item_id) ?? { action: "confirm" };
    if (decision.action === "remove") continue;

    if (decision.action === "replace" || decision.action === "correct") {
      const row = catalogById(decision.food_id);
      if (!row) throw new Error("400 invalid_catalog_reference");
      assertCatalogIngestAllowed({
        food_id: row.food_id,
        license_tag: row.license_tag,
        composition_source: row.composition_source,
      });
      const scale = decision.grams / 100;
      const protein = row.protein_g_per_100g == null ? null : row.protein_g_per_100g * scale;
      const carbs = row.carbs_g_per_100g == null ? null : row.carbs_g_per_100g * scale;
      const fat = row.fat_g_per_100g == null ? null : row.fat_g_per_100g * scale;
      const claimed: N1SourceType = row.food_id.startsWith("zync:") ? "zync_recipe" : "nutrition_db";
      const precision: MeasurementPrecision = pipelinePrecisionToMeal(decision.precision);
      const derived = deriveEvidenceClass({
        claimed_source_type: claimed,
        confirmation_state: "user_corrected",
        measurement_precision: precision,
        food_id: row.food_id,
        catalog: {
          food_id: row.food_id,
          catalog_version: row.catalog_version,
          license_tag: row.license_tag,
          kcal_per_100g: row.kcal_per_100g,
          protein_g_per_100g: row.protein_g_per_100g,
          carbs_g_per_100g: row.carbs_g_per_100g,
          fat_g_per_100g: row.fat_g_per_100g,
        },
        catalog_version: row.catalog_version,
        calories: row.kcal_per_100g * scale,
        protein_g: protein,
        carbs_g: carbs,
        fat_g: fat,
        grams: decision.grams,
        scan_verified: false,
        barcode_resolved: false,
      });
      const corrected: MealItemV1 = {
          item_id: item.item_id,
          food_id: row.food_id,
          name: row.canonical_name_es,
          display_qty: decision.grams,
          display_unit: "g",
          grams: decision.grams,
          ml: null,
          preparation_method: row.preparation_method,
          calories: row.kcal_per_100g * scale,
          protein_g: protein,
          carbs_g: carbs,
          fat_g: fat,
          catalog_version: row.catalog_version,
          source_type: derived.effective_source_type,
          composition_source: row.composition_source,
          confirmation_state: "user_corrected",
          measurement_precision: precision,
          item_completeness: derived.item_completeness,
        };
      out.push(ignoreClientEvidenceClass(corrected) as MealItemV1);
      continue;
    }

    const derived = deriveEvidenceClass({
      claimed_source_type: item.source_type,
      confirmation_state: "user_confirmed",
      measurement_precision: pipelinePrecisionToMeal(item.precision),
      food_id: item.food_id,
      catalog: null,
      calories: item.calories,
      protein_g: item.protein_g,
      carbs_g: item.carbs_g,
      fat_g: item.fat_g,
      grams: item.grams,
      scan_verified: true,
      barcode_resolved: false,
    });
    const confirmed: MealItemV1 = {
        item_id: item.item_id,
        food_id: item.food_id,
        name: item.name,
        display_qty: item.grams,
        display_unit: item.grams != null ? "g" : null,
        grams: item.grams,
        ml: null,
        preparation_method: "unknown",
        calories: item.calories,
        protein_g: item.protein_g,
        carbs_g: item.carbs_g,
        fat_g: item.fat_g,
        catalog_version: item.food_id ? catalogById(item.food_id)?.catalog_version ?? null : null,
        source_type: derived.effective_source_type,
        composition_source: item.catalog_grounded ? catalogById(item.food_id ?? "")?.composition_source ?? "ai_vision_estimate" : "ai_vision_estimate",
        confirmation_state: "user_confirmed",
        measurement_precision: pipelinePrecisionToMeal(item.precision),
        item_completeness: derived.item_completeness,
      };
    out.push(ignoreClientEvidenceClass(confirmed) as MealItemV1);
  }
  return out;
}

export function payloadForLog(payload: MealEventPayloadV1): MealEventPayloadV1 {
  return mealPayloadForRpc(payload);
}
