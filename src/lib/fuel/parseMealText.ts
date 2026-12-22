import { FOOD_CATALOG, matchFood, type CatalogFood } from "@/lib/fuel/foods";

/** "photo": AI estimate from a meal photo; shown as approximate and editable before saving. */
export type FoodCertainty = "catalog" | "unknown" | "ambiguous" | "corrected" | "photo";

export type ParsedFood = {
  name: string;
  /** Null means nutrition is unknown — never treat as a known 0. */
  calories: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  grams: number | null;
  matched: boolean;
  certainty: FoodCertainty;
  /** True when the row started as a photo estimate; survives kcal edits. */
  photoOrigin?: boolean;
  note: string | null;
  noteKey:
    | "fuel.catalogNote"
    | "fuel.scaledNote"
    | "fuel.ambiguousNote"
    | "fuel.unknownNote"
    | "fuel.correctedNote"
    | "fuel.knownZero"
    | null;
};

const SPLIT = /\s*(?:,|&|\+|\/|\by\b|\be\b|\band\b)\s*/i;
const GRAM_PORTION = /(\d+(?:[.,]\d+)?)\s*(g|gr|gramos?|grams?)\b/i;
const AMBIGUOUS_PORTION =
  /\b(some|a bit|poco|un poco|handful|puñado|bowl|plato|serving|porci[oó]n)\b/i;

/** Local stand-in for a later Edge parser. Unmatched words stay editable. */
export function parseMealText(raw: string): ParsedFood[] {
  const chunks = raw
    .split(SPLIT)
    .map((part) => part.trim())
    .filter(Boolean);
  if (chunks.length === 0) return [];
  return chunks.map(parseChunk);
}

export function foodFromCatalog(id: string, factor = 1): ParsedFood | null {
  const food = FOOD_CATALOG.find((item) => item.id === id);
  if (!food) return null;
  return scaleFood(food, factor);
}

export function scaleFood(food: CatalogFood, factor: number): ParsedFood {
  const scale = factor > 0 ? factor : 1;
  const calories = Math.round(food.kcal * scale);
  return {
    name: food.name,
    calories,
    protein_g: Math.round(food.protein * scale),
    carbs_g: Math.round(food.carbs * scale),
    fat_g: Math.round(food.fat * scale),
    grams: Math.round(food.grams * scale),
    matched: true,
    certainty: "catalog",
    note: null,
    noteKey: calories === 0 ? "fuel.knownZero" : "fuel.catalogNote",
  };
}

/** True when kcal is known (catalog estimate, known-zero, or a manual correction). */
export function foodReadyToSave(food: ParsedFood): boolean {
  if (food.calories == null || !Number.isFinite(food.calories) || food.calories < 0) {
    return false;
  }
  return food.certainty === "catalog" || food.certainty === "corrected" || food.certainty === "photo";
}

export function mealReadyToSave(foods: ParsedFood[]): boolean {
  return foods.length > 0 && foods.every(foodReadyToSave);
}

export function macrosKnown(food: ParsedFood): boolean {
  return food.protein_g != null && food.carbs_g != null && food.fat_g != null;
}

/**
 * Athlete-entered kcal. Empty/invalid leaves unknown foods unknown — never
 * coerce that to a displayed 0. Explicit 0 is a known zero after correction.
 */
export function applyCalorieCorrection(
  food: ParsedFood,
  calories: number | null,
): ParsedFood {
  if (calories == null || !Number.isFinite(calories) || calories < 0) {
    if (food.certainty === "catalog" || food.certainty === "photo") return food;
    return {
      ...food,
      calories: null,
      protein_g: null,
      carbs_g: null,
      fat_g: null,
      certainty: food.certainty === "ambiguous" ? "ambiguous" : "unknown",
      noteKey: food.certainty === "ambiguous" ? "fuel.ambiguousNote" : "fuel.unknownNote",
    };
  }
  const rounded = Math.round(calories);
  const photoOrigin = Boolean(food.photoOrigin) || food.certainty === "photo";
  if (food.certainty === "catalog" || food.certainty === "photo" || (food.matched && macrosKnown(food))) {
    return {
      ...food,
      calories: rounded,
      certainty: "corrected",
      photoOrigin,
      noteKey: "fuel.correctedNote",
    };
  }
  return {
    ...food,
    calories: rounded,
    protein_g: null,
    carbs_g: null,
    fat_g: null,
    certainty: "corrected",
    photoOrigin,
    noteKey: "fuel.correctedNote",
  };
}

export function formatFoodCalories(food: Pick<ParsedFood, "calories" | "certainty">): string {
  if (food.calories == null) return "";
  return `${food.calories}`;
}

function parseChunk(chunk: string): ParsedFood {
  const ambiguous = AMBIGUOUS_PORTION.test(chunk);
  const gramMatch = chunk.match(GRAM_PORTION);
  let qty = 1;
  let rest = chunk;

  if (gramMatch) {
    const grams = Number(gramMatch[1]!.replace(",", "."));
    rest = chunk.replace(GRAM_PORTION, "").trim();
    const food = matchFood(rest || chunk);
    if (!food || !Number.isFinite(grams) || grams <= 0) {
      return unknownFood(chunk);
    }
    const factor = grams / food.grams;
    const scaled = scaleFood(food, factor);
    return {
      ...scaled,
      name: `${Math.round(grams)} g ${food.name}`,
      certainty: "catalog",
      note: null,
      noteKey: scaled.calories === 0 ? "fuel.knownZero" : "fuel.scaledNote",
    };
  }

  const qtyMatch = chunk.match(/^(\d+(?:[.,]\d+)?)\s*(?:x|×)?\s*(.*)$/i);
  if (qtyMatch?.[2]?.trim()) {
    const parsed = Number(qtyMatch[1]!.replace(",", "."));
    if (Number.isFinite(parsed) && parsed > 0 && parsed <= 20) {
      qty = parsed;
      rest = qtyMatch[2].trim();
    }
  }

  const food = matchFood(rest);
  if (!food) {
    return unknownFood(chunk);
  }

  if (ambiguous) {
    return {
      ...unknownFood(chunk),
      name: food.name,
      certainty: "ambiguous",
      note: null,
      noteKey: "fuel.ambiguousNote",
    };
  }

  const scaled = scaleFood(food, qty);
  return {
    ...scaled,
    name: qty > 1 ? `${trimQty(qty)} × ${food.name}` : food.name,
    note: null,
    noteKey: scaled.noteKey,
  };
}

function unknownFood(chunk: string): ParsedFood {
  return {
    name: chunk,
    calories: null,
    protein_g: null,
    carbs_g: null,
    fat_g: null,
    grams: null,
    matched: false,
    certainty: "unknown",
    note: null,
    noteKey: "fuel.unknownNote",
  };
}

function trimQty(qty: number): string {
  return Number.isInteger(qty) ? `${qty}` : qty.toFixed(1);
}
