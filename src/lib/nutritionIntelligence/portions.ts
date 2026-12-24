import type { FoodCatalogSeedRow, HouseholdUnitV1 } from "@/lib/nutritionIntelligence/catalogSeed";
import { foldFoodText } from "@/lib/fuel/foods";

export type PipelinePrecision = "weighed_gram_ml" | "household_unit" | "ai_visual_estimate" | "unknown";

export type PortionResolution =
  | {
      status: "resolved";
      grams: number | null;
      ml: number | null;
      precision: PipelinePrecision;
      unit: string;
      qty: number;
      needs_clarification: false;
    }
  | {
      status: "needs_clarification";
      grams: null;
      ml: null;
      precision: "unknown";
      unit: string;
      qty: number | null;
      needs_clarification: true;
      question_es: string;
    };

const UNIT_SYNONYMS: Record<string, string> = {
  g: "g",
  gr: "g",
  gramo: "g",
  gramos: "g",
  ml: "ml",
  mililitro: "ml",
  mililitros: "ml",
  taza: "taza",
  tazas: "taza",
  cucharada: "cucharada",
  cucharadas: "cucharada",
  cda: "cucharada",
  cucharadita: "cucharadita",
  cdita: "cucharadita",
  unidad: "unidad",
  unidades: "unidad",
  und: "unidad",
  tajada: "tajada",
  tajadas: "tajada",
  porcion: "porción",
  porción: "porción",
  rebanada: "rebanada",
  pocillo: "pocillo",
  vaso: "vaso",
  plato: "plato",
  oz: "oz",
  onza: "oz",
  onzas: "oz",
};

const OZ_GRAMS = 28.3495;
const AMBIGUOUS_SIZE = new Set(["grande", "chico", "chica", "enorme", "pequeño", "pequeno", "mediano"]);
const AMBIGUOUS_VESSEL = new Set(["plato", "plato hondo", "plato pando", "un plato"]);

function normalizeUnit(raw: string): string {
  const folded = foldFoodText(raw);
  return UNIT_SYNONYMS[folded] ?? folded;
}

function findHousehold(row: FoodCatalogSeedRow, unit: string, sizeHint: string | null): HouseholdUnitV1 | null {
  const unitFold = foldFoodText(unit);
  const matches = row.household_units.filter((hu) => foldFoodText(hu.unit) === unitFold);
  if (matches.length === 0) return null;
  if (sizeHint) {
    const sized = matches.find((hu) => foldFoodText(hu.label_es).includes(foldFoodText(sizeHint)));
    if (sized) return sized;
  }
  if (matches.length === 1) return matches[0] ?? null;
  const unlabeled = matches.find((hu) => !/pequeñ|median|grand/.test(foldFoodText(hu.label_es)));
  return unlabeled ?? matches[0] ?? null;
}

export function parsePortionPhrase(phrase: string): {
  qty: number | null;
  unit: string;
  sizeHint: string | null;
  raw: string;
} {
  const raw = phrase.trim();
  const folded = foldFoodText(raw);
  const sizeHit = [...AMBIGUOUS_SIZE].find((s) => folded.includes(s)) ?? null;
  const qtyMatch = folded.match(/(\d+(?:[.,]\d+)?)/);
  const qty = qtyMatch ? Number(qtyMatch[1]!.replace(",", ".")) : folded.startsWith("un ") || folded.startsWith("una ") ? 1 : null;
  const unitMatch = folded.match(
    /\b(g|gr|gramos?|ml|tazas?|cucharadas?|cucharaditas?|cda|cdita|unidades?|und|tajadas?|porci[oó]n|rebanadas?|pocillo|vaso|plato|oz|onzas?)\b/,
  );
  const unit = unitMatch ? normalizeUnit(unitMatch[1]!) : "unknown";
  return { qty, unit, sizeHint: sizeHit, raw };
}

/**
 * Deterministic household → gram/ml conversion. Never assumes 1 ml = 1 g
 * without an explicit food mapping (NAT-10). Ambiguous vessels/sizes
 * return clarification instead of guessing.
 */
export function resolvePortion(input: {
  phrase?: string | null;
  qty?: number | null;
  unit?: string | null;
  grams?: number | null;
  ml?: number | null;
  row?: FoodCatalogSeedRow | null;
  origin: "weighed" | "household" | "ai_visual";
}): PortionResolution {
  if (input.grams != null && Number.isFinite(input.grams) && input.grams > 0) {
    return {
      status: "resolved",
      grams: input.grams,
      ml: input.ml ?? null,
      precision: input.origin === "ai_visual" ? "ai_visual_estimate" : "weighed_gram_ml",
      unit: "g",
      qty: input.grams,
      needs_clarification: false,
    };
  }
  if (input.ml != null && Number.isFinite(input.ml) && input.ml > 0 && input.row) {
    const liquid = input.row.household_units.find((hu) => hu.ml != null && hu.grams != null);
    if (liquid && liquid.ml && liquid.grams) {
      const grams = (input.ml / liquid.ml) * liquid.grams;
      return {
        status: "resolved",
        grams,
        ml: input.ml,
        precision: input.origin === "ai_visual" ? "ai_visual_estimate" : "weighed_gram_ml",
        unit: "ml",
        qty: input.ml,
        needs_clarification: false,
      };
    }
    return {
      status: "needs_clarification",
      grams: null,
      ml: null,
      precision: "unknown",
      unit: "ml",
      qty: input.ml,
      needs_clarification: true,
      question_es: "No hay densidad para convertir ml a gramos de este alimento. ¿Puedes pesar en gramos?",
    };
  }

  const parsed = input.phrase ? parsePortionPhrase(input.phrase) : { qty: input.qty ?? null, unit: normalizeUnit(input.unit ?? "unknown"), sizeHint: null, raw: "" };
  const unit = parsed.unit;
  const qty = parsed.qty ?? input.qty ?? 1;
  const sizeHint = parsed.sizeHint;

  if (unit === "g") {
    return {
      status: "resolved",
      grams: qty,
      ml: null,
      precision: "weighed_gram_ml",
      unit: "g",
      qty,
      needs_clarification: false,
    };
  }
  if (unit === "oz") {
    return {
      status: "resolved",
      grams: qty * OZ_GRAMS,
      ml: null,
      precision: "weighed_gram_ml",
      unit: "oz",
      qty,
      needs_clarification: false,
    };
  }

  const vesselAmbiguous = AMBIGUOUS_VESSEL.has(foldFoodText(parsed.raw)) || unit === "plato";
  const sizeAmbiguous = sizeHint != null && (unit === "unidad" || unit === "unknown" || unit === "arepa");
  const mappedUnitForHint = unit === "unknown" ? "unidad" : unit;
  const sizedMatch =
    sizeHint && input.row
      ? input.row.household_units.find(
          (hu) =>
            foldFoodText(hu.unit) === foldFoodText(mappedUnitForHint) &&
            foldFoodText(hu.label_es).includes(foldFoodText(sizeHint)),
        )
      : null;
  if (vesselAmbiguous || (sizeAmbiguous && !sizedMatch)) {
    return {
      status: "needs_clarification",
      grams: null,
      ml: null,
      precision: "unknown",
      unit,
      qty,
      needs_clarification: true,
      question_es: vesselAmbiguous
        ? "¿De qué tamaño es el plato y qué alimento contiene? Si puedes, entra gramos."
        : `¿La porción es pequeña, mediana o grande, o tienes el peso en gramos?`,
    };
  }

  if (!input.row) {
    return {
      status: "needs_clarification",
      grams: null,
      ml: null,
      precision: "unknown",
      unit,
      qty,
      needs_clarification: true,
      question_es: "No pude convertir esa porción. ¿Cuántos gramos eran?",
    };
  }

  const mappedUnit = unit === "unknown" ? "unidad" : unit;
  const hu = findHousehold(input.row, mappedUnit, sizeHint) ?? findHousehold(input.row, "unidad", sizeHint);
  if (!hu || hu.grams == null) {
    return {
      status: "needs_clarification",
      grams: null,
      ml: null,
      precision: "unknown",
      unit,
      qty,
      needs_clarification: true,
      question_es: `No hay equivalencia en gramos para «${unit}» de ${input.row.canonical_name_es}.`,
    };
  }

  return {
    status: "resolved",
    grams: qty * hu.grams,
    ml: hu.ml == null ? null : qty * hu.ml,
    precision: input.origin === "ai_visual" ? "ai_visual_estimate" : "household_unit",
    unit: hu.unit,
    qty,
    needs_clarification: false,
  };
}

export function pipelinePrecisionToMeal(precision: PipelinePrecision): "weighed_gram_ml" | "household_unit" | "visual_estimate" | "unknown" {
  if (precision === "ai_visual_estimate") return "visual_estimate";
  return precision;
}
