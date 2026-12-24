import { ignoreClientEvidenceClass } from "@/lib/nutritionIntelligence/evidence";
import { round1 } from "@/lib/nutritionIntelligence/math";
import { mealLoggedKey } from "@/lib/nutritionIntelligence/rpc";
import type { MealItemV1, MealSlotV1 } from "@/lib/nutritionIntelligence/types";

function newItemId(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") return globalThis.crypto.randomUUID();
  return `mm-${Math.random().toString(16).slice(2)}-${Date.now().toString(16)}`;
}

export const MEAL_MEMORY_SCALE_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5] as const;
export type MealMemoryScale = (typeof MEAL_MEMORY_SCALE_OPTIONS)[number];

export type MealMemoryTemplateV1 = {
  meal_memory_id: string;
  user_id: string;
  title: string;
  default_slot: MealSlotV1 | null;
  items: MealItemV1[];
  use_count: number;
  last_used_at: string | null;
  archived_at: string | null;
};

export type RepeatMealMemoryRequest = {
  meal_memory_id: string;
  meal_id: string;
  local_date: string;
  recorded_timezone: string;
  eaten_at: string | null;
  slot: MealSlotV1;
  scale: MealMemoryScale;
  omitted_item_ids?: string[];
  idempotency_key: string;
};

function scaleItem(item: MealItemV1, scale: number): MealItemV1 {
  const mul = (n: number | null): number | null => (n == null ? null : round1(n * scale));
  const next: MealItemV1 = {
    ...item,
    item_id: newItemId(),
    display_qty: item.display_qty == null ? null : round1(item.display_qty * scale),
    grams: mul(item.grams),
    ml: mul(item.ml),
    calories: round1(item.calories * scale),
    protein_g: mul(item.protein_g),
    carbs_g: mul(item.carbs_g),
    fat_g: mul(item.fat_g),
  };
  return ignoreClientEvidenceClass(next) as MealItemV1;
}

export function scaleMealMemoryItems(
  items: readonly MealItemV1[],
  scale: MealMemoryScale,
  omittedItemIds: readonly string[] = [],
): MealItemV1[] {
  const skip = new Set(omittedItemIds);
  return items.filter((item) => !skip.has(item.item_id)).map((item) => scaleItem(item, scale));
}

/**
 * Repeating a memory creates a brand-new meal_id. The template snapshot is
 * copied by value. Later edits to the template or to the new meal never
 * rewrite prior ledger rows.
 */
export function buildRepeatMealPayload(
  memory: MealMemoryTemplateV1,
  request: RepeatMealMemoryRequest,
): {
  meal_id: string;
  meal_memory_id: string;
  local_date: string;
  recorded_timezone: string;
  eaten_at: string | null;
  slot: MealSlotV1;
  items: MealItemV1[];
  idempotency_key: string;
} {
  if (memory.archived_at) {
    throw new Error("404 meal_memory_archived");
  }
  if (memory.user_id && request.meal_memory_id !== memory.meal_memory_id) {
    throw new Error("400 meal_memory_mismatch");
  }
  const items = scaleMealMemoryItems(memory.items, request.scale, request.omitted_item_ids ?? []);
  return {
    meal_id: request.meal_id,
    meal_memory_id: memory.meal_memory_id,
    local_date: request.local_date,
    recorded_timezone: request.recorded_timezone,
    eaten_at: request.eaten_at,
    slot: request.slot,
    items,
    idempotency_key: request.idempotency_key || mealLoggedKey(request.meal_id),
  };
}

/** Client copies provenance fields; the server re-derives evidence_class. */
export function inheritMemoryProvenance(item: MealItemV1): MealItemV1 {
  return ignoreClientEvidenceClass(item) as MealItemV1;
}

export function memoryStorageKey(userId: string): string {
  return `zync.nutrition.mealMemory.v1:${userId}`;
}
