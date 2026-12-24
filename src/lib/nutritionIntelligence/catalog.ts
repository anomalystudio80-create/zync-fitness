import { FOOD_CATALOG_SEED, type FoodCatalogSeedRow } from "@/lib/nutritionIntelligence/catalogSeed";
import { compactProvenance, looksLikeIcbf } from "@/lib/nutritionIntelligence/license";
import { round1 } from "@/lib/nutritionIntelligence/math";
import { foldFoodText } from "@/lib/fuel/foods";
import { NUTRITION_CATALOG_VERSION } from "@/lib/nutritionIntelligence/versions";

export type CatalogLookupHit = {
  row: FoodCatalogSeedRow;
  match_kind: "food_id" | "canonical" | "alias";
  matched_term: string;
};

export type CatalogLookupResult =
  | { status: "exact"; hits: [CatalogLookupHit] }
  | { status: "candidates"; hits: CatalogLookupHit[]; reason: "ambiguous_term" | "region_required" }
  | { status: "unresolved"; hits: []; reason: "no_match" | "icbf_blocked" | "material_substitution_blocked" };

export function catalogById(foodId: string, catalog = FOOD_CATALOG_SEED): FoodCatalogSeedRow | null {
  return catalog.find((row) => row.food_id === foodId) ?? null;
}

export function scaleCatalogNutrients(
  row: FoodCatalogSeedRow,
  grams: number,
): { calories: number; protein_g: number | null; carbs_g: number | null; fat_g: number | null } {
  const scale = grams / 100;
  const scaleMaybe = (value: number | null): number | null => (value == null ? null : round1(value * scale));
  return {
    calories: round1(row.kcal_per_100g * scale),
    protein_g: scaleMaybe(row.protein_g_per_100g),
    carbs_g: scaleMaybe(row.carbs_g_per_100g),
    fat_g: scaleMaybe(row.fat_g_per_100g),
  };
}

function rowMatchesTerm(row: FoodCatalogSeedRow, folded: string): CatalogLookupHit | null {
  if (foldFoodText(row.food_id) === folded) {
    return { row, match_kind: "food_id", matched_term: row.food_id };
  }
  if (foldFoodText(row.canonical_name_es) === folded || foldFoodText(row.canonical_name_en) === folded) {
    return { row, match_kind: "canonical", matched_term: row.canonical_name_es };
  }
  const alias = row.aliases_es.find((name) => foldFoodText(name) === folded);
  if (alias) return { row, match_kind: "alias", matched_term: alias };
  return null;
}

function uniqueFoodIds(hits: CatalogLookupHit[]): CatalogLookupHit[] {
  const seen = new Set<string>();
  const out: CatalogLookupHit[] = [];
  for (const hit of hits) {
    if (seen.has(hit.row.food_id)) continue;
    seen.add(hit.row.food_id);
    out.push(hit);
  }
  return out;
}

/**
 * Never silently substitutes a materially different food. Ambiguous regional
 * terms return candidates + region_required. Unknown terms stay unresolved.
 */
export function lookupCatalog(input: {
  query: string;
  region?: string | null;
  catalog?: readonly FoodCatalogSeedRow[];
}): CatalogLookupResult {
  const catalog = input.catalog ?? FOOD_CATALOG_SEED;
  const folded = foldFoodText(input.query);
  if (!folded) return { status: "unresolved", hits: [], reason: "no_match" };
  const compactQuery = compactProvenance(input.query);
  if (folded.startsWith("icbf:") || folded.includes("icbf") || compactQuery.includes("icbf") || compactQuery.includes("tcac")) {
    return { status: "unresolved", hits: [], reason: "icbf_blocked" };
  }

  const hits = uniqueFoodIds(
    catalog.flatMap((row) => {
      if (looksLikeIcbf({
        food_id: row.food_id,
        license_tag: row.license_tag,
        composition_source: row.composition_source,
        source_id: row.source_id,
        source_version: row.source_version,
        source_ref_code: row.source_ref_code,
      })) {
        return [];
      }
      const hit = rowMatchesTerm(row, folded);
      return hit ? [hit] : [];
    }),
  );

  if (hits.length === 0) {
    const partial = uniqueFoodIds(
      catalog.flatMap((row) => {
        const names = [row.canonical_name_es, row.canonical_name_en, ...row.aliases_es];
        const matched = names.find((name) => {
          const f = foldFoodText(name);
          return f === folded || (folded.length >= 4 && (f.includes(folded) || folded.includes(f)));
        });
        return matched ? [{ row, match_kind: "alias" as const, matched_term: matched }] : [];
      }),
    );
    if (partial.length === 0) return { status: "unresolved", hits: [], reason: "no_match" };
    if (partial.length > 1) {
      const distinct = new Set(partial.map((h) => h.row.food_id));
      if (distinct.size > 1) {
        return { status: "candidates", hits: partial, reason: "ambiguous_term" };
      }
    }
    if (partial.length === 1 && partial[0]) return { status: "exact", hits: [partial[0]] };
    return { status: "candidates", hits: partial, reason: "ambiguous_term" };
  }

  if (hits.length === 1 && hits[0]) {
    const only = hits[0];
    if (only.row.disambiguation_required && !input.region) {
      const others = catalog.filter(
        (row) =>
          row.food_id !== only.row.food_id &&
          row.disambiguation_required &&
          row.aliases_es.some((alias) => foldFoodText(alias) === folded),
      );
      if (others.length > 0) {
        return {
          status: "candidates",
          hits: [only, ...others.map((row) => ({ row, match_kind: "alias" as const, matched_term: input.query }))],
          reason: "region_required",
        };
      }
    }
    return { status: "exact", hits: [only] };
  }

  const region = input.region?.toUpperCase() ?? null;
  if (region) {
    const regional = hits.filter((hit) => hit.row.region_tags.map((t) => t.toUpperCase()).includes(region));
    if (regional.length === 1 && regional[0]) return { status: "exact", hits: [regional[0]] };
    if (regional.length > 1) return { status: "candidates", hits: regional, reason: "ambiguous_term" };
  }

  const needsRegion = hits.some((hit) => hit.row.disambiguation_required) || hits.length > 1;
  return {
    status: "candidates",
    hits,
    reason: needsRegion ? "region_required" : "ambiguous_term",
  };
}

export function assertSameFood(expectedId: string, resolvedId: string | null): void {
  if (resolvedId != null && resolvedId !== expectedId) {
    throw new Error(`400 material_substitution_blocked: ${expectedId} != ${resolvedId}`);
  }
}

export function catalogVersion(): string {
  return NUTRITION_CATALOG_VERSION;
}
