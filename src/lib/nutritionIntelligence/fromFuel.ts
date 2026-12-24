import { hasPhotoOriginTag, stripPhotoOrigin } from "@/lib/fuel/photoOrigin";
import type { NutritionLedgerEventV1 } from "@/lib/nutritionIntelligence/ledger";
import type { MealItemV1, MealSlotV1, N1SourceType } from "@/lib/nutritionIntelligence/types";
import { DEFAULT_NUTRITION_TIMEZONE } from "@/lib/nutritionIntelligence/versions";
import type { FuelEntry, FuelSource, FuelTarget } from "@/types/database";

function sourceTypeOf(source: FuelSource, name: string): N1SourceType {
  if (source === "photo" || hasPhotoOriginTag(name)) return "ai_photo";
  if (source === "template") return "zync_recipe";
  return "user_manual";
}

function macrosFromFuel(entry: FuelEntry): Pick<MealItemV1, "protein_g" | "carbs_g" | "fat_g"> {
  const unknownManual =
    entry.source === "manual" && entry.protein_g === 0 && entry.carbs_g === 0 && entry.fat_g === 0;
  if (unknownManual) return { protein_g: null, carbs_g: null, fat_g: null };
  return { protein_g: entry.protein_g, carbs_g: entry.carbs_g, fat_g: entry.fat_g };
}

function slotOf(slot: FuelEntry["slot"]): MealSlotV1 {
  return slot;
}

/**
 * Project existing Fuel rows into N1 ledger events so the dashboard can
 * answer today's questions without a production Nutrition migration.
 * Photo / tagged rows stay unconfirmed (E4). Manual kcal-only rows keep
 * macros as null rather than 0.
 */
export function n1EventsFromFuel(input: {
  userId: string;
  entries: readonly FuelEntry[];
  target?: FuelTarget | null;
  timezone?: string;
}): NutritionLedgerEventV1[] {
  const timezone = input.timezone ?? DEFAULT_NUTRITION_TIMEZONE;
  const events: NutritionLedgerEventV1[] = [];
  let seq = 1;
  const sorted = [...input.entries].sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return a.created_at.localeCompare(b.created_at);
  });

  if (input.target) {
    const firstDate = sorted[0]?.date ?? input.target.updated_at.slice(0, 10);
    events.push({
      event_id: `fuel-target:${input.userId}:${input.target.updated_at}`,
      user_id: input.userId,
      event_type: "macro_target_set",
      recorded_at: input.target.updated_at,
      seq: seq++,
      idempotency_key: `macro_target_set:fuel:${input.userId}:${input.target.updated_at}`,
      local_date: firstDate,
      timezone,
      payload: {
        calories: input.target.calories,
        protein_g: input.target.protein_g,
        carbs_g: input.target.carbs_g,
        fat_g: input.target.fat_g,
        target_source: "formula_v1",
        effective_local_date: firstDate,
      },
    });
  }

  for (const entry of sorted) {
    const sourceType = sourceTypeOf(entry.source, entry.name);
    const unconfirmed = sourceType === "ai_photo";
    const macros = macrosFromFuel(entry);
    const item: MealItemV1 = {
      item_id: entry.id,
      food_id: null,
      name: stripPhotoOrigin(entry.name),
      display_qty: entry.grams,
      display_unit: entry.grams != null ? "g" : null,
      grams: entry.grams,
      ml: null,
      preparation_method: "unknown",
      calories: entry.calories,
      protein_g: macros.protein_g,
      carbs_g: macros.carbs_g,
      fat_g: macros.fat_g,
      source_type: sourceType,
      composition_source: unconfirmed ? "ai_vision_estimate" : "user_manual",
      confirmation_state: unconfirmed ? "unconfirmed" : "user_confirmed",
      measurement_precision: unconfirmed ? "visual_estimate" : "unknown",
      item_completeness:
        macros.protein_g != null && macros.carbs_g != null && macros.fat_g != null
          ? "full_macros"
          : "calories_only_missing_macros",
      evidence_class: unconfirmed ? "E4_unconfirmed_estimate" : "E3_ai_confirmed",
    };
    events.push({
      event_id: `fuel-entry:${entry.id}`,
      user_id: input.userId,
      event_type: "meal_logged",
      recorded_at: entry.created_at,
      seq: seq++,
      idempotency_key: `meal_logged:fuel:${entry.id}`,
      local_date: entry.date,
      timezone,
      meal_id: entry.id,
      meal_revision: 1,
      payload: {
        meal_id: entry.id,
        local_date: entry.date,
        recorded_timezone: timezone,
        eaten_at: entry.created_at,
        slot: slotOf(entry.slot),
        items: [item],
        idempotency_key: `meal_logged:fuel:${entry.id}`,
      },
    });
  }
  return events;
}
