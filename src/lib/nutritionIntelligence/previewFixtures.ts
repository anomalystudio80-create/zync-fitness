import type { NutritionDashboardModel } from "@/lib/nutritionIntelligence/dashboard";
import { buildNutritionDashboard } from "@/lib/nutritionIntelligence/dashboard";
import type { NutritionLedgerEventV1 } from "@/lib/nutritionIntelligence/ledger";
import type { MealMemoryTemplateV1 } from "@/lib/nutritionIntelligence/mealMemory";
import type { GroundedScanResult } from "@/lib/nutritionIntelligence/scanner";
import { groundMealScan } from "@/lib/nutritionIntelligence/scanner";
import type { MealItemV1 } from "@/lib/nutritionIntelligence/types";

const USER = "preview-user";

function item(patch: Partial<MealItemV1> = {}): MealItemV1 {
  return {
    item_id: "i1",
    food_id: "usda:171077",
    name: "Pechuga a la plancha",
    display_qty: 150,
    display_unit: "g",
    grams: 150,
    ml: null,
    preparation_method: "grilled",
    calories: 248,
    protein_g: 46.5,
    carbs_g: 0,
    fat_g: 5.4,
    catalog_version: "latam-cat-1.0.0",
    source_type: "nutrition_db",
    composition_source: "usda_fdc_sr_legacy",
    confirmation_state: "user_confirmed",
    measurement_precision: "weighed_gram_ml",
    item_completeness: "full_macros",
    evidence_class: "E1_reference_weighed",
    ...patch,
  };
}

function mealEvent(opts: {
  mealId: string;
  date: string;
  seq: number;
  items: MealItemV1[];
  slot?: MealItemV1 extends never ? never : string;
}): NutritionLedgerEventV1 {
  return {
    event_id: `e-${opts.mealId}`,
    user_id: USER,
    event_type: "meal_logged",
    recorded_at: `${opts.date}T18:00:00.000Z`,
    seq: opts.seq,
    idempotency_key: `meal_logged:${opts.mealId}`,
    local_date: opts.date,
    timezone: "America/Bogota",
    meal_id: opts.mealId,
    meal_revision: 1,
    payload: {
      meal_id: opts.mealId,
      local_date: opts.date,
      recorded_timezone: "America/Bogota",
      eaten_at: `${opts.date}T18:00:00.000Z`,
      slot: opts.slot ?? "lunch",
      items: opts.items,
      idempotency_key: `meal_logged:${opts.mealId}`,
    },
  };
}

function targetEvent(date: string, seq: number): NutritionLedgerEventV1 {
  return {
    event_id: `t-${date}`,
    user_id: USER,
    event_type: "macro_target_set",
    recorded_at: `${date}T08:00:00.000Z`,
    seq,
    idempotency_key: `macro_target_set:${date}`,
    local_date: date,
    timezone: "America/Bogota",
    payload: {
      calories: 2500,
      protein_g: 160,
      carbs_g: 250,
      fat_g: 70,
      target_source: "formula_v1",
      effective_local_date: date,
    },
  };
}

function statusEvent(date: string, seq: number): NutritionLedgerEventV1 {
  return {
    event_id: `s-${date}`,
    user_id: USER,
    event_type: "day_status_marked",
    recorded_at: `${date}T23:00:00.000Z`,
    seq,
    idempotency_key: `day_status_marked:${date}`,
    local_date: date,
    payload: { status: "complete_confirmed", local_date: date },
  };
}

/** Sun 20 Dec 2026 – Sat 26 Dec 2026 week (Sun–Sat). */
export function previewCoveredEvents(): NutritionLedgerEventV1[] {
  const days = ["2026-12-20", "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26"];
  const events: NutritionLedgerEventV1[] = [targetEvent("2026-12-20", 1)];
  let seq = 2;
  for (const date of days) {
    events.push(
      mealEvent({
        mealId: `m-${date}`,
        date,
        seq: seq++,
        items: [item({ item_id: `i-${date}`, calories: 2300, protein_g: 150, carbs_g: 240, fat_g: 70 })],
      }),
      statusEvent(date, seq++),
    );
  }
  return events;
}

export function previewIncompleteEvents(): NutritionLedgerEventV1[] {
  return [
    targetEvent("2026-12-24", 1),
    mealEvent({
      mealId: "m-one",
      date: "2026-12-24",
      seq: 2,
      slot: "breakfast",
      items: [
        item({
          item_id: "arepa",
          food_id: "zync:arepa-maiz-blanco-asada",
          name: "Arepa",
          calories: 218,
          protein_g: 5.5,
          carbs_g: 44,
          fat_g: 2.2,
          confirmation_state: "user_confirmed",
          evidence_class: "E3_ai_confirmed",
        }),
        item({
          item_id: "mystery",
          food_id: null,
          name: "Sopa del día",
          calories: 0,
          protein_g: null,
          carbs_g: null,
          fat_g: null,
          confirmation_state: "unconfirmed",
          evidence_class: "E4_unconfirmed_estimate",
          item_completeness: "calories_only_missing_macros",
        }),
      ],
    }),
  ];
}

export function previewNormalDashboard(mode: "standard" | "macros_only" | "qualitative"): NutritionDashboardModel {
  return buildNutritionDashboard({
    userId: USER,
    events: previewCoveredEvents(),
    localDate: "2026-12-26",
    timezone: "America/Bogota",
    mode,
    objective: "Hypertrophy",
    muscle: { completed_workouts: 3, total_effective_sets: 42, high_volume: true, stalled_or_high_rir: false },
    asOf: "2026-12-26T23:30:00.000Z",
  });
}

export function previewIncompleteDashboard(): NutritionDashboardModel {
  return buildNutritionDashboard({
    userId: USER,
    events: previewIncompleteEvents(),
    localDate: "2026-12-24",
    timezone: "America/Bogota",
    mode: "standard",
    objective: "General Health",
    muscle: null,
    asOf: "2026-12-24T20:00:00.000Z",
  });
}

export function previewScannerResult(): GroundedScanResult {
  return groundMealScan({
    source: "ai_photo",
    scan_id: "preview-scan",
    scanner_model_version: "preview",
    scanner_prompt_version: "preview",
    region: null,
    ai_candidates: [
      { name: "torta", portion: "1 porción", grams: 80, calories: 300, confidence: "medium" },
      { name: "arepa", portion: "1 unidad", grams: 100, calories: 218, confidence: "high" },
      { name: "guascas misteriosas", portion: "1 taza", grams: null, calories: 80, confidence: "low" },
    ],
  });
}

export function previewMemories(): MealMemoryTemplateV1[] {
  return [
    {
      meal_memory_id: "mem-arepa",
      user_id: USER,
      title: "Arepa con huevo perico",
      default_slot: "breakfast",
      items: [
        item({ item_id: "m1", food_id: "zync:arepa-queso", name: "Arepa de queso", calories: 280 }),
        item({ item_id: "m2", food_id: "zync:huevo-perico", name: "Huevo perico", calories: 213 }),
      ],
      use_count: 4,
      last_used_at: "2026-12-23T12:00:00.000Z",
      archived_at: null,
    },
  ];
}
