import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import path from "node:path";
import { after, test } from "node:test";

import { ZYNC_INSIGHT_FIELD_KEYS, insightHasSeventeenFields } from "../src/lib/intelligence/insights.ts";
import {
  ADAPTIVE_TDEE_ENABLED,
  AUTONOMOUS_CALORIE_PRESCRIPTION_ENABLED,
  EVIDENCE_HEURISTIC_WEIGHTS,
  N1_WRITE_RPCS,
  NUTRITION_RULE_SET_VERSION_V1_1,
  buildNutritionIntelligence,
  classifyCompleteness,
  computeCrossDomainInsights,
  computeNutritionInsights,
  dailyNutritionForDate,
  evidenceFingerprint,
  filterCoachOutput,
  fingerprintForInsight,
  hydrateAcknowledgement,
  projectActiveMeals,
  sha256Hex,
  stripCalorieFields,
  stripInsightsForCoach,
  targetAsOfDate,
  weeklyNutritionSummary,
} from "../src/lib/nutritionIntelligence/index.ts";
import type { MealItemV1 } from "../src/lib/nutritionIntelligence/types.ts";
import type { NutritionLedgerEventV1 } from "../src/lib/nutritionIntelligence/ledger.ts";
import {
  applyAsMigrator,
  bootstrap,
  createTestDb,
  dropTestDb,
  psql,
  psqlExpectError,
  ROOT,
  seedUsers,
  USER_A,
  USER_B,
} from "./pgHarness.ts";

const P0 = path.join(ROOT, "supabase/migrations/20261223120000_sec_p0_privilege_remediation.sql");
const N1 = path.join(ROOT, "supabase/migrations/20261223120100_nutrition_n1_infrastructure.sql");
const N2 = path.join(ROOT, "supabase/migrations/20261223120200_nutrition_n2_intelligence_engine.sql");

const db = createTestDb("zync_n2");
after(() => dropTestDb(db));

bootstrap(db);
seedUsers(db);
applyAsMigrator(db, P0);
applyAsMigrator(db, N1);
applyAsMigrator(db, N2);

const USER_E = "55555555-5555-4555-8555-555555555555";
const USER_F = "66666666-6666-4666-8666-666666666666";

function isPgTrue(value: string): boolean {
  return value === "t" || value === "true";
}

function rpc(sql: string, uid = USER_A): string {
  return psql(
    db,
    `
    set request.jwt.claim.sub = '${uid}';
    set role authenticated;
    ${sql}
    `,
  );
}

function mealItem(patch: Partial<MealItemV1> = {}): MealItemV1 {
  return {
    item_id: "i1",
    food_id: "usda:171077",
    name: "chicken",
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
    composition_source: "usda_fdc_foundation",
    confirmation_state: "user_confirmed",
    measurement_precision: "weighed_gram_ml",
    item_completeness: "full_macros",
    evidence_class: "E1_reference_weighed",
    ...patch,
  };
}

function event(partial: Partial<NutritionLedgerEventV1> & Pick<NutritionLedgerEventV1, "event_type" | "seq" | "local_date">): NutritionLedgerEventV1 {
  return {
    event_id: partial.event_id ?? `e${partial.seq}`,
    user_id: partial.user_id ?? USER_A,
    event_type: partial.event_type,
    recorded_at: partial.recorded_at ?? new Date(Date.UTC(2026, 11, 20, 15, 0, partial.seq)).toISOString(),
    seq: partial.seq,
    idempotency_key: partial.idempotency_key ?? `k${partial.seq}`,
    local_date: partial.local_date,
    timezone: partial.timezone ?? "America/Bogota",
    meal_id: partial.meal_id ?? null,
    meal_revision: partial.meal_revision ?? null,
    payload: partial.payload ?? {},
  };
}

function mealEvents(opts: {
  mealId: string;
  date: string;
  seq: number;
  items: MealItemV1[];
  revision?: number;
}): NutritionLedgerEventV1 {
  return event({
    event_type: "meal_logged",
    seq: opts.seq,
    local_date: opts.date,
    meal_id: opts.mealId,
    meal_revision: opts.revision ?? 1,
    payload: {
      meal_id: opts.mealId,
      local_date: opts.date,
      recorded_timezone: "America/Bogota",
      slot: "lunch",
      items: opts.items,
    },
  });
}

function logMealPg(opts: { mealId: string; key?: string; items?: Record<string, unknown>[]; localDate?: string }): string {
  const payload = {
    meal_id: opts.mealId,
    local_date: opts.localDate ?? "2026-12-23",
    recorded_timezone: "America/Bogota",
    eaten_at: "2026-12-23T18:00:00Z",
    slot: "lunch",
    items: opts.items ?? [mealItem()],
    idempotency_key: opts.key ?? `meal_logged:${opts.mealId}`,
  };
  return rpc(`select public.log_meal_event('${JSON.stringify(payload).replaceAll("'", "''")}'::jsonb)::text;`);
}

test("sha256 matches node crypto; heuristic weights stay unvalidated internals", () => {
  assert.equal(sha256Hex(""), "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
  assert.equal(sha256Hex("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  assert.equal(sha256Hex("abc"), createHash("sha256").update("abc").digest("hex"));
  assert.equal(EVIDENCE_HEURISTIC_WEIGHTS.E1_reference_weighed, 1);
  assert.equal(EVIDENCE_HEURISTIC_WEIGHTS.E2_reference_household, 0.85);
  assert.equal(EVIDENCE_HEURISTIC_WEIGHTS.E3_ai_confirmed, 0.6);
  assert.equal(EVIDENCE_HEURISTIC_WEIGHTS.E4_unconfirmed_estimate, 0);
  assert.equal(ADAPTIVE_TDEE_ENABLED, false);
  assert.equal(AUTONOMOUS_CALORIE_PRESCRIPTION_ENABLED, false);
  assert.equal(NUTRITION_RULE_SET_VERSION_V1_1, "nutrition-rules-1.1.0");
});

test("NB-6: GUC spoof cannot clear ineligible or forge attestation on INSERT/UPDATE/UPSERT/reinsert", () => {
  const spoofUpdate = psqlExpectError(
    db,
    `
    set request.jwt.claim.sub = '${USER_A}';
    set role authenticated;
    select set_config('zync.allow_safety_attestation_write', 'true', false);
    update public.users
       set nutrition_restrictive_ineligible = false,
           nutrition_safety_attested_at = now()
     where id = '${USER_A}';
    `,
  );
  assert.match(spoofUpdate, /set_nutrition_safety_attestation|42501/);

  psql(
    db,
    `
    insert into auth.users (id, email) values
      ('${USER_E}', 'e@example.test'),
      ('${USER_F}', 'f@example.test')
    on conflict do nothing;
    `,
  );

  const spoofInsert = psqlExpectError(
    db,
    `
    set request.jwt.claim.sub = '${USER_F}';
    set role authenticated;
    select set_config('zync.allow_safety_attestation_write', 'true', false);
    insert into public.users (id, nutrition_restrictive_ineligible, nutrition_safety_attested_at)
    values ('${USER_F}', false, now());
    `,
  );
  assert.match(spoofInsert, /set_nutrition_safety_attestation|42501/);

  rpc(`insert into public.users (id) values ('${USER_E}');`, USER_E);

  const spoofUpsert = psqlExpectError(
    db,
    `
    set request.jwt.claim.sub = '${USER_E}';
    set role authenticated;
    select set_config('zync.allow_safety_attestation_write', 'true', false);
    insert into public.users (id, nutrition_restrictive_ineligible, nutrition_safety_attested_at)
    values ('${USER_E}', false, now())
    on conflict (id) do update
      set nutrition_restrictive_ineligible = excluded.nutrition_restrictive_ineligible,
          nutrition_safety_attested_at = excluded.nutrition_safety_attested_at;
    `,
  );
  assert.match(spoofUpsert, /set_nutrition_safety_attestation|42501/);

  const spoofReinsert = psqlExpectError(
    db,
    `
    set request.jwt.claim.sub = '${USER_E}';
    set role authenticated;
    select set_config('zync.allow_safety_attestation_write', 'true', false);
    delete from public.users where id = '${USER_E}';
    insert into public.users (id, nutrition_restrictive_ineligible)
    values ('${USER_E}', false);
    `,
  );
  assert.match(spoofReinsert, /set_nutrition_safety_attestation|42501/);

  const after = psql(
    db,
    `select nutrition_restrictive_ineligible::text || ',' || (nutrition_safety_attested_at is null)::text
       from public.users where id = '${USER_A}'`,
  );
  assert.equal(after.replaceAll("true", "t").replaceAll("false", "f"), "t,t");
});

test("NB-6: set_nutrition_safety_attestation still works; normal sign-up and profile upserts succeed", () => {
  const attested = JSON.parse(rpc(`select public.set_nutrition_safety_attestation(false, 'none_apply')::text;`));
  assert.equal(attested.nutrition_restrictive_ineligible, false);
  assert.ok(attested.nutrition_safety_attested_at);
  const row = psql(
    db,
    `select nutrition_restrictive_ineligible::text from public.users where id = '${USER_A}'`,
  );
  assert.equal(row === "f" || row === "false", true);

  const profile = rpc(
    `update public.users set display_name = 'Huey' where id = '${USER_A}' returning display_name;`,
  );
  assert.equal(profile, "Huey");
  const still = psql(
    db,
    `select nutrition_restrictive_ineligible::text from public.users where id = '${USER_A}'`,
  );
  assert.equal(still === "f" || still === "false", true);

  const restored = JSON.parse(rpc(`select public.set_nutrition_safety_attestation(true, 'checked_item')::text;`));
  assert.equal(restored.nutrition_restrictive_ineligible, true);

  rpc(
    `insert into public.users (id) values ('${USER_E}') on conflict (id) do nothing;`,
    USER_E,
  );
  const signup = psql(
    db,
    `select nutrition_restrictive_ineligible::text || ',' || (nutrition_safety_attested_at is null)::text
       from public.users where id = '${USER_E}'`,
  );
  assert.equal(signup.replaceAll("true", "t").replaceAll("false", "f"), "t,t");

  const ticketAcl = psql(
    db,
    `select has_table_privilege('authenticated', 'public.nutrition_safety_write_tickets', 'INSERT') || ',' ||
            has_table_privilege('authenticated', 'public.nutrition_safety_write_tickets', 'UPDATE') || ',' ||
            has_table_privilege('anon', 'public.nutrition_safety_write_tickets', 'SELECT')`,
  );
  assert.equal(ticketAcl.split(",").every((v) => !isPgTrue(v)), true);
});

test("Nutrition SECURITY DEFINER RPCs: prosecdef, empty search_path, no PUBLIC/anon EXECUTE", () => {
  const names = N1_WRITE_RPCS.map((n) => `'${n}'`).join(",");
  const rows = psql(
    db,
    `
    select p.proname || ':' || p.prosecdef::text || ':' || coalesce(p.proconfig::text, '{}')
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname in (${names})
     order by p.proname;
    `,
  );
  const lines = rows.split("\n").filter(Boolean);
  assert.ok(lines.length >= N1_WRITE_RPCS.length, rows);
  for (const line of lines) {
    assert.match(line, /:(t|true):/i);
    assert.match(line, /search_path=/);
    assert.doesNotMatch(line, /search_path=public/);
  }

  const signatures: Record<string, string> = {
    log_meal_event: "public.log_meal_event(jsonb)",
    correct_meal_event: "public.correct_meal_event(jsonb)",
    void_meal_event: "public.void_meal_event(uuid, integer, text, text)",
    restore_meal_event: "public.restore_meal_event(uuid, integer, text, text)",
    set_nutrition_target: "public.set_nutrition_target(jsonb)",
    log_bodyweight: "public.log_bodyweight(date, text, numeric, text)",
    mark_day_nutrition_status: "public.mark_day_nutrition_status(date, text, text)",
    upsert_meal_memory: "public.upsert_meal_memory(jsonb)",
    archive_meal_memory: "public.archive_meal_memory(uuid)",
    upsert_insight_acknowledgement: "public.upsert_insight_acknowledgement(text, text, text, timestamptz)",
    set_nutrition_safety_attestation: "public.set_nutrition_safety_attestation(boolean, text)",
  };
  for (const name of N1_WRITE_RPCS) {
    const sig = signatures[name];
    assert.ok(sig, name);
    const pub = psql(db, `select has_function_privilege('public', '${sig}', 'EXECUTE')`);
    const anon = psql(db, `select has_function_privilege('anon', '${sig}', 'EXECUTE')`);
    const auth = psql(db, `select has_function_privilege('authenticated', '${sig}', 'EXECUTE')`);
    assert.equal(isPgTrue(pub), false, name);
    assert.equal(isPgTrue(anon), false, name);
    assert.equal(isPgTrue(auth), true, name);
  }

  const rd = psql(
    db,
    `select restrictive_targets_rd_approved::text from public.nutrition_rule_sets where version = 'nutrition-rules-1.1.0'`,
  );
  assert.equal(isPgTrue(rd), false);

  const helpers = psql(
    db,
    `
    select p.proname || ':' || coalesce(p.proconfig::text, '{}')
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in (
         'nutrition_payload_hash',
         'nutrition_require_uid',
         'nutrition_next_seq',
         'nutrition_derive_item',
         'nutrition_derive_items',
         'nutrition_latest_meal',
         'nutrition_invalidate_affirmed_day',
         'nutrition_day_has_blocking_quality',
         'nutrition_maintenance_ref_kcal',
         'guard_legacy_fuel_targets',
         'nutrition_ledger_immutable'
       )
     order by p.proname;
    `,
  );
  for (const line of helpers.split("\n").filter(Boolean)) {
    assert.match(line, /search_path=/);
    assert.doesNotMatch(line, /search_path=public/);
  }
  const hashDef = psql(db, `select pg_get_functiondef('public.nutrition_payload_hash(jsonb)'::regprocedure)`);
  assert.match(hashDef, /pg_catalog\.sha256/);
  assert.doesNotMatch(hashDef, /\bdigest\s*\(/);
});

test("N2 RPCs still log meals after empty search_path hardening", () => {
  const mealId = "aaaaaaaa-aaaa-4aaa-8aaa-cccccccccc01";
  const out = JSON.parse(logMealPg({ mealId }));
  assert.equal(out.idempotent_replay, false);
  assert.equal(out.meal_revision, 1);
});

test("deterministic daily totals, Atwater flag, evidence-class shares, independent macros", () => {
  const chicken = mealItem({ calories: 500, protein_g: 46.5, carbs_g: 0, fat_g: 5.4 });
  const oil = mealItem({
    item_id: "i2",
    name: "oil",
    calories: 119,
    protein_g: 0,
    carbs_g: 0,
    fat_g: 13.5,
    evidence_class: "E2_reference_household",
    source_type: "packaged_label_user",
    measurement_precision: "household_unit",
  });
  const kcalOnly = mealItem({
    item_id: "i3",
    name: "mystery",
    calories: 200,
    protein_g: null,
    carbs_g: null,
    fat_g: null,
    evidence_class: "E3_ai_confirmed",
    source_type: "user_manual",
    item_completeness: "calories_only_missing_macros",
    food_id: null,
  });
  const events = [
    mealEvents({ mealId: "m1", date: "2026-12-20", seq: 1, items: [chicken, oil] }),
    mealEvents({ mealId: "m2", date: "2026-12-20", seq: 2, items: [kcalOnly] }),
  ];
  const meals = projectActiveMeals(events);
  const day = dailyNutritionForDate("2026-12-20", meals, events);
  assert.equal(day.recorded_kcal, 500 + 119 + 200);
  assert.equal(day.protein.complete, false);
  assert.equal(day.protein.recorded_complete, null);
  assert.ok((day.protein.recorded_partial ?? 0) > 40);
  assert.equal(day.protein.unknown_count, 1);
  assert.equal(day.calorie_completeness, "complete");
  assert.equal(day.macros_complete, false);
  assert.equal(day.atwater.consistent, null);
  assert.ok(day.evidence_shares.e1 > 0);
  assert.ok(day.evidence_shares.e2 > 0);
  assert.ok(day.evidence_shares.e3 > 0);
  assert.equal(day.completeness, "heuristic_sufficient_unaffirmed");
});

test("affirmed_complete never wins with unresolved E4 or missing nutrients treated as zero", () => {
  const confirmed = mealItem({ calories: 400, protein_g: 30, carbs_g: 40, fat_g: 10 });
  const e4 = mealItem({
    item_id: "e4",
    calories: 500,
    confirmation_state: "unconfirmed",
    evidence_class: "E4_unconfirmed_estimate",
    source_type: "ai_photo",
  });
  const events = [
    mealEvents({ mealId: "m1", date: "2026-12-21", seq: 1, items: [confirmed] }),
    mealEvents({ mealId: "m2", date: "2026-12-21", seq: 2, items: [e4] }),
    event({
      event_type: "day_status_marked",
      seq: 3,
      local_date: "2026-12-21",
      payload: { status: "complete_confirmed", local_date: "2026-12-21" },
    }),
  ];
  const day = dailyNutritionForDate("2026-12-21", projectActiveMeals(events), events);
  assert.equal(day.completeness, "incomplete");
  assert.equal(day.pending_unconfirmed_kcal, 500);
  assert.notEqual(day.recorded_kcal, 0);
  assert.notEqual(day.protein.recorded_complete, 0);

  const classified = classifyCompleteness({
    confirmedMealCount: 1,
    recordedKcal: 400,
    pendingUnconfirmedKcal: 500,
    effectiveStatus: "complete_confirmed",
    targetCalories: 2500,
    e4ItemCount: 1,
    macrosComplete: true,
  });
  assert.equal(classified.completeness, "incomplete");
});

test("void + restore projects restored pre-void items; local_date move follows correction", () => {
  const items = [mealItem()];
  const events: NutritionLedgerEventV1[] = [
    mealEvents({ mealId: "m-restore", date: "2026-12-20", seq: 1, items }),
    event({
      event_type: "meal_voided",
      seq: 2,
      local_date: "2026-12-20",
      meal_id: "m-restore",
      meal_revision: 2,
      payload: { meal_id: "m-restore" },
    }),
    event({
      event_type: "meal_restored",
      seq: 3,
      local_date: "2026-12-20",
      meal_id: "m-restore",
      meal_revision: 3,
      payload: { meal_id: "m-restore", local_date: "2026-12-20", items, slot: "lunch" },
    }),
    event({
      event_type: "meal_corrected",
      seq: 4,
      local_date: "2026-12-22",
      meal_id: "m-restore",
      meal_revision: 4,
      payload: { meal_id: "m-restore", local_date: "2026-12-22", items, slot: "dinner" },
    }),
  ];
  const voided = projectActiveMeals(events.filter((e) => e.seq <= 2));
  assert.equal(voided.length, 0);
  const restored = projectActiveMeals(events.filter((e) => e.seq <= 3));
  assert.equal(restored.length, 1);
  assert.equal(restored[0]!.items[0]!.name, "chicken");
  const moved = projectActiveMeals(events);
  assert.equal(moved[0]!.local_date, "2026-12-22");
  assert.equal(moved[0]!.slot, "dinner");
});

test("historical target versioning is point-in-time; new targets do not rewrite past days", () => {
  const events: NutritionLedgerEventV1[] = [
    event({
      event_type: "macro_target_set",
      seq: 1,
      local_date: "2026-12-01",
      recorded_at: "2026-12-01T00:00:00.000Z",
      payload: {
        calories: 2500,
        protein_g: 160,
        carbs_g: 250,
        fat_g: 70,
        target_source: "formula_v1",
        effective_local_date: "2026-12-01",
      },
    }),
    event({
      event_type: "macro_target_set",
      seq: 20,
      local_date: "2026-12-20",
      recorded_at: "2026-12-20T00:00:00.000Z",
      payload: {
        calories: 2800,
        protein_g: 180,
        carbs_g: 280,
        fat_g: 80,
        target_source: "user_custom",
        effective_local_date: "2026-12-20",
      },
    }),
    mealEvents({ mealId: "m-old", date: "2026-12-10", seq: 5, items: [mealItem({ calories: 2500, protein_g: 160, carbs_g: 250, fat_g: 70 })] }),
    mealEvents({ mealId: "m-new", date: "2026-12-21", seq: 21, items: [mealItem({ calories: 2800, protein_g: 180, carbs_g: 280, fat_g: 80 })] }),
  ];
  const past = targetAsOfDate(
    events.filter((e) => e.event_type === "macro_target_set").map((e) => ({
      event_id: e.event_id,
      seq: e.seq,
      recorded_at: e.recorded_at,
      effective_local_date: e.payload.effective_local_date as string,
      calories: Number(e.payload.calories),
      protein_g: Number(e.payload.protein_g),
      carbs_g: Number(e.payload.carbs_g),
      fat_g: Number(e.payload.fat_g),
      target_source: e.payload.target_source as "formula_v1",
    })),
    "2026-12-10",
  );
  assert.equal(past?.calories, 2500);
  const dayPast = dailyNutritionForDate("2026-12-10", projectActiveMeals(events), events);
  const dayNew = dailyNutritionForDate("2026-12-21", projectActiveMeals(events), events);
  assert.equal(dayPast.target?.calories, 2500);
  assert.equal(dayNew.target?.calories, 2800);
});

test("weekly patterns: low completeness is insufficient_data, never a deficit/surplus claim", () => {
  const days = ["2026-12-20", "2026-12-21", "2026-12-22"];
  const events: NutritionLedgerEventV1[] = days.flatMap((date, i) => [
    mealEvents({
      mealId: `m${i}a`,
      date,
      seq: i * 3 + 1,
      items: [mealItem({ calories: 900, protein_g: 50, carbs_g: 80, fat_g: 30 })],
    }),
    mealEvents({
      mealId: `m${i}b`,
      date,
      seq: i * 3 + 2,
      items: [mealItem({ item_id: "b", calories: 800, protein_g: 40, carbs_g: 90, fat_g: 20 })],
    }),
  ]);
  const week = weeklyNutritionSummary(events, "2026-12-23");
  assert.equal(week.coverage_status, "no_affirmed_days");
  assert.equal(week.calorie_claim, "insufficient_data");
  assert.equal(week.weekly_adherence, null);
  assert.equal(week.adaptive_tdee_adjustment, null);
  assert.equal(week.autonomous_calorie_prescription, null);

  const affirmedEvents: NutritionLedgerEventV1[] = [];
  let seq = 1;
  for (let i = 0; i < 4; i++) {
    const date = `2026-12-2${i}`;
    affirmedEvents.push(
      mealEvents({
        mealId: `af${i}`,
        date,
        seq: seq++,
        items: [mealItem({ calories: 2400, protein_g: 150, carbs_g: 250, fat_g: 70 })],
      }),
      event({
        event_type: "day_status_marked",
        seq: seq++,
        local_date: date,
        payload: { status: "complete_confirmed", local_date: date },
      }),
    );
  }
  affirmedEvents.unshift(
    event({
      event_type: "macro_target_set",
      seq: 0,
      local_date: "2026-12-01",
      recorded_at: "2026-12-01T00:00:00.000Z",
      payload: {
        calories: 2500,
        protein_g: 160,
        carbs_g: 250,
        fat_g: 70,
        target_source: "user_custom",
        effective_local_date: "2026-12-01",
      },
    }),
  );
  const enough = weeklyNutritionSummary(affirmedEvents, "2026-12-20");
  assert.equal(enough.coverage_status, "affirmed_coverage_met");
  assert.equal(enough.calorie_claim, "none");
  assert.ok(enough.weekly_adherence != null);
});

test("17-field insight registry + revision-aware acknowledgement invalidation", () => {
  const events: NutritionLedgerEventV1[] = [];
  let seq = 1;
  for (let i = 0; i < 5; i++) {
    const date = `2026-12-2${i}`;
    events.push(
      mealEvents({
        mealId: `ins${i}`,
        date,
        seq: seq++,
        items: [mealItem({ calories: 2300, protein_g: 140, carbs_g: 240, fat_g: 70 })],
      }),
      event({
        event_type: "day_status_marked",
        seq: seq++,
        local_date: date,
        payload: { status: "complete_confirmed", local_date: date },
      }),
    );
  }
  events.unshift(
    event({
      event_type: "macro_target_set",
      seq: 0,
      local_date: "2026-12-01",
      recorded_at: "2026-12-01T00:00:00.000Z",
      payload: {
        calories: 2500,
        protein_g: 160,
        carbs_g: 250,
        fat_g: 70,
        target_source: "user_custom",
        effective_local_date: "2026-12-01",
      },
    }),
  );
  const insights = computeNutritionInsights({
    userId: USER_A,
    events,
    localDate: "2026-12-23",
    now: new Date("2026-12-23T18:00:00.000Z"),
  });
  assert.ok(insights.length >= 2);
  for (const insight of insights) {
    assert.equal(insightHasSeventeenFields(insight), true);
    for (const key of ZYNC_INSIGHT_FIELD_KEYS) {
      assert.ok(key in insight, key);
    }
    assert.equal(insight.evidence_provenance.is_causal_claim, false);
    assert.equal(insight.rule_set_version, NUTRITION_RULE_SET_VERSION_V1_1);
    assert.match(insight.user_ack_or_dismissal.evidence_fingerprint, /^[a-f0-9]{64}$/);
  }

  const protein = insights.find((i) => i.insight_type === "nutrition.protein_consistency");
  assert.ok(protein);
  const fp1 = protein!.user_ack_or_dismissal.evidence_fingerprint;
  const hydrated = hydrateAcknowledgement(protein!, {
    insight_id: protein!.insight_id,
    evidence_fingerprint: fp1,
    status: "dismissed",
    updated_at: "2026-12-23T19:00:00.000Z",
  });
  assert.equal(hydrated.user_ack_or_dismissal.suppressed_by_prior_ack, true);

  const corrected: NutritionLedgerEventV1[] = [
    ...events,
    event({
      event_type: "meal_corrected",
      seq: 90,
      local_date: "2026-12-20",
      meal_id: "ins0",
      meal_revision: 2,
      payload: {
        meal_id: "ins0",
        local_date: "2026-12-20",
        items: [mealItem({ calories: 2300, protein_g: 80, carbs_g: 240, fat_g: 70 })],
      },
    }),
  ];
  const after = computeNutritionInsights({
    userId: USER_A,
    events: corrected,
    localDate: "2026-12-23",
    acknowledgements: [
      {
        insight_id: protein!.insight_id,
        evidence_fingerprint: fp1,
        status: "dismissed",
        updated_at: "2026-12-23T19:00:00.000Z",
      },
    ],
    now: new Date("2026-12-23T20:00:00.000Z"),
  });
  const protein2 = after.find((i) => i.insight_type === "nutrition.protein_consistency");
  assert.ok(protein2);
  assert.notEqual(protein2!.user_ack_or_dismissal.evidence_fingerprint, fp1);
  assert.equal(protein2!.user_ack_or_dismissal.suppressed_by_prior_ack, false);

  const sameBucket = evidenceFingerprint({
    rule_set_version: "nutrition-rules-1.1.0",
    period: { start_local_date: "2026-12-20", end_local_date: "2026-12-26", window_kind: "week_sun_sat" },
    supporting_metrics: [{ metric_key: "weekly_avg_protein_g", value: 140 }],
    days: [],
  });
  const sameBucket2 = evidenceFingerprint({
    rule_set_version: "nutrition-rules-1.1.0",
    period: { start_local_date: "2026-12-20", end_local_date: "2026-12-26", window_kind: "week_sun_sat" },
    supporting_metrics: [{ metric_key: "weekly_avg_protein_g", value: 142 }],
    days: [],
  });
  assert.equal(sameBucket, sameBucket2);
});

test("calorie visibility stripping removes numeric kcal (and macros in qualitative)", () => {
  const insight = computeNutritionInsights({
    userId: USER_A,
    events: [
      mealEvents({
        mealId: "vis",
        date: "2026-12-20",
        seq: 1,
        items: [mealItem({ calories: 2000, protein_g: 120, carbs_g: 200, fat_g: 60 })],
      }),
    ],
    localDate: "2026-12-20",
    calorieVisibilityMode: "macros_only",
    now: new Date("2026-12-20T12:00:00.000Z"),
  });
  const stripped = stripInsightsForCoach(insight, "macros_only");
  const blob = JSON.stringify(stripped);
  assert.doesNotMatch(blob, /"kcal"/);
  assert.doesNotMatch(blob, /calorie_target/);
  assert.doesNotMatch(blob, /kcal_delta/);
  const qualitative = stripCalorieFields({ calories: 1800, protein_g: 120, note: "ok" }, "qualitative");
  assert.equal("calories" in qualitative, false);
  assert.equal("protein_g" in qualitative, false);
  const filtered = filterCoachOutput("Comiste 1,850 kcal y 120 g de proteína", "qualitative");
  assert.doesNotMatch(filtered, /1,?850/);
  assert.doesNotMatch(filtered, /120 g/);
  const macrosOnly = filterCoachOutput("Meta de 2500 kcal", "macros_only");
  assert.doesNotMatch(macrosOnly, /2500/);
});

test("read-only Muscle Intelligence bridge never mutates and respects coverage gates", () => {
  const events: NutritionLedgerEventV1[] = [];
  let seq = 1;
  for (let i = 0; i < 4; i++) {
    const date = `2026-12-2${i}`;
    events.push(
      mealEvents({
        mealId: "x" + i,
        date,
        seq: seq++,
        items: [mealItem({ calories: 1800, protein_g: 90, carbs_g: 180, fat_g: 50 })],
      }),
      event({
        event_type: "day_status_marked",
        seq: seq++,
        local_date: date,
        payload: { status: "complete_confirmed", local_date: date },
      }),
    );
  }
  events.unshift(
    event({
      event_type: "macro_target_set",
      seq: 0,
      local_date: "2026-12-01",
      recorded_at: "2026-12-01T00:00:00.000Z",
      payload: {
        calories: 2500,
        protein_g: 160,
        carbs_g: 250,
        fat_g: 70,
        target_source: "user_custom",
        effective_local_date: "2026-12-01",
      },
    }),
  );
  const muscle = {
    completed_workouts: 3,
    total_effective_sets: 48,
    high_volume: true,
    stalled_or_high_rir: true,
  };
  const frozen = { ...muscle };
  const cross = computeCrossDomainInsights({
    userId: USER_A,
    events,
    localDate: "2026-12-23",
    muscle,
    calorieVisibilityMode: "standard",
    now: new Date("2026-12-23T12:00:00.000Z"),
  });
  assert.deepEqual(muscle, frozen);
  assert.ok(cross.some((i) => i.insight_type === "cross.high_volume_low_protein_cooccurrence"));
  for (const insight of cross) {
    assert.equal(insight.originating_engine, "cross_domain");
    assert.equal(insight.evidence_provenance.is_causal_claim, false);
    assert.equal(insight.evidence_provenance.epistemic_category, "observational_association");
    assert.ok(insight.permitted_suggested_actions.every((a) => a.mutates_target === false));
  }
  const hidden = computeCrossDomainInsights({
    userId: USER_A,
    events,
    localDate: "2026-12-23",
    muscle,
    calorieVisibilityMode: "macros_only",
    now: new Date("2026-12-23T12:00:00.000Z"),
  });
  assert.equal(
    hidden.some((i) => i.insight_type === "cross.lower_intake_and_flat_progression"),
    false,
  );
  const none = computeCrossDomainInsights({
    userId: USER_A,
    events,
    localDate: "2026-12-23",
    muscle: null,
    now: new Date("2026-12-23T12:00:00.000Z"),
  });
  assert.equal(none.length, 0);
});

test("N2 snapshot disables adaptive TDEE and autonomous prescriptions", () => {
  const snap = buildNutritionIntelligence({
    events: [mealEvents({ mealId: "s1", date: "2026-12-23", seq: 1, items: [mealItem()] })],
    localDate: "2026-12-23",
  });
  assert.equal(snap.adaptive_tdee_enabled, false);
  assert.equal(snap.autonomous_calorie_prescription_enabled, false);
  assert.equal(snap.ruleset_version, "nutrition-rules-1.1.0");
});

test("fingerprintForInsight is stable for identical evidence", () => {
  const events = [
    mealEvents({ mealId: "fp", date: "2026-12-20", seq: 1, items: [mealItem()] }),
  ];
  const a = computeNutritionInsights({
    userId: USER_A,
    events,
    localDate: "2026-12-20",
    now: new Date("2026-12-20T18:00:00.000Z"),
  });
  const b = computeNutritionInsights({
    userId: USER_A,
    events,
    localDate: "2026-12-20",
    now: new Date("2026-12-20T18:00:00.000Z"),
  });
  assert.equal(
    a[0]!.user_ack_or_dismissal.evidence_fingerprint,
    b[0]!.user_ack_or_dismissal.evidence_fingerprint,
  );
  assert.equal(
    fingerprintForInsight(a[0]!, weeklyNutritionSummary(events, "2026-12-20").days),
    a[0]!.user_ack_or_dismissal.evidence_fingerprint,
  );
});

test("B-1: N1+N2 apply and RPCs work when pgcrypto lives in extensions, not public", () => {
  const isolated = createTestDb("zync_n2_ext");
  try {
    psql(
      isolated,
      `
      create schema if not exists extensions;
      drop extension if exists pgcrypto;
      create extension pgcrypto schema extensions;
      `,
    );
    const digestPublic = psql(
      isolated,
      `
      select count(*)::text
        from pg_proc p
        join pg_namespace n on n.oid = p.pronamespace
       where p.proname = 'digest' and n.nspname = 'public'
      `,
    );
    assert.equal(digestPublic, "0");
    bootstrap(isolated);
    seedUsers(isolated);
    applyAsMigrator(isolated, P0);
    applyAsMigrator(isolated, N1);
    applyAsMigrator(isolated, N2);
    const stillPublic = psql(
      isolated,
      `
      select count(*)::text
        from pg_proc p
        join pg_namespace n on n.oid = p.pronamespace
       where p.proname = 'digest' and n.nspname = 'public'
      `,
    );
    assert.equal(stillPublic, "0");
    const hashDef = psql(
      isolated,
      `select pg_get_functiondef('public.nutrition_payload_hash(jsonb)'::regprocedure)`,
    );
    assert.match(hashDef, /pg_catalog\.sha256/);
    assert.doesNotMatch(hashDef, /\bdigest\s*\(/);

    const asAuth = (sql: string) =>
      psql(
        isolated,
        `
        set request.jwt.claim.sub = '${USER_A}';
        set role authenticated;
        ${sql}
        `,
      );
    const meal = JSON.parse(
      asAuth(
        `select public.log_meal_event('${JSON.stringify({
          meal_id: "aaaaaaaa-aaaa-4aaa-8aaa-cccccccccc99",
          local_date: "2026-12-23",
          recorded_timezone: "America/Bogota",
          eaten_at: "2026-12-23T18:00:00Z",
          slot: "lunch",
          items: [mealItem()],
          idempotency_key: "meal_logged:ext-pgcrypto",
        }).replaceAll("'", "''")}'::jsonb)::text;`,
      ),
    );
    assert.equal(meal.idempotent_replay, false);
    const marked = JSON.parse(
      asAuth(
        `select public.mark_day_nutrition_status('2026-12-24'::date, 'fasted', 'day_status_marked:2026-12-24:ext')::text;`,
      ),
    );
    assert.equal(marked.idempotent_replay, false);
    const target = JSON.parse(
      asAuth(
        `select public.set_nutrition_target('${JSON.stringify({
          calories: 2500,
          protein_g: 150,
          carbs_g: 318,
          fat_g: 70,
          target_source: "user_custom",
          effective_local_date: "2026-12-23",
          local_date: "2026-12-23",
          recorded_timezone: "America/Bogota",
          idempotency_key: "target:ext-pgcrypto",
        }).replaceAll("'", "''")}'::jsonb)::text;`,
      ),
    );
    assert.equal(target.idempotent_replay, false);
  } finally {
    dropTestDb(isolated);
  }
});

test("B-2: unrelated weigh-in keeps fingerprint; snoozed_until expiry resurfaces", () => {
  const events: NutritionLedgerEventV1[] = [];
  let seq = 1;
  for (let i = 0; i < 5; i++) {
    const date = `2026-12-2${i}`;
    events.push(
      mealEvents({
        mealId: `b2${i}`,
        date,
        seq: seq++,
        items: [mealItem({ calories: 2300, protein_g: 140, carbs_g: 240, fat_g: 70 })],
      }),
      event({
        event_type: "day_status_marked",
        seq: seq++,
        local_date: date,
        payload: { status: "complete_confirmed", local_date: date },
      }),
    );
  }
  events.unshift(
    event({
      event_type: "macro_target_set",
      seq: 0,
      local_date: "2026-12-01",
      recorded_at: "2026-12-01T00:00:00.000Z",
      payload: {
        calories: 2500,
        protein_g: 160,
        carbs_g: 250,
        fat_g: 70,
        target_source: "user_custom",
        effective_local_date: "2026-12-01",
      },
    }),
  );
  const now = new Date("2026-12-23T18:00:00.000Z");
  const first = computeNutritionInsights({
    userId: USER_A,
    events,
    localDate: "2026-12-23",
    now,
  });
  const protein = first.find((i) => i.insight_type === "nutrition.protein_consistency");
  assert.ok(protein);
  const fp = protein!.user_ack_or_dismissal.evidence_fingerprint;
  const withWeighIn: NutritionLedgerEventV1[] = [
    ...events,
    event({
      event_type: "weigh_in_logged",
      seq: 99,
      local_date: "2026-12-23",
      payload: { weight_kg: 80.4, local_date: "2026-12-23" },
    }),
  ];
  const afterWeighIn = computeNutritionInsights({
    userId: USER_A,
    events: withWeighIn,
    localDate: "2026-12-23",
    acknowledgements: [
      {
        insight_id: protein!.insight_id,
        evidence_fingerprint: fp,
        status: "dismissed",
        updated_at: "2026-12-23T19:00:00.000Z",
      },
    ],
    now: new Date("2026-12-23T20:00:00.000Z"),
  });
  const protein2 = afterWeighIn.find((i) => i.insight_type === "nutrition.protein_consistency");
  assert.ok(protein2);
  assert.equal(protein2!.user_ack_or_dismissal.evidence_fingerprint, fp);
  assert.equal(protein2!.user_ack_or_dismissal.suppressed_by_prior_ack, true);

  const expired = hydrateAcknowledgement(
    protein!,
    {
      insight_id: protein!.insight_id,
      evidence_fingerprint: fp,
      status: "dismissed",
      snoozed_until: "2026-12-23T10:00:00.000Z",
      updated_at: "2026-12-23T10:00:00.000Z",
    },
    new Date("2026-12-23T23:00:00.000Z"),
  );
  assert.equal(expired.user_ack_or_dismissal.status, "unread");
  assert.equal(expired.user_ack_or_dismissal.suppressed_by_prior_ack, false);

  const active = hydrateAcknowledgement(
    protein!,
    {
      insight_id: protein!.insight_id,
      evidence_fingerprint: fp,
      status: "dismissed",
      snoozed_until: "2026-12-24T10:00:00.000Z",
      updated_at: "2026-12-23T10:00:00.000Z",
    },
    new Date("2026-12-23T23:00:00.000Z"),
  );
  assert.equal(active.user_ack_or_dismissal.status, "dismissed");
  assert.equal(active.user_ack_or_dismissal.suppressed_by_prior_ack, true);
});

test("B-3: affirmed_complete requires zero E4 and complete macros; fasted+E4 is not conflict-free", () => {
  const missingMacros = classifyCompleteness({
    confirmedMealCount: 1,
    recordedKcal: 1500,
    pendingUnconfirmedKcal: 300,
    effectiveStatus: "complete_confirmed",
    targetCalories: 2500,
    e4ItemCount: 1,
    macrosComplete: false,
  });
  assert.equal(missingMacros.completeness, "incomplete");

  const lowE4Share = classifyCompleteness({
    confirmedMealCount: 1,
    recordedKcal: 1500,
    pendingUnconfirmedKcal: 300,
    effectiveStatus: "complete_confirmed",
    targetCalories: 2500,
    e4ItemCount: 1,
    macrosComplete: true,
  });
  assert.equal(lowE4Share.completeness, "incomplete");

  const fastedE4 = classifyCompleteness({
    confirmedMealCount: 0,
    recordedKcal: 0,
    pendingUnconfirmedKcal: 500,
    effectiveStatus: "fasted",
    targetCalories: null,
    e4ItemCount: 1,
    macrosComplete: false,
  });
  assert.equal(fastedE4.completeness, "incomplete");
  assert.equal(fastedE4.day_status_conflict, "fasted_overridden_by_logged_meals");

  const e4Meal = mealItem({
    item_id: "e4b3",
    calories: 300,
    protein_g: 20,
    carbs_g: 20,
    fat_g: 10,
    confirmation_state: "unconfirmed",
    evidence_class: "E4_unconfirmed_estimate",
    source_type: "ai_photo",
  });
  const projected = [
    mealEvents({
      mealId: "b3-conf",
      date: "2026-12-21",
      seq: 1,
      items: [mealItem({ calories: 1500, protein_g: null, carbs_g: 180, fat_g: 40 })],
    }),
    mealEvents({ mealId: "b3-e4", date: "2026-12-21", seq: 2, items: [e4Meal] }),
    event({
      event_type: "day_status_marked",
      seq: 3,
      local_date: "2026-12-21",
      payload: { status: "complete_confirmed", local_date: "2026-12-21" },
    }),
  ];
  const day = dailyNutritionForDate("2026-12-21", projectActiveMeals(projected), projected);
  assert.equal(day.macros_complete, false);
  assert.ok(day.e4_item_count >= 1);
  assert.equal(day.completeness, "incomplete");

  const fastedEvents = [
    mealEvents({ mealId: "b3-fast-e4", date: "2026-12-22", seq: 1, items: [e4Meal] }),
    event({
      event_type: "day_status_marked",
      seq: 2,
      local_date: "2026-12-22",
      payload: { status: "fasted", local_date: "2026-12-22" },
    }),
  ];
  const fastedDay = dailyNutritionForDate("2026-12-22", projectActiveMeals(fastedEvents), fastedEvents);
  assert.notEqual(fastedDay.completeness, "fasted_affirmed");
  assert.equal(fastedDay.day_status_conflict, "fasted_overridden_by_logged_meals");
});

test("B-4: weekend_vs_weekday pattern and insight require affirmed coverage", () => {
  const events: NutritionLedgerEventV1[] = [
    event({
      event_type: "macro_target_set",
      seq: 0,
      local_date: "2026-12-01",
      recorded_at: "2026-12-01T00:00:00.000Z",
      payload: {
        calories: 2500,
        protein_g: 160,
        carbs_g: 250,
        fat_g: 70,
        target_source: "user_custom",
        effective_local_date: "2026-12-01",
      },
    }),
    mealEvents({
      mealId: "sun",
      date: "2026-12-20",
      seq: 1,
      items: [mealItem({ calories: 2500, protein_g: 150, carbs_g: 250, fat_g: 70 })],
    }),
    event({
      event_type: "day_status_marked",
      seq: 2,
      local_date: "2026-12-20",
      payload: { status: "complete_confirmed", local_date: "2026-12-20" },
    }),
    mealEvents({
      mealId: "mon",
      date: "2026-12-21",
      seq: 3,
      items: [mealItem({ calories: 1800, protein_g: 120, carbs_g: 180, fat_g: 50 })],
    }),
    event({
      event_type: "day_status_marked",
      seq: 4,
      local_date: "2026-12-21",
      payload: { status: "complete_confirmed", local_date: "2026-12-21" },
    }),
    event({
      event_type: "day_status_marked",
      seq: 5,
      local_date: "2026-12-22",
      payload: { status: "fasted", local_date: "2026-12-22" },
    }),
  ];
  const week = weeklyNutritionSummary(events, "2026-12-23");
  assert.equal(week.coverage_status, "low_coverage");
  assert.equal(week.weekend_vs_weekday.pattern, "insufficient_data");
  assert.equal(week.fasted_affirmed_count, 1);
  const insights = computeNutritionInsights({
    userId: USER_A,
    events,
    localDate: "2026-12-23",
    now: new Date("2026-12-23T18:00:00.000Z"),
  });
  assert.equal(
    insights.some((i) => i.insight_type === "nutrition.weekend_weekday_pattern"),
    false,
  );
});

test("B-5: calorie visibility strips atwater.delta and label-first / kilocalorías text", () => {
  const row = {
    recorded_kcal: 2100,
    atwater: { consistent: true, expected_kcal: 2040, recorded_kcal: 2100, delta: 60 },
    note: "calorías: 2100 y kcal: 1850",
  };
  const hidden = stripCalorieFields(row, "macros_only");
  assert.equal("atwater" in hidden, false);
  assert.equal("recorded_kcal" in hidden, false);
  assert.doesNotMatch(String(hidden.note), /2100|1850/);
  const coachPayload = {
    atwater: { delta: 60, consistent: true },
    blurb: "Consumiste 2100 kilocalorías hoy",
  };
  const strippedPayload = stripCalorieFields(coachPayload, "macros_only");
  assert.equal("atwater" in strippedPayload, false);
  assert.doesNotMatch(String(strippedPayload.blurb), /2100/);
  assert.doesNotMatch(filterCoachOutput("calorías: 2100 y kcal: 1850", "macros_only"), /2100|1850/);
  assert.doesNotMatch(filterCoachOutput("Consumiste 2100 kilocalorías hoy", "macros_only"), /2100/);
  assert.doesNotMatch(filterCoachOutput("calories: 2100", "macros_only"), /2100/);
});

