import { lookupCatalog, type CatalogLookupResult } from "@/lib/nutritionIntelligence/catalog";
import { FOOD_CATALOG_SEED } from "@/lib/nutritionIntelligence/catalogSeed";
import { foldFoodText } from "@/lib/fuel/foods";

export type RegionCode = "CO" | "MX" | "AR" | "PE" | "VE" | "CL" | "EC" | "ES" | "LATAM";

export type VocabularySense = {
  term: string;
  senses: Array<{
    region_tags: string[];
    gloss_es: string;
    food_id: string;
    same_food_as?: string[];
  }>;
  requires_region: boolean;
};

/**
 * Regional vocabulary. Synonyms that name the SAME food (aguacate/palta)
 * resolve without clarification. Terms with different meanings (torta CO vs MX,
 * plátano CO plantain vs MX banana) require region or an explicit chip.
 */
export const REGIONAL_VOCABULARY: readonly VocabularySense[] = [
  {
    term: "torta",
    requires_region: true,
    senses: [
      { region_tags: ["CO"], gloss_es: "torta dulce / ponqué", food_id: "zync:torta-dulce-co" },
      { region_tags: ["MX"], gloss_es: "torta sándwich", food_id: "zync:torta-sandwich-mx" },
    ],
  },
  {
    term: "platano",
    requires_region: true,
    senses: [
      { region_tags: ["CO", "VE", "EC"], gloss_es: "plátano (plantain)", food_id: "usda:169130" },
      { region_tags: ["MX", "ES"], gloss_es: "plátano (banano)", food_id: "usda:173944" },
    ],
  },
  {
    term: "banano",
    requires_region: false,
    senses: [{ region_tags: ["CO", "LATAM"], gloss_es: "banano (sweet banana)", food_id: "usda:173944" }],
  },
  {
    term: "aguacate",
    requires_region: false,
    senses: [
      {
        region_tags: ["CO", "MX", "LATAM"],
        gloss_es: "aguacate",
        food_id: "usda:171705",
        same_food_as: ["palta"],
      },
    ],
  },
  {
    term: "palta",
    requires_region: false,
    senses: [
      {
        region_tags: ["AR", "CL", "PE"],
        gloss_es: "palta (aguacate)",
        food_id: "usda:171705",
        same_food_as: ["aguacate"],
      },
    ],
  },
  {
    term: "frijol",
    requires_region: false,
    senses: [
      {
        region_tags: ["CO", "MX", "LATAM"],
        gloss_es: "frijol / caraota / poroto",
        food_id: "usda:173735",
        same_food_as: ["caraota", "poroto"],
      },
    ],
  },
  {
    term: "caraota",
    requires_region: false,
    senses: [{ region_tags: ["VE"], gloss_es: "caraota (frijol negro)", food_id: "usda:173735", same_food_as: ["frijol"] }],
  },
  {
    term: "poroto",
    requires_region: false,
    senses: [{ region_tags: ["AR", "CL"], gloss_es: "poroto (frijol)", food_id: "usda:173735", same_food_as: ["frijol"] }],
  },
  {
    term: "yuca",
    requires_region: false,
    senses: [
      {
        region_tags: ["CO", "LATAM"],
        gloss_es: "yuca / mandioca",
        food_id: "usda:169129",
        same_food_as: ["mandioca"],
      },
    ],
  },
  {
    term: "mandioca",
    requires_region: false,
    senses: [{ region_tags: ["AR", "PY", "BR"], gloss_es: "mandioca (yuca)", food_id: "usda:169129", same_food_as: ["yuca"] }],
  },
  {
    term: "choclo",
    requires_region: false,
    senses: [
      {
        region_tags: ["CO", "PE", "AR"],
        gloss_es: "choclo (mazorca / elote)",
        food_id: "usda:169999",
        same_food_as: ["mazorca", "elote"],
      },
    ],
  },
  {
    term: "mazorca",
    requires_region: false,
    senses: [
      {
        region_tags: ["CO"],
        gloss_es: "mazorca (choclo / elote)",
        food_id: "usda:169999",
        same_food_as: ["choclo", "elote"],
      },
    ],
  },
  {
    term: "elote",
    requires_region: false,
    senses: [
      {
        region_tags: ["MX"],
        gloss_es: "elote (mazorca / choclo)",
        food_id: "usda:169999",
        same_food_as: ["choclo", "mazorca"],
      },
    ],
  },
];

export type DisambiguationResult =
  | { status: "resolved"; food_id: string; gloss_es: string; clarification_required: false }
  | {
      status: "needs_clarification";
      food_id: null;
      clarification_required: true;
      question_es: string;
      options: Array<{ food_id: string; gloss_es: string; region_tags: string[] }>;
    }
  | { status: "unresolved"; food_id: null; clarification_required: false };

export function resolveRegionalTerm(input: {
  term: string;
  region?: string | null;
}): DisambiguationResult {
  const folded = foldFoodText(input.term);
  const entry = REGIONAL_VOCABULARY.find((row) => foldFoodText(row.term) === folded);
  if (!entry) {
    const catalog: CatalogLookupResult = lookupCatalog({ query: input.term, region: input.region });
    if (catalog.status === "exact") {
      return {
        status: "resolved",
        food_id: catalog.hits[0].row.food_id,
        gloss_es: catalog.hits[0].row.canonical_name_es,
        clarification_required: false,
      };
    }
    if (catalog.status === "candidates") {
      return {
        status: "needs_clarification",
        food_id: null,
        clarification_required: true,
        question_es: `¿Cuál ${input.term} quieres registrar?`,
        options: catalog.hits.map((hit) => ({
          food_id: hit.row.food_id,
          gloss_es: hit.row.canonical_name_es,
          region_tags: hit.row.region_tags,
        })),
      };
    }
    return { status: "unresolved", food_id: null, clarification_required: false };
  }

  const region = input.region?.toUpperCase() ?? null;
  if (region) {
    const sense = entry.senses.find((s) => s.region_tags.map((t) => t.toUpperCase()).includes(region));
    if (sense) {
      return { status: "resolved", food_id: sense.food_id, gloss_es: sense.gloss_es, clarification_required: false };
    }
  }

  const uniqueIds = new Set(entry.senses.map((s) => s.food_id));
  if (!entry.requires_region && uniqueIds.size === 1) {
    const sense = entry.senses[0]!;
    return { status: "resolved", food_id: sense.food_id, gloss_es: sense.gloss_es, clarification_required: false };
  }

  return {
    status: "needs_clarification",
    food_id: null,
    clarification_required: true,
    question_es:
      entry.term === "torta"
        ? "¿Torta dulce (Colombia) o torta sándwich (México)?"
        : entry.term === "platano"
          ? "¿Plátano verde/maduro o banano?"
          : `¿Cuál sentido de «${entry.term}»?`,
    options: entry.senses.map((s) => ({
      food_id: s.food_id,
      gloss_es: s.gloss_es,
      region_tags: s.region_tags,
    })),
  };
}

export function catalogHasFood(foodId: string): boolean {
  return FOOD_CATALOG_SEED.some((row) => row.food_id === foodId);
}
