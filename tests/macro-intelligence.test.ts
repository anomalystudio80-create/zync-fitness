import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

import { addDays } from "../src/lib/calendar.ts";
import {
  adaptiveTdee,
  adherenceScore7d,
  kcalWeightedDayTrust,
  appendEvent,
  buildMacroIntelligence,
  combinedCoachInsight,
  DEFAULT_TIMEZONE,
  describeRejectedItem,
  emptyLedger,
  eventsFromFuel,
  formatCombinedIntelligence,
  formatMacroIntelligence,
  intelligenceFromFuelLogs,
  mifflinBmr,
  isVerifiedItem,
  latestTarget,
  liveMeals,
  liveWeighIns,
  MAX_WEEKLY_KCAL_STEP,
  mealCorrectedEvent,
  mealLoggedEvent,
  mealVoidedEvent,
  macroTargetSetEvent,
  MIN_CONFIRMED_LOG_DAYS,
  MIN_WEIGH_INS,
  nextSeq,
  NUTRITION_RULE_SET_VERSION,
  orderedEvents,
  PROTEIN_FLOOR_G_PER_KG,
  PROTEIN_FLOOR_GENERAL_G_PER_KG,
  proteinFloorPerKg,
  calorieFloorKcal,
  MIN_DAILY_KCAL,
  weeklyStepCap,
  rolling7d,
  snapshotJson,
  weekBounds,
  weeklyAverage,
  weighInLoggedEvent,
} from "../src/lib/macroIntelligence/index.ts";
import type {
  LedgerEvent,
  MealItem,
  MealLoggedEvent,
} from "../src/lib/macroIntelligence/types.ts";
import {
  buildMuscleIntelligence,
  CLASSIFICATION_VERSION,
  RULE_SET_VERSION,
  setLoggedEvent,
  workoutCompletedEvent,
} from "../src/lib/muscleIntelligence/index.ts";
import type { FuelEntry, FuelSource } from "../src/types/database.ts";

const root = path.resolve(import.meta.dirname, "..");
const USER = "user-ni";
const TZ = DEFAULT_TIMEZONE;
const NOW = new Date("2026-12-16T18:00:00.000Z"); // Wed 13:00 America/Bogota
const ON = "2026-12-16";

function stamp(localDate: string, seq: number): string {
  return `${localDate}T15:00:00.${String(seq).padStart(3, "0")}Z`;
}

function item(input: {
  name: string;
  calories: number;
  protein_g?: number;
  carbs_g?: number;
  fat_g?: number;
  grams?: number | null;
  source_type?: MealItem["source_type"];
  confirmation_state?: MealItem["confirmation_state"];
}): MealItem {
  return {
    name: input.name,
    calories: input.calories,
    protein_g: input.protein_g ?? 0,
    carbs_g: input.carbs_g ?? 0,
    fat_g: input.fat_g ?? 0,
    grams: input.grams ?? 100,
    source_type: input.source_type ?? "nutrition_db",
    confirmation_state: input.confirmation_state ?? "user_confirmed",
  };
}

function meal(input: {
  id: string;
  date: string;
  seq: number;
  items: MealItem[];
  source?: MealLoggedEvent["source"];
  raw?: string;
}): MealLoggedEvent {
  return mealLoggedEvent({
    event_id: input.id,
    user_id: USER,
    recorded_at: stamp(input.date, input.seq),
    seq: input.seq,
    idempotency_key: `meal_logged:${input.id}`,
    local_date: input.date,
    timezone: TZ,
    source: input.source ?? "player_confirmed",
    payload: {
      meal_id: input.id,
      slot: "lunch",
      raw_input: input.raw ?? input.items.map((row) => row.name).join(", "),
      portion: { grams: input.items[0]?.grams ?? null, confirmed: true },
      items: input.items,
      nutrition_rule_set_version: NUTRITION_RULE_SET_VERSION,
    },
  });
}

function weighIn(date: string, seq: number, kg: number): LedgerEvent {
  return weighInLoggedEvent({
    event_id: `bw-${date}`,
    user_id: USER,
    recorded_at: stamp(date, seq),
    seq,
    idempotency_key: `weigh_in_logged:${date}`,
    local_date: date,
    timezone: TZ,
    source: "player_confirmed",
    payload: {
      weight_kg: kg,
      nutrition_rule_set_version: NUTRITION_RULE_SET_VERSION,
    },
  });
}

function target(
  date: string,
  seq: number,
  calories: number,
  protein = 160,
): LedgerEvent {
  return macroTargetSetEvent({
    event_id: `tgt-${date}-${seq}`,
    user_id: USER,
    recorded_at: stamp(date, seq),
    seq,
    idempotency_key: `macro_target_set:${date}:${seq}`,
    local_date: date,
    timezone: TZ,
    source: "player_confirmed",
    payload: {
      calories,
      protein_g: protein,
      carbs_g: 250,
      fat_g: 70,
      effective_local_date: date,
      nutrition_rule_set_version: NUTRITION_RULE_SET_VERSION,
    },
  });
}

function confirmedDay(date: string, seq: number, kcal = 2500, protein = 160): LedgerEvent {
  return meal({
    id: `day-${date}`,
    date,
    seq,
    items: [item({ name: "Bowl", calories: kcal, protein_g: protein, carbs_g: 250, fat_g: 70 })],
  });
}

function slopeWeighIns(startKg: number, endKg: number): Array<[string, number]> {
  const skip = new Set([1, 5, 9, 13]);
  return Array.from({ length: 14 }, (_, idx) => 13 - idx)
    .filter((i) => !skip.has(i))
    .map((i) => {
      const t = (13 - i) / 13;
      const kg = Math.round((startKg + (endKg - startKg) * t) * 100) / 100;
      return [addDays(ON, -i), kg] as [string, number];
    });
}

function windowEvents(input: {
  kcal?: number;
  days?: number;
  weighIns?: Array<[string, number]>;
  targetKcal?: number;
  targetProtein?: number;
  photoDays?: string[];
}): LedgerEvent[] {
  const days = input.days ?? 14;
  const events: LedgerEvent[] = [];
  let seq = 1;
  events.push(target(addDays(ON, -(days - 1)), seq, input.targetKcal ?? 2500, input.targetProtein ?? 160));
  seq += 1;
  for (let i = days - 1; i >= 0; i -= 1) {
    const date = addDays(ON, -i);
    if (input.photoDays?.includes(date)) {
      events.push(
        meal({
          id: `photo-${date}`,
          date,
          seq,
          source: "ai",
          items: [
            item({
              name: "Foto",
              calories: 900,
              source_type: "ai_estimate",
              confirmation_state: "unconfirmed",
            }),
          ],
        }),
      );
      seq += 1;
      continue;
    }
    events.push(
      confirmedDay(date, seq, input.kcal ?? 2500, input.targetProtein ?? 160),
    );
    seq += 1;
  }
  const skip = new Set([1, 5, 9, 13]);
  const weigh = input.weighIns ?? Array.from({ length: 14 }, (_, idx) => {
    const i = 13 - idx;
    return i;
  })
    .filter((i) => !skip.has(i))
    .map((i) => {
      const kg = Math.round((80.4 - (13 - i) * (1 / 13)) * 100) / 100;
      return [addDays(ON, -i), kg] as [string, number];
    });
  for (const [date, kg] of weigh) {
    events.push(weighIn(date, seq, kg));
    seq += 1;
  }
  return events;
}

test("ledger is append-only, ordered by (recorded_at, seq), and idempotent", () => {
  let ledger = emptyLedger();
  const first = meal({
    id: "e1",
    date: "2026-12-14",
    seq: 2,
    items: [item({ name: "Arroz", calories: 200 })],
  });
  const second = meal({
    id: "e2",
    date: "2026-12-14",
    seq: 1,
    items: [item({ name: "Pollo", calories: 250 })],
  });
  ledger = appendEvent(ledger, first).ledger;
  ledger = appendEvent(ledger, second).ledger;
  const retry = appendEvent(ledger, { ...first, seq: 99, event_id: "other" });
  assert.equal(retry.kind, "duplicate");
  assert.equal(retry.event.event_id, "e1");
  assert.equal(retry.event.seq, 2);
  assert.equal(ledger.events.length, 2);
  assert.deepEqual(
    orderedEvents(ledger.events).map((event) => event.event_id),
    ["e2", "e1"],
  );
  assert.equal(nextSeq(ledger.events), 3);
});

test("meal_corrected is a full items[] snapshot (RF-1) and as-of folding ignores later events", () => {
  const logged = meal({
    id: "m1",
    date: ON,
    seq: 1,
    items: [
      item({ name: "Arroz", calories: 200, protein_g: 4 }),
      item({ name: "Pollo", calories: 300, protein_g: 40 }),
    ],
  });
  const correction = mealCorrectedEvent({
    event_id: "c1",
    user_id: USER,
    recorded_at: stamp(ON, 2),
    seq: 2,
    idempotency_key: "meal_corrected:m1",
    local_date: ON,
    timezone: TZ,
    source: "player_confirmed",
    payload: {
      meal_id: "m1",
      items: [
        item({ name: "Arroz", calories: 180, protein_g: 4 }),
        item({ name: "Aguacate", calories: 100, protein_g: 1, fat_g: 9 }),
      ],
      portion: { grams: 280, confirmed: true },
      reason: "porción real",
      nutrition_rule_set_version: NUTRITION_RULE_SET_VERSION,
    },
  });
  const events: LedgerEvent[] = [logged, correction];
  const before = liveMeals(events, stamp(ON, 1));
  assert.deepEqual(
    before[0]?.items.map((row) => row.name),
    ["Arroz", "Pollo"],
  );
  assert.equal(
    before[0]?.items.reduce((sum, row) => sum + row.calories, 0),
    500,
  );
  const after = liveMeals(events, stamp(ON, 2));
  assert.deepEqual(
    after[0]?.items.map((row) => row.name),
    ["Arroz", "Aguacate"],
  );
  assert.equal(
    after[0]?.items.reduce((sum, row) => sum + row.calories, 0),
    280,
  );
  assert.equal(after[0]?.items.some((row) => row.name === "Pollo"), false);
  const snapBefore = buildMacroIntelligence({
    events,
    now: new Date(stamp(ON, 1)),
  });
  const snapAfter = buildMacroIntelligence({
    events,
    now: new Date(stamp(ON, 2)),
  });
  assert.equal(snapBefore.today.verified.calories, 500);
  assert.equal(snapAfter.today.verified.calories, 280);
});

test("meal_voided is a soft void — the logged event stays, verified totals drop", () => {
  const keep = meal({
    id: "keep",
    date: ON,
    seq: 1,
    items: [item({ name: "Yogur", calories: 150 })],
  });
  const gone = meal({
    id: "gone",
    date: ON,
    seq: 2,
    items: [item({ name: "Doble", calories: 400 })],
  });
  const events: LedgerEvent[] = [
    keep,
    gone,
    mealVoidedEvent({
      event_id: "void-gone",
      user_id: USER,
      recorded_at: stamp(ON, 3),
      seq: 3,
      idempotency_key: "meal_voided:gone",
      local_date: ON,
      timezone: TZ,
      source: "player_confirmed",
      payload: { meal_id: "gone", reason: "toqué dos veces" },
    }),
  ];
  const live = liveMeals(events);
  assert.equal(live.length, 2);
  assert.equal(live.find((row) => row.meal_id === "gone")?.voided, true);
  assert.equal(
    events.some((event) => event.event_type === "meal_logged" && event.event_id === "gone"),
    true,
  );
  const snap = buildMacroIntelligence({ events, now: NOW });
  assert.equal(snap.today.verified.calories, 150);
  assert.equal(JSON.stringify(events).includes("DELETE"), false);
});

test("source_type + confirmation_state: unconfirmed AI estimates are excluded from verified totals", () => {
  const events: LedgerEvent[] = [
    meal({
      id: "db",
      date: ON,
      seq: 1,
      items: [item({ name: "Pechuga", calories: 400, protein_g: 40, source_type: "nutrition_db" })],
    }),
    meal({
      id: "ai",
      date: ON,
      seq: 2,
      source: "ai",
      items: [
        item({
          name: "Foto de almuerzo",
          calories: 900,
          protein_g: 20,
          source_type: "ai_estimate",
          confirmation_state: "unconfirmed",
        }),
      ],
    }),
    meal({
      id: "barcode",
      date: ON,
      seq: 3,
      items: [
        item({
          name: "Yogur griego",
          calories: 120,
          protein_g: 12,
          source_type: "barcode_verified",
        }),
      ],
    }),
  ];
  const snap = buildMacroIntelligence({ events, now: NOW });
  assert.equal(snap.today.verified.calories, 520);
  assert.equal(snap.today.flagged.calories, 900);
  assert.equal(snap.today.unconfirmed_item_count, 1);
  assert.equal(snap.flagged_meals[0]?.meal_id, "ai");
  const flagged = liveMeals(events).find((row) => row.meal_id === "ai")!.items[0]!;
  assert.equal(isVerifiedItem(flagged), false);
  assert.equal(describeRejectedItem(flagged), "unconfirmed_ai_estimate");
});

test("Sunday–Saturday weeks and 7-day rolling averages are computed on read, never stored", () => {
  assert.deepEqual(weekBounds("2026-12-16"), { from: "2026-12-13", to: "2026-12-19" });
  assert.deepEqual(weekBounds("2026-12-13"), { from: "2026-12-13", to: "2026-12-19" });
  assert.deepEqual(weekBounds("2026-12-19"), { from: "2026-12-13", to: "2026-12-19" });
  assert.deepEqual(weekBounds("2026-12-20"), { from: "2026-12-20", to: "2026-12-26" });

  const events: LedgerEvent[] = [
    meal({ id: "prev-fri", date: "2026-12-11", seq: 1, items: [item({ name: "A", calories: 700 })] }),
    meal({ id: "sun", date: "2026-12-13", seq: 2, items: [item({ name: "B", calories: 1000 })] }),
    meal({ id: "wed", date: ON, seq: 3, items: [item({ name: "C", calories: 1000 })] }),
  ];
  assert.equal(JSON.stringify(events).includes("week_bucket"), false);
  const week = weeklyAverage(events, ON, NOW);
  assert.equal(week.from, "2026-12-13");
  assert.equal(week.to, "2026-12-19");
  assert.equal(week.days, 7);
  assert.equal(week.confirmed_days, 2);
  assert.equal(week.average_verified.calories, Math.round((2000 / 7) * 10) / 10);
  const roll = rolling7d(events, ON, NOW);
  assert.equal(roll.from, "2026-12-10");
  assert.equal(roll.to, ON);
  assert.equal(roll.confirmed_days, 3);
  assert.equal(roll.average_verified.calories, Math.round((2700 / 7) * 10) / 10);
});

test("adaptive TDEE uses 14-day trend, completeness gate, bounded step, and protein floor", () => {
  const complete = windowEvents({ kcal: 2500, targetKcal: 2500, targetProtein: 80 });
  const fatLoss = adaptiveTdee({
    events: complete,
    onDate: ON,
    asOf: NOW,
    objective: "Fat Loss",
  });
  assert.equal(fatLoss.adjustment_blocked_reason, null);
  assert.ok(fatLoss.estimated_tdee_kcal != null);
  assert.ok(fatLoss.weekly_weight_slope_kg != null && fatLoss.weekly_weight_slope_kg < 0);
  assert.equal(fatLoss.energy_balance, "deficit");
  assert.ok(Math.abs(fatLoss.recommended_delta_kcal) <= MAX_WEEKLY_KCAL_STEP);
  assert.equal(fatLoss.explain.nutrition_rule_set_version, NUTRITION_RULE_SET_VERSION);
  assert.equal(fatLoss.explain.source_window.days, 14);
  assert.match(fatLoss.explain.trigger_metric, /weight_slope_kg_per_week:/);
  assert.match(fatLoss.explain.rationale_code, /N-TDEE-01|N-HOLD-01|N-PROT-01/);

  const hold = adaptiveTdee({
    events: windowEvents({
      kcal: 2500,
      targetKcal: 2500,
      targetProtein: 160,
      weighIns: slopeWeighIns(80, 80),
    }),
    onDate: ON,
    asOf: NOW,
    objective: "General Health",
  });
  assert.equal(hold.recommended_delta_kcal, 0);
  assert.equal(hold.explain.rationale_code, "N-HOLD-01");

  const floor = adaptiveTdee({
    events: windowEvents({ kcal: 2500, targetKcal: 2500, targetProtein: 80 }),
    onDate: ON,
    asOf: NOW,
    objective: "General Health",
  });
  const latestKg = liveWeighIns(complete, addDays(ON, -13), ON, NOW).at(-1)!.weight_kg;
  const floorG = Math.round(latestKg * proteinFloorPerKg("General Health"));
  assert.ok(floor.recommended_target != null);
  assert.ok(floor.recommended_target.protein_g >= floorG);
  assert.equal(floor.protein_floor_applied, true);
  assert.equal(floor.protein_floor_g, floorG);

  const fewWeigh = adaptiveTdee({
    events: windowEvents({
      weighIns: [
        [ON, 80],
        [addDays(ON, -1), 80.1],
      ],
    }),
    onDate: ON,
    asOf: NOW,
  });
  assert.equal(fewWeigh.adjustment_blocked_reason, "insufficient_weigh_ins");
  assert.equal(fewWeigh.explain.rationale_code, "N-BLOCK-WEIGH");
  assert.equal(fewWeigh.recommended_delta_kcal, 0);

  const shortSpan = adaptiveTdee({
    events: windowEvents({
      weighIns: [
        [addDays(ON, -3), 80],
        [addDays(ON, -2), 79.9],
        [addDays(ON, -1), 79.8],
        [ON, 79.7],
      ],
    }),
    onDate: ON,
    asOf: NOW,
  });
  assert.equal(shortSpan.adjustment_blocked_reason, "insufficient_weigh_ins");

  const missingLogs = adaptiveTdee({
    events: windowEvents({ days: 2 }),
    onDate: ON,
    asOf: NOW,
  });
  assert.equal(missingLogs.adjustment_blocked_reason, "insufficient_logged_days");
  assert.ok((missingLogs.explain.source_window.to === ON));

  const photoDays = Array.from({ length: 14 }, (_, i) => addDays(ON, -i));
  const onlyAi = windowEvents({ photoDays });
  const unconfirmed = adaptiveTdee({ events: onlyAi, onDate: ON, asOf: NOW });
  assert.equal(unconfirmed.adjustment_blocked_reason, "insufficient_confirmed_intake");
  assert.equal(unconfirmed.explain.rationale_code, "N-BLOCK-CONFIRM");
});

test("bounded weekly kcal step never swings more than MAX_WEEKLY_KCAL_STEP", () => {
  const events = windowEvents({
    kcal: 3500,
    targetKcal: 3500,
    targetProtein: 180,
    weighIns: slopeWeighIns(79, 81),
  });
  const adj = adaptiveTdee({
    events,
    onDate: ON,
    asOf: NOW,
    objective: "Fat Loss",
  });
  assert.equal(adj.adjustment_blocked_reason, null);
  assert.equal(adj.recommended_delta_kcal, -weeklyStepCap(3500));
  assert.equal(adj.recommended_delta_kcal, -150);
  assert.ok(Math.abs(adj.recommended_delta_kcal) <= MAX_WEEKLY_KCAL_STEP);
  assert.equal(MIN_WEIGH_INS, 10);
  assert.equal(MAX_WEEKLY_KCAL_STEP, 150);
  assert.equal(PROTEIN_FLOOR_G_PER_KG, 1.8);
  assert.equal(PROTEIN_FLOOR_GENERAL_G_PER_KG, 1.6);
  assert.equal(MIN_DAILY_KCAL, 1400);
  assert.ok(calorieFloorKcal({ age: 30, height_cm: 180, biological_sex: "male" }, 80) >= 1400);

  const small = windowEvents({
    kcal: 2000,
    targetKcal: 2000,
    targetProtein: 160,
    weighIns: slopeWeighIns(81, 79),
  });
  const hypertrophy = adaptiveTdee({
    events: small,
    onDate: ON,
    asOf: NOW,
    objective: "Hypertrophy",
  });
  assert.equal(hypertrophy.recommended_delta_kcal, weeklyStepCap(2000));
  assert.equal(hypertrophy.recommended_delta_kcal, 100);
});

test("trust-weighted adherence is §3.5.2 partial credit over logged days", () => {
  const day = {
    local_date: ON,
    verified: { calories: 2500, protein_g: 160, carbs_g: 250, fat_g: 70 },
    flagged: { calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0 },
    logged_meal_count: 1,
    confirmed_item_count: 1,
    unconfirmed_item_count: 0,
    has_confirmed_intake: true,
    day_trust: 1,
  };
  const target = { calories: 2500, protein_g: 160, carbs_g: 250, fat_g: 70 };
  assert.equal(adherenceScore7d([day], target), 1);
  // 90% protein threshold is full credit; 50% miss from that floor is 0 protein.
  assert.equal(
    adherenceScore7d([{ ...day, verified: { ...day.verified, protein_g: 144 } }], target),
    1,
  );
  assert.equal(
    adherenceScore7d([{ ...day, verified: { ...day.verified, protein_g: 72 } }], target),
    0.4,
  );
  // |2000-2500|/2500 = 0.2 → calorie partial 0.6; protein full → 0.84.
  assert.equal(
    adherenceScore7d([{ ...day, verified: { ...day.verified, calories: 2000 } }], target),
    0.6 * 1 + 0.4 * 0.6,
  );

  const unlogged = {
    ...day,
    verified: { calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0 },
    logged_meal_count: 0,
    confirmed_item_count: 0,
    has_confirmed_intake: false,
    day_trust: 0,
  };
  assert.equal(adherenceScore7d([day, unlogged, unlogged, unlogged], target), 1);

  const mixed = {
    ...day,
    verified: { calories: 800, protein_g: 160, carbs_g: 80, fat_g: 20 },
    flagged: { calories: 200, protein_g: 0, carbs_g: 0, fat_g: 0 },
    confirmed_item_count: 1,
    unconfirmed_item_count: 1,
    day_trust: 0.5,
  };
  assert.equal(kcalWeightedDayTrust(mixed), 0.8);
  const kcalMiss = Math.abs(800 - 2500) / 2500;
  const mixedScore = 0.6 * 1 + 0.4 * Math.max(0, 1 - kcalMiss / 0.5);
  const weighted =
    (1 * 1 + 0.8 * mixedScore) / (1 + 0.8);
  assert.equal(adherenceScore7d([day, mixed], target), weighted);
  assert.notEqual(adherenceScore7d([day, mixed], target), (1 + mixedScore) / 2);
});

test("adaptive TDEE uses profile BMR for the calorie floor", () => {
  const profile = { age: 30, height_cm: 180, biological_sex: "male" as const };
  const bmr = mifflinBmr(profile, 80)!;
  const floor = Math.max(1400, Math.round(bmr * 1.1));
  const events = windowEvents({
    kcal: 1500,
    targetKcal: 1500,
    targetProtein: 80,
    weighIns: slopeWeighIns(80, 80),
  });
  const adj = adaptiveTdee({
    events,
    onDate: ON,
    asOf: NOW,
    objective: "General Health",
    profile,
  });
  assert.equal(adj.adjustment_blocked_reason, null);
  assert.ok(adj.recommended_target != null);
  assert.ok(adj.recommended_target.calories >= floor);
  assert.equal(calorieFloorKcal(profile, 80), floor);
  assert.ok(floor > 1400);
});

test("macro_target_set is versioned by effective local_date; latest as-of wins", () => {
  const events: LedgerEvent[] = [
    target("2026-12-01", 1, 2200, 140),
    target("2026-12-10", 2, 2600, 160),
  ];
  assert.equal(latestTarget(events, "2026-12-09")?.calories, 2200);
  assert.equal(latestTarget(events, "2026-12-10")?.calories, 2600);
  assert.equal(latestTarget(events, ON)?.calories, 2600);
  assert.equal(latestTarget(events, "2026-12-09", stamp("2026-12-01", 1))?.calories, 2200);
});

test("same events + same as of + same ruleset → byte-identical snapshot JSON", () => {
  const events = windowEvents({ kcal: 2500 });
  const a = snapshotJson(buildMacroIntelligence({ events, now: NOW, objective: "Hypertrophy" }));
  const b = snapshotJson(buildMacroIntelligence({ events, now: NOW, objective: "Hypertrophy" }));
  assert.equal(a, b);
  assert.match(a, /nutrition-rules-1\.0\.0/);
});

test("eventsFromFuel maps photo rows to unconfirmed ai_estimate and never invents weigh-ins", () => {
  const entries: FuelEntry[] = [
    fuelRow("text-1", "2026-12-16", "text", 400),
    fuelRow("photo-1", "2026-12-16", "photo", 900),
  ];
  const events = eventsFromFuel(entries, null, { userId: USER, timezone: TZ, asOf: NOW });
  assert.equal(events.some((event) => event.event_type === "weigh_in_logged"), false);
  const snap = intelligenceFromFuelLogs({
    userId: USER,
    entries,
    now: NOW,
    timezone: TZ,
  });
  assert.equal(snap.today.verified.calories, 400);
  assert.equal(snap.today.flagged.calories, 900);
  assert.equal(snap.weigh_ins.length, 0);
  assert.equal(snap.ruleset_version, NUTRITION_RULE_SET_VERSION);
});

test("Muscle and Macro ledgers stay decoupled; combined Coach context is read-only", () => {
  const macroEvents = windowEvents({ kcal: 2000, targetKcal: 2000, targetProtein: 160 });
  const macro = buildMacroIntelligence({
    events: macroEvents,
    now: NOW,
    objective: "Fat Loss",
  });
  assert.equal(macro.tdee.energy_balance, "deficit");
  assert.equal(macro.coach_rules.may_write_nutrition_ledger, false);
  assert.equal(macro.coach_rules.numbers_source, "engine_only");

  const muscleEvents = [
    ...stallSets("w-old", "2026-12-09", 1),
    ...stallSets("w-new", ON, 10),
  ];
  const muscle = buildMuscleIntelligence({
    events: muscleEvents,
    now: NOW,
    experience: "intermediate",
  });
  const insight = combinedCoachInsight(muscle, macro);
  assert.equal(insight.kind, "hold_volume");
  assert.equal(insight.caloric_deficit, true);
  assert.equal(insight.stalled_or_rising_rir, true);
  assert.match(insight.summary_es ?? "", /déficit|mantener el volumen|no subir/i);
  assert.ok(insight.rule_ids.includes("N-X-HOLD-01"));

  const block = formatCombinedIntelligence(muscle, macro);
  assert.match(block, /must not write the completion ledger/i);
  assert.match(block, /must not write the nutrition ledger/i);
  assert.match(block, /holding volume/i);
  assert.match(formatMacroIntelligence(macro), /must not write the nutrition ledger/i);
  assert.match(formatMacroIntelligence(macro), /nutrition-rules-1\.0\.0/);
  assert.match(formatMacroIntelligence(null), /Do not invent calories/);

  const types = readFileSync(path.join(root, "src/services/ai/types.ts"), "utf8");
  const context = readFileSync(path.join(root, "src/services/ai/context.ts"), "utf8");
  const prompt = readFileSync(path.join(root, "src/services/ai/prompt.ts"), "utf8");
  const chat = readFileSync(path.join(root, "src/hooks/useCheckInChat.ts"), "utf8");
  const edge = readFileSync(path.join(root, "supabase/functions/trainer/index.ts"), "utf8");
  assert.match(types, /macro_intelligence\?: MacroIntelligenceSnapshot/);
  assert.match(context, /macroIntelligence \? \{ macro_intelligence: macroIntelligence \}/);
  assert.match(prompt, /formatMacroIntelligence\(context\.macro_intelligence\)/);
  assert.match(prompt, /formatCombinedIntelligence\(context\.muscle_intelligence, context\.macro_intelligence\)/);
  assert.match(prompt, /Never write the nutrition ledger/);
  assert.match(chat, /intelligenceFromFuelLogs/);
  assert.match(chat, /height_cm: profile.height_cm/);
  assert.match(chat, /weight_kg: profile.weight_kg/);
  assert.match(chat, /fetchFuelEntriesInRange/);
  assert.match(edge, /Never write the nutrition ledger/);
  assert.match(edge, /formatMacroIntelligence\(context\.macro_intelligence\)/);
  assert.match(edge, /formatCombinedIntelligence\(context\.muscle_intelligence, context\.macro_intelligence\)/);

  const muscleMod = readFileSync(path.join(root, "src/lib/muscleIntelligence/ledger.ts"), "utf8");
  const macroMod = readFileSync(path.join(root, "src/lib/macroIntelligence/ledger.ts"), "utf8");
  assert.doesNotMatch(muscleMod, /nutrition_ledger_events/);
  assert.doesNotMatch(macroMod, /muscle_intelligence_events/);
});

test("recommendations require confirmation and user-facing copy is LatAm Spanish", () => {
  const snap = buildMacroIntelligence({
    events: windowEvents({ kcal: 1800, targetKcal: 3000 }),
    now: NOW,
    objective: "Fat Loss",
  });
  assert.ok(snap.recommendations.length > 0);
  for (const rec of snap.recommendations) {
    assert.equal(rec.requires_confirmation, true);
    assert.equal(rec.state, "presented");
    assert.match(rec.summary_es, /[áéíóúñ¿]|sugiero|kcal|proteína|objetivo|confirmar/i);
  }
});

test("ledger migration is local-only, append-only, and server-write", () => {
  const sql = readFileSync(
    path.join(root, "supabase/migrations/20261220002000_macro_intelligence_ledger.sql"),
    "utf8",
  );
  assert.match(sql, /NOT APPLIED LIVE/);
  assert.match(sql, /nutrition_ledger_events/);
  assert.match(sql, /bodyweight_logs/);
  assert.match(sql, /unique \(user_id, idempotency_key\)/);
  assert.match(sql, /unique \(user_id, recorded_at, seq\)/);
  assert.match(sql, /meal_voided/);
  assert.match(sql, /meal_corrected/);
  assert.match(sql, /macro_target_set/);
  assert.match(sql, /weigh_in_logged/);
  assert.match(sql, /revoke all on table public.nutrition_ledger_events from public, anon, authenticated/);
  assert.match(sql, /grant select on table public.nutrition_ledger_events to authenticated/);
  assert.match(sql, /revoke all on table public.bodyweight_logs from public, anon, authenticated/);
  assert.match(sql, /grant select on table public.bodyweight_logs to authenticated/);
  assert.doesNotMatch(sql, /for insert/);
  assert.doesNotMatch(sql, /for update/);
  assert.doesNotMatch(sql, /for delete/);
  assert.match(sql, /Week buckets are never stored/);
  assert.match(sql, /fuel_entries_source_check/);
  assert.match(sql, /'photo'/);
  assert.match(sql, /'text', 'template', 'manual', 'photo'/);
});

function fuelRow(
  id: string,
  date: string,
  source: FuelSource,
  calories: number,
): FuelEntry {
  return {
    id,
    user_id: USER,
    date,
    slot: "lunch",
    name: source === "photo" ? "Foto" : "Pechuga",
    calories,
    protein_g: source === "photo" ? 10 : 40,
    carbs_g: 0,
    fat_g: 0,
    grams: 150,
    source,
    created_at: stamp(date, source === "photo" ? 2 : 1),
  };
}

function stallSets(workoutId: string, date: string, startSeq: number): LedgerEvent[] {
  const exerciseId = `${workoutId}-bench`;
  return [
    ...[6, 6, 6].map((reps, index) =>
      setLoggedEvent({
        event_id: `${workoutId}-s${index + 1}`,
        user_id: USER,
        recorded_at: stamp(date, startSeq + index),
        seq: startSeq + index,
        idempotency_key: `set:${workoutId}-s${index + 1}`,
        local_date: date,
        timezone: TZ,
        source: "player_confirmed",
        payload: {
          workout_id: workoutId,
          workout_exercise_id: exerciseId,
          exercise_instance_id: exerciseId,
          exercise_name: "Barbell Bench Press",
          set_index: index + 1,
          set_type: "working",
          reps,
          weight_kg: 60,
          time_seconds: null,
          effort: { kind: "rir", value: 4 },
          side: null,
          rule_set_version: RULE_SET_VERSION,
          classification_version: CLASSIFICATION_VERSION,
          completion_evidence: {
            confirmed: true,
            captured_at: stamp(date, startSeq + index),
          },
        },
      }),
    ),
    workoutCompletedEvent({
      event_id: `done-${workoutId}`,
      user_id: USER,
      recorded_at: stamp(date, startSeq + 3),
      seq: startSeq + 3,
      idempotency_key: `workout_completed:${workoutId}`,
      local_date: date,
      timezone: TZ,
      source: "player_confirmed",
      payload: {
        workout_id: workoutId,
        type: "Workout",
        rule_set_version: RULE_SET_VERSION,
        user_feedback: null,
      },
    }),
  ];
}
