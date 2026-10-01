import { FOOD_CATALOG, matchFood, type CatalogFood } from "@/lib/fuel/foods";

export type ParsedFood = {
  name: string;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  grams: number | null;
  matched: boolean;
};

const SPLIT = /\s*(?:,|&|\+|\band\b)\s*/i;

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
  return {
    name: food.name,
    calories: Math.round(food.kcal * scale),
    protein_g: Math.round(food.protein * scale),
    carbs_g: Math.round(food.carbs * scale),
    fat_g: Math.round(food.fat * scale),
    grams: Math.round(food.grams * scale),
    matched: true,
  };
}

function parseChunk(chunk: string): ParsedFood {
  const qtyMatch = chunk.match(/^(\d+(?:\.\d+)?)\s*(?:x\s*)?(.*)$/i);
  let qty = 1;
  let rest = chunk;
  if (qtyMatch?.[2]?.trim()) {
    const parsed = Number(qtyMatch[1]);
    if (Number.isFinite(parsed) && parsed > 0 && parsed <= 20) {
      qty = parsed;
      rest = qtyMatch[2].trim();
    }
  }

  const food = matchFood(rest);
  if (!food) {
    return {
      name: chunk,
      calories: 0,
      protein_g: 0,
      carbs_g: 0,
      fat_g: 0,
      grams: null,
      matched: false,
    };
  }

  const scaled = scaleFood(food, qty);
  return {
    ...scaled,
    name: qty > 1 ? `${trimQty(qty)} × ${food.name}` : food.name,
  };
}

function trimQty(qty: number): string {
  return Number.isInteger(qty) ? `${qty}` : qty.toFixed(1);
}
