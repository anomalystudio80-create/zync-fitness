import assert from "node:assert/strict";
import path from "node:path";
import { after, test } from "node:test";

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
import {
  CUSTOM_KCAL_HARD_FLOOR,
  DAY_NUTRITION_STATUSES,
  N1_LEDGER_EVENT_TYPES,
  N1_WRITE_RPCS,
  NUTRITION_RULE_SET_VERSION_V1_1,
  deriveEvidenceClass,
  evaluateTargetGate,
  macrosReconcile,
} from "../src/lib/nutritionIntelligence/index.ts";

const P0 = path.join(ROOT, "supabase/migrations/20261223120000_sec_p0_privilege_remediation.sql");
const N1 = path.join(ROOT, "supabase/migrations/20261223120100_nutrition_n1_infrastructure.sql");

const db = createTestDb("zync_n1");
after(() => dropTestDb(db));

bootstrap(db);
seedUsers(db);
applyAsMigrator(db, P0);
applyAsMigrator(db, N1);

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

function mealItem(patch: Record<string, unknown> = {}): Record<string, unknown> {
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

function logMeal(opts: {
  mealId: string;
  key?: string;
  items?: Record<string, unknown>[];
  localDate?: string;
  uid?: string;
}): string {
  const payload = {
    meal_id: opts.mealId,
    local_date: opts.localDate ?? "2026-12-23",
    recorded_timezone: "America/Bogota",
    eaten_at: "2026-12-23T18:00:00Z",
    slot: "lunch",
    items: opts.items ?? [mealItem()],
    idempotency_key: opts.key ?? `meal_logged:${opts.mealId}`,
  };
  return rpc(`select public.log_meal_event('${JSON.stringify(payload).replaceAll("'", "''")}'::jsonb)::text;`, opts.uid);
}

test("TypeScript N1 contracts export RPCs, event types, and keep RD gate false", () => {
  assert.equal(NUTRITION_RULE_SET_VERSION_V1_1, "nutrition-rules-1.1.0");
  assert.equal(CUSTOM_KCAL_HARD_FLOOR, 1200);
  assert.ok(N1_WRITE_RPCS.includes("log_meal_event"));
  assert.ok(N1_WRITE_RPCS.includes("set_nutrition_safety_attestation"));
  assert.ok(N1_LEDGER_EVENT_TYPES.includes("meal_restored"));
  assert.ok(DAY_NUTRITION_STATUSES.includes("complete_confirmed"));
  const spoof = deriveEvidenceClass({
    claimed_source_type: "ai_photo",
    confirmation_state: "user_confirmed",
    measurement_precision: "weighed_gram_ml",
    food_id: null,
    catalog: null,
    calories: 500,
    protein_g: 20,
    carbs_g: 40,
    fat_g: 20,
    grams: 200,
    scan_verified: true,
    barcode_resolved: false,
  });
  assert.equal(spoof.evidence_class, "E3_ai_confirmed");
  assert.equal(macrosReconcile(2500, 150, 318, 70), true);
  const neg = evaluateTargetGate({
    profile: {
      age: 30,
      weight_kg: 80,
      height_cm: 180,
      biological_sex: "male",
      nutrition_restrictive_ineligible: false,
    },
    calories: 2500,
    protein_g: 250,
    carbs_g: 600,
    fat_g: -100,
    target_source: "user_custom",
    restrictive_targets_rd_approved: false,
  });
  assert.equal(neg.ok, false);
  if (!neg.ok) assert.equal(neg.error, "infeasible_macros");
});

test("NAT-15: anon has zero N1 table/RPC access; authenticated cannot write ledger/catalog", () => {
  const rd = psql(db, "select restrictive_targets_rd_approved from public.nutrition_rule_sets where version = 'nutrition-rules-1.1.0'");
  assert.equal(rd, "f");
  for (const t of [
    "nutrition_rule_sets",
    "food_catalog_items",
    "meal_memories",
    "insight_acknowledgements",
    "nutrition_ledger_events",
    "bodyweight_logs",
  ]) {
    assert.equal(psql(db, `select has_table_privilege('anon', 'public.${t}', 'SELECT')`), "f", t);
    assert.equal(psql(db, `select has_table_privilege('authenticated', 'public.${t}', 'INSERT')`), "f", t);
    assert.equal(psql(db, `select has_table_privilege('authenticated', 'public.${t}', 'TRUNCATE')`), "f", t);
  }
  assert.equal(psql(db, "select has_function_privilege('anon', 'public.log_meal_event(jsonb)', 'EXECUTE')"), "f");
  const err = psqlExpectError(db, "set role anon; select public.log_meal_event('{}'::jsonb);");
  assert.match(err, /permission denied/i);
});

test("NAT-01 / NAT-01b: identical replay is idempotent; different payload conflicts; duplicate meal_id rejected", () => {
  const mealId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
  const first = JSON.parse(logMeal({ mealId }));
  assert.equal(first.idempotent_replay, false);
  assert.equal(first.meal_revision, 1);
  const replay = JSON.parse(logMeal({ mealId }));
  assert.equal(replay.idempotent_replay, true);
  assert.equal(replay.event_id, first.event_id);
  const rows = rpc(`select count(*) from public.nutrition_ledger_events where meal_id = '${mealId}';`);
  assert.equal(rows, "1");

  const conflict = psqlExpectError(
    db,
    `
    set request.jwt.claim.sub = '${USER_A}';
    set role authenticated;
    select public.log_meal_event('${JSON.stringify({
      meal_id: mealId,
      local_date: "2026-12-23",
      recorded_timezone: "America/Bogota",
      eaten_at: null,
      slot: "lunch",
      items: [mealItem({ calories: 999 })],
      idempotency_key: `meal_logged:${mealId}`,
    }).replaceAll("'", "''")}'::jsonb);
    `,
  );
  assert.match(conflict, /idempotency_conflict/);

  const dup = psqlExpectError(
    db,
    `
    set request.jwt.claim.sub = '${USER_A}';
    set role authenticated;
    select public.log_meal_event('${JSON.stringify({
      meal_id: mealId,
      local_date: "2026-12-23",
      recorded_timezone: "America/Bogota",
      eaten_at: null,
      slot: "dinner",
      items: [mealItem()],
      idempotency_key: "meal_logged:other-key",
    }).replaceAll("'", "''")}'::jsonb);
    `,
  );
  assert.match(dup, /meal_id_already_exists/);
});

test("NAT-02: client local_date is preserved; correction retry after subsequent state is idempotent first", () => {
  const mealId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";
  const logged = JSON.parse(logMeal({ mealId, localDate: "2026-12-23" }));
  const stored = rpc(
    `select local_date::text from public.nutrition_ledger_events where event_id = '${logged.event_id}';`,
  );
  assert.equal(stored, "2026-12-23");
  const payload = {
    meal_id: mealId,
    expected_revision: 1,
    local_date: "2026-12-23",
    recorded_timezone: "America/Bogota",
    eaten_at: "2026-12-23T18:00:00Z",
    slot: "lunch",
    items: [mealItem({ calories: 248 })],
    idempotency_key: `meal_corrected:${mealId}:op-1`,
  };
  const first = JSON.parse(
    rpc(`select public.correct_meal_event('${JSON.stringify(payload).replaceAll("'", "''")}'::jsonb)::text;`),
  );
  assert.equal(first.meal_revision, 2);
  const retry = JSON.parse(
    rpc(`select public.correct_meal_event('${JSON.stringify(payload).replaceAll("'", "''")}'::jsonb)::text;`),
  );
  assert.equal(retry.idempotent_replay, true);
  assert.equal(retry.event_id, first.event_id);
});

test("NAT-03 / NAT-22: correct, void, restore, re-void; revision conflict; retry-after-edit order", () => {
  const mealId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3";
  logMeal({ mealId });
  const other = psqlExpectError(
    db,
    `
    set request.jwt.claim.sub = '${USER_A}';
    set role authenticated;
    select public.correct_meal_event('${JSON.stringify({
      meal_id: mealId,
      expected_revision: 0,
      local_date: "2026-12-23",
      recorded_timezone: "America/Bogota",
      eaten_at: null,
      slot: "lunch",
      items: [mealItem()],
      idempotency_key: `meal_corrected:${mealId}:stale`,
    }).replaceAll("'", "''")}'::jsonb);
    `,
  );
  assert.match(other, /revision_conflict/);

  const voided = JSON.parse(
    rpc(
      `select public.void_meal_event('${mealId}'::uuid, 1, 'oops', 'meal_voided:${mealId}:op1')::text;`,
    ),
  );
  assert.equal(voided.already_voided, false);
  const voidAgain = JSON.parse(
    rpc(
      `select public.void_meal_event('${mealId}'::uuid, 2, 'oops', 'meal_voided:${mealId}:op1b')::text;`,
    ),
  );
  assert.equal(voidAgain.already_voided, true);
  const restored = JSON.parse(
    rpc(
      `select public.restore_meal_event('${mealId}'::uuid, 2, 'undo', 'meal_restored:${mealId}:op2')::text;`,
    ),
  );
  assert.equal(restored.idempotent_replay, false);
  const restoreRetry = JSON.parse(
    rpc(
      `select public.restore_meal_event('${mealId}'::uuid, 2, 'undo', 'meal_restored:${mealId}:op2')::text;`,
    ),
  );
  assert.equal(restoreRetry.idempotent_replay, true);
  const revoid = JSON.parse(
    rpc(
      `select public.void_meal_event('${mealId}'::uuid, ${restored.meal_revision}, 'again', 'meal_voided:${mealId}:op3')::text;`,
    ),
  );
  assert.equal(revoid.already_voided, false);
});

test("NAT-07b: fasted overridden by logged meals; status_cleared is latest-wins", () => {
  const mealId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4";
  const fasted = JSON.parse(
    rpc(
      `select public.mark_day_nutrition_status('2026-12-22'::date, 'fasted', 'day_status_marked:2026-12-22:a')::text;`,
    ),
  );
  assert.equal(fasted.day_status_conflict, null);
  logMeal({ mealId, localDate: "2026-12-22", key: `meal_logged:${mealId}` });
  const fasted2 = JSON.parse(
    rpc(
      `select public.mark_day_nutrition_status('2026-12-22'::date, 'fasted', 'day_status_marked:2026-12-22:b')::text;`,
    ),
  );
  assert.equal(fasted2.day_status_conflict, "fasted_overridden_by_logged_meals");
  rpc(`select public.mark_day_nutrition_status('2026-12-24'::date, 'incomplete_marked', 'day_status_marked:2026-12-24:a')::text;`);
  rpc(`select public.mark_day_nutrition_status('2026-12-24'::date, 'status_cleared', 'day_status_marked:2026-12-24:c')::text;`);
  const latest = rpc(
    `select payload->>'status' from public.nutrition_ledger_events
      where local_date = '2026-12-24' and event_type = 'day_status_marked'
      order by recorded_at desc, seq desc limit 1;`,
  );
  assert.equal(latest, "status_cleared");
});

test("§5.1 previously affirmed day is invalidated by estimates, missing macros, or later correction", () => {
  const mealId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5";
  logMeal({ mealId, localDate: "2026-12-21" });
  const affirmed = JSON.parse(
    rpc(
      `select public.mark_day_nutrition_status('2026-12-21'::date, 'complete_confirmed', 'day_status_marked:2026-12-21:ok')::text;`,
    ),
  );
  assert.equal(affirmed.idempotent_replay, false);
  rpc(
    `select public.correct_meal_event('${JSON.stringify({
      meal_id: mealId,
      expected_revision: 1,
      local_date: "2026-12-21",
      recorded_timezone: "America/Bogota",
      eaten_at: null,
      slot: "lunch",
      items: [mealItem()],
      idempotency_key: `meal_corrected:${mealId}:after-affirm`,
    }).replaceAll("'", "''")}'::jsonb)::text;`,
  );
  const after = rpc(
    `select payload->>'status' from public.nutrition_ledger_events
      where local_date = '2026-12-21' and event_type = 'day_status_marked'
      order by recorded_at desc, seq desc limit 1;`,
  );
  assert.equal(after, "status_cleared");

  const estimateMeal = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa6";
  logMeal({
    mealId: estimateMeal,
    localDate: "2026-12-20",
    key: `meal_logged:${estimateMeal}`,
    items: [
      mealItem({
        food_id: null,
        source_type: "user_manual",
        confirmation_state: "unconfirmed",
        measurement_precision: "visual_estimate",
        evidence_class: "E1_reference_weighed",
        protein_g: null,
        carbs_g: null,
        fat_g: null,
      }),
    ],
  });
  const blocked = psqlExpectError(
    db,
    `
    set request.jwt.claim.sub = '${USER_A}';
    set role authenticated;
    select public.mark_day_nutrition_status('2026-12-20'::date, 'complete_confirmed', 'day_status_marked:2026-12-20:nope');
    `,
  );
  assert.match(blocked, /day_not_affirmable/);
});

test("NAT-20: server ignores client E1 spoof; catalog drift → user_manual E3; barcode unverified → E3; packaged_label ≤ E2", () => {
  const scanId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2";
  psql(
    db,
    `insert into public.meal_scan_sessions (scan_id, user_id, scanner_model_version, scanner_prompt_version)
     values ('${scanId}', '${USER_A}', 'gpt-4.1-mini-2025-04-14', 'meal-photo-latam-v1.0');`,
  );

  const withScan = JSON.parse(
    rpc(
      `select public.log_meal_event('${JSON.stringify({
        meal_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa21",
        local_date: "2026-12-23",
        recorded_timezone: "America/Bogota",
        eaten_at: null,
        slot: "lunch",
        items: [
          mealItem({
            food_id: null,
            source_type: "ai_photo",
            confirmation_state: "user_confirmed",
            measurement_precision: "visual_estimate",
            evidence_class: "E1_reference_weighed",
          }),
        ],
        scan_provenance: {
          scan_id: scanId,
          scanner_model_version: "gpt-4.1-mini-2025-04-14",
          scanner_prompt_version: "meal-photo-latam-v1.0",
          raw_input: [],
          item_user_actions: [],
        },
        idempotency_key: "meal_logged:nat20-ai-ok",
      }).replaceAll("'", "''")}'::jsonb)::text;`,
    ),
  );
  const aiClass = rpc(
    `select payload->'items'->0->>'evidence_class' from public.nutrition_ledger_events where event_id = '${withScan.event_id}';`,
  );
  assert.equal(aiClass, "E3_ai_confirmed");

  const forged = psqlExpectError(
    db,
    `
    set request.jwt.claim.sub = '${USER_A}';
    set role authenticated;
    select public.log_meal_event('${JSON.stringify({
      meal_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa22",
      local_date: "2026-12-23",
      recorded_timezone: "America/Bogota",
      eaten_at: null,
      slot: "lunch",
      items: [mealItem({ food_id: null, source_type: "ai_photo", confirmation_state: "user_confirmed" })],
      scan_provenance: {
        scan_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
        scanner_model_version: "forged",
        scanner_prompt_version: "forged",
        raw_input: [],
        item_user_actions: [],
      },
      idempotency_key: "meal_logged:nat20-forged",
    }).replaceAll("'", "''")}'::jsonb);
    `,
  );
  assert.match(forged, /invalid_scan_provenance/);

  const drifted = JSON.parse(
    logMeal({
      mealId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa23",
      items: [mealItem({ calories: 400, protein_g: 10, carbs_g: 40, fat_g: 20 })],
      key: "meal_logged:nat20-drift",
    }),
  );
  const driftClass = rpc(
    `select payload->'items'->0->>'evidence_class' from public.nutrition_ledger_events where event_id = '${drifted.event_id}';`,
  );
  const driftSource = rpc(
    `select payload->'items'->0->>'source_type' from public.nutrition_ledger_events where event_id = '${drifted.event_id}';`,
  );
  assert.equal(driftClass, "E3_ai_confirmed");
  assert.equal(driftSource, "user_manual");

  const e1 = JSON.parse(
    logMeal({ mealId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa24", key: "meal_logged:nat20-e1" }),
  );
  const e1Class = rpc(
    `select payload->'items'->0->>'evidence_class' from public.nutrition_ledger_events where event_id = '${e1.event_id}';`,
  );
  assert.equal(e1Class, "E1_reference_weighed");

  const label = JSON.parse(
    logMeal({
      mealId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa25",
      items: [
        mealItem({
          food_id: "custom:label",
          source_type: "packaged_label_user",
          catalog_version: null,
          evidence_class: "E1_reference_weighed",
        }),
      ],
      key: "meal_logged:nat20-label",
    }),
  );
  const labelClass = rpc(
    `select payload->'items'->0->>'evidence_class' from public.nutrition_ledger_events where event_id = '${label.event_id}';`,
  );
  assert.equal(labelClass, "E2_reference_household");

  const barcode = JSON.parse(
    logMeal({
      mealId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa26",
      items: [
        mealItem({
          food_id: null,
          source_type: "barcode_verified",
          catalog_version: null,
          evidence_class: "E1_reference_weighed",
        }),
      ],
      key: "meal_logged:nat20-barcode",
    }),
  );
  const barcodeClass = rpc(
    `select payload->'items'->0->>'evidence_class' from public.nutrition_ledger_events where event_id = '${barcode.event_id}';`,
  );
  const barcodeSource = rpc(
    `select payload->'items'->0->>'source_type' from public.nutrition_ledger_events where event_id = '${barcode.event_id}';`,
  );
  assert.equal(barcodeClass, "E3_ai_confirmed");
  assert.equal(barcodeSource, "user_manual");
});

test("NAT-21 / NPD-3 / §5.3-5.5: safety gates, infeasible macros, profile cannot clear attestation", () => {
  const rd = evaluateTargetGate({
    profile: {
      age: 30,
      weight_kg: 80,
      height_cm: 180,
      biological_sex: "male",
      nutrition_restrictive_ineligible: false,
    },
    calories: 1800,
    target_source: "user_custom",
    restrictive_targets_rd_approved: false,
  });
  assert.equal(rd.ok, false);

  const minor = psqlExpectError(
    db,
    `
    update public.users set age = 16 where id = '${USER_A}';
    set request.jwt.claim.sub = '${USER_A}';
    set role authenticated;
    select public.set_nutrition_target('${JSON.stringify({
      calories: 1800,
      protein_g: 120,
      carbs_g: 180,
      fat_g: 50,
      target_source: "formula_v1",
      delta: -400,
      effective_local_date: "2026-12-23",
      local_date: "2026-12-23",
      recorded_timezone: "America/Bogota",
      idempotency_key: "target:minor",
    }).replaceAll("'", "''")}'::jsonb);
    `,
  );
  assert.match(minor, /restrictive_target_blocked|vulnerable_or_minor|age_unknown/);
  psql(db, `update public.users set age = 30 where id = '${USER_A}';`);

  const blocked = psqlExpectError(
    db,
    `
    set request.jwt.claim.sub = '${USER_A}';
    set role authenticated;
    select public.set_nutrition_target('${JSON.stringify({
      calories: 1800,
      protein_g: 120,
      carbs_g: 180,
      fat_g: 50,
      target_source: "user_custom",
      effective_local_date: "2026-12-23",
      local_date: "2026-12-23",
      recorded_timezone: "America/Bogota",
      idempotency_key: "target:deficit",
    }).replaceAll("'", "''")}'::jsonb);
    `,
  );
  assert.match(blocked, /restrictive_target_blocked|rd_review_pending|vulnerable_or_minor/);

  rpc(`select public.set_nutrition_safety_attestation(false, 'none_apply')::text;`);
  const ok = JSON.parse(
    rpc(
      `select public.set_nutrition_target('${JSON.stringify({
        calories: 2500,
        protein_g: 150,
        carbs_g: 318,
        fat_g: 70,
        target_source: "user_custom",
        effective_local_date: "2026-12-23",
        local_date: "2026-12-23",
        recorded_timezone: "America/Bogota",
        idempotency_key: "target:maint",
      }).replaceAll("'", "''")}'::jsonb)::text;`,
    ),
  );
  assert.equal(ok.idempotent_replay, false);

  const infeasible = psqlExpectError(
    db,
    `
    set request.jwt.claim.sub = '${USER_A}';
    set role authenticated;
    select public.set_nutrition_target('${JSON.stringify({
      calories: 2500,
      protein_g: 300,
      carbs_g: 300,
      fat_g: 100,
      target_source: "user_custom",
      effective_local_date: "2026-12-23",
      local_date: "2026-12-23",
      recorded_timezone: "America/Bogota",
      idempotency_key: "target:bad-math",
    }).replaceAll("'", "''")}'::jsonb);
    `,
  );
  assert.match(infeasible, /infeasible_macros/);

  const floor = psqlExpectError(
    db,
    `
    set request.jwt.claim.sub = '${USER_A}';
    set role authenticated;
    select public.set_nutrition_target('${JSON.stringify({
      calories: 1000,
      protein_g: 50,
      carbs_g: 100,
      fat_g: 40,
      target_source: "user_custom",
      effective_local_date: "2026-12-23",
      local_date: "2026-12-23",
      recorded_timezone: "America/Bogota",
      idempotency_key: "target:1000",
    }).replaceAll("'", "''")}'::jsonb);
    `,
  );
  assert.match(floor, /custom_kcal_floor/);

  rpc(`select public.set_nutrition_safety_attestation(true, 'checked_item')::text;`);
  const profileClear = psqlExpectError(
    db,
    `
    set request.jwt.claim.sub = '${USER_A}';
    set role authenticated;
    update public.users set nutrition_restrictive_ineligible = false, display_name = 'nope' where id = '${USER_A}';
    `,
  );
  assert.match(profileClear, /set_nutrition_safety_attestation|42501|permission denied/);

  const unknownAge = psqlExpectError(
    db,
    `
    update public.users set age = null where id = '${USER_B}';
    set request.jwt.claim.sub = '${USER_B}';
    set role authenticated;
    select public.set_nutrition_target('${JSON.stringify({
      calories: 2500,
      protein_g: 150,
      carbs_g: 318,
      fat_g: 70,
      target_source: "user_custom",
      effective_local_date: "2026-12-23",
      local_date: "2026-12-23",
      recorded_timezone: "America/Bogota",
      idempotency_key: "target:b-unknown",
    }).replaceAll("'", "''")}'::jsonb);
    `,
  );
  assert.match(unknownAge, /age_unknown|restrictive_target_blocked/);

  const legacy = psqlExpectError(
    db,
    `
    set request.jwt.claim.sub = '${USER_A}';
    set role authenticated;
    insert into public.fuel_targets (user_id, calories, protein_g, carbs_g, fat_g)
    values ('${USER_A}', 1100, 80, 80, 40);
    `,
  );
  assert.match(legacy, /custom_kcal_floor|restrictive_target_blocked|infeasible_macros/);
});

test("NAT-15 cross-user RPCs reject; meal memory + insight ack + bodyweight stay tenant-scoped", () => {
  const mealId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa15";
  logMeal({ mealId, uid: USER_A, key: `meal_logged:${mealId}` });
  const xuser = psqlExpectError(
    db,
    `
    set request.jwt.claim.sub = '${USER_B}';
    set role authenticated;
    select public.void_meal_event('${mealId}'::uuid, 1, 'steal', 'meal_voided:${mealId}:b');
    `,
  );
  assert.match(xuser, /403|forbidden|42501/);

  const mem = JSON.parse(
    rpc(
      `select public.upsert_meal_memory('${JSON.stringify({
        title: "huevos y arepa",
        default_slot: "breakfast",
        items: [mealItem()],
      }).replaceAll("'", "''")}'::jsonb)::text;`,
    ),
  );
  assert.ok(mem.meal_memory_id);
  const seenB = psql(
    db,
    `
    set request.jwt.claim.sub = '${USER_B}';
    set role authenticated;
    select count(*) from public.meal_memories;
    `,
  );
  assert.equal(seenB, "0");
  rpc(`select public.archive_meal_memory('${mem.meal_memory_id}'::uuid)::text;`);
  rpc(
    `select public.upsert_insight_acknowledgement('nutrition:protein:2026-12-20:2026-12-26:nutrition-rules-1.1.0', 'abc123', 'dismissed', null)::text;`,
  );
  const bw = JSON.parse(
    rpc(
      `select public.log_bodyweight('2026-12-23'::date, 'America/Bogota', 80.5, 'weigh:2026-12-23:a')::text;`,
    ),
  );
  assert.equal(bw.idempotent_replay, false);
  const bwRetry = JSON.parse(
    rpc(
      `select public.log_bodyweight('2026-12-23'::date, 'America/Bogota', 80.5, 'weigh:2026-12-23:a')::text;`,
    ),
  );
  assert.equal(bwRetry.idempotent_replay, true);
});

test("append-only trigger blocks direct update/delete except user cascade", () => {
  const upd = psqlExpectError(db, "update public.nutrition_ledger_events set seq = seq + 1;");
  assert.match(upd, /append-only|permission denied/i);
  const del = psqlExpectError(
    db,
    `delete from public.nutrition_ledger_events where user_id = '${USER_A}';`,
  );
  assert.match(del, /append-only|permission denied/i);
});

const USER_C = "33333333-3333-4333-8333-333333333333";
const USER_D = "44444444-4444-4444-8444-444444444444";

test("B-1: unknown target_source bypass is rejected with 400 invalid_target_source", () => {
  const bypass = psqlExpectError(
    db,
    `
    set request.jwt.claim.sub = '${USER_A}';
    set role authenticated;
    select public.set_nutrition_target('${JSON.stringify({
      calories: 800,
      protein_g: 50,
      carbs_g: 100,
      fat_g: 22,
      target_source: "bypass",
      effective_local_date: "2026-11-01",
      local_date: "2026-11-01",
      recorded_timezone: "America/Bogota",
      idempotency_key: "target:bypass-800",
    }).replaceAll("'", "''")}'::jsonb);
    `,
  );
  assert.match(bypass, /invalid_target_source/);
  const leaked = rpc(
    `select count(*) from public.nutrition_ledger_events
      where event_type = 'macro_target_set' and payload->>'calories' = '800';`,
  );
  assert.equal(leaked, "0");
});

test("B-2: mark_day replay is idempotent and precedes day_not_affirmable", () => {
  const mealFasted = "aaaaaaaa-aaaa-4aaa-8aaa-bbbbbbbbbb01";
  logMeal({ mealId: mealFasted, localDate: "2026-11-01", key: `meal_logged:${mealFasted}` });
  const fasted = JSON.parse(
    rpc(
      `select public.mark_day_nutrition_status('2026-11-01'::date, 'fasted', 'day_status_marked:2026-11-01:b2a')::text;`,
    ),
  );
  assert.equal(fasted.idempotent_replay, false);
  assert.equal(fasted.day_status_conflict, "fasted_overridden_by_logged_meals");
  const fastedRetry = JSON.parse(
    rpc(
      `select public.mark_day_nutrition_status('2026-11-01'::date, 'fasted', 'day_status_marked:2026-11-01:b2a')::text;`,
    ),
  );
  assert.equal(fastedRetry.idempotent_replay, true);
  assert.equal(fastedRetry.event_id, fasted.event_id);

  const mealOk = "aaaaaaaa-aaaa-4aaa-8aaa-bbbbbbbbbb02";
  logMeal({ mealId: mealOk, localDate: "2026-11-02", key: `meal_logged:${mealOk}` });
  const affirmed = JSON.parse(
    rpc(
      `select public.mark_day_nutrition_status('2026-11-02'::date, 'complete_confirmed', 'day_status_marked:2026-11-02:b2b')::text;`,
    ),
  );
  assert.equal(affirmed.idempotent_replay, false);
  const mealE4 = "aaaaaaaa-aaaa-4aaa-8aaa-bbbbbbbbbb03";
  logMeal({
    mealId: mealE4,
    localDate: "2026-11-02",
    key: `meal_logged:${mealE4}`,
    items: [
      mealItem({
        food_id: null,
        source_type: "user_manual",
        confirmation_state: "unconfirmed",
        measurement_precision: "visual_estimate",
        evidence_class: "E1_reference_weighed",
        protein_g: null,
        carbs_g: null,
        fat_g: null,
      }),
    ],
  });
  const replayAfterE4 = JSON.parse(
    rpc(
      `select public.mark_day_nutrition_status('2026-11-02'::date, 'complete_confirmed', 'day_status_marked:2026-11-02:b2b')::text;`,
    ),
  );
  assert.equal(replayAfterE4.idempotent_replay, true);
  assert.equal(replayAfterE4.event_id, affirmed.event_id);
  const freshAffirm = psqlExpectError(
    db,
    `
    set request.jwt.claim.sub = '${USER_A}';
    set role authenticated;
    select public.mark_day_nutrition_status('2026-11-02'::date, 'complete_confirmed', 'day_status_marked:2026-11-02:b2b-new');
    `,
  );
  assert.match(freshAffirm, /day_not_affirmable/);
});

test("B-3: void+restore of E4/missing-macro meal still blocks complete_confirmed", () => {
  const mealId = "aaaaaaaa-aaaa-4aaa-8aaa-bbbbbbbbbb04";
  logMeal({
    mealId,
    localDate: "2026-11-05",
    key: `meal_logged:${mealId}`,
    items: [
      mealItem({
        food_id: null,
        source_type: "user_manual",
        confirmation_state: "unconfirmed",
        measurement_precision: "visual_estimate",
        evidence_class: "E1_reference_weighed",
        protein_g: null,
        carbs_g: null,
        fat_g: null,
      }),
    ],
  });
  const before = psqlExpectError(
    db,
    `
    set request.jwt.claim.sub = '${USER_A}';
    set role authenticated;
    select public.mark_day_nutrition_status('2026-11-05'::date, 'complete_confirmed', 'day_status_marked:2026-11-05:b3a');
    `,
  );
  assert.match(before, /day_not_affirmable/);
  const voided = JSON.parse(
    rpc(`select public.void_meal_event('${mealId}'::uuid, 1, 'oops', 'meal_voided:${mealId}:b3')::text;`),
  );
  assert.equal(voided.already_voided, false);
  const nullArg = psqlExpectError(
    db,
    `
    set request.jwt.claim.sub = '${USER_A}';
    set role authenticated;
    select public.restore_meal_event(null, 2, 'undo', 'meal_restored:${mealId}:null');
    `,
  );
  assert.match(nullArg, /invalid_payload/);
  const restored = JSON.parse(
    rpc(`select public.restore_meal_event('${mealId}'::uuid, 2, 'undo', 'meal_restored:${mealId}:b3')::text;`),
  );
  assert.equal(restored.idempotent_replay, false);
  const items = rpc(
    `select coalesce(jsonb_array_length(payload->'items'), 0)::text
       from public.nutrition_ledger_events where event_id = '${restored.event_id}';`,
  );
  assert.equal(items, "1");
  const after = psqlExpectError(
    db,
    `
    set request.jwt.claim.sub = '${USER_A}';
    set role authenticated;
    select public.mark_day_nutrition_status('2026-11-05'::date, 'complete_confirmed', 'day_status_marked:2026-11-05:b3b');
    `,
  );
  assert.match(after, /day_not_affirmable/);
});

test("B-4: users INSERT cannot set nutrition_restrictive_ineligible false; default sign-up succeeds", () => {
  psql(
    db,
    `
    insert into auth.users (id, email) values
      ('${USER_C}', 'c@example.test'),
      ('${USER_D}', 'd@example.test')
    on conflict do nothing;
    `,
  );
  const adversarial = psqlExpectError(
    db,
    `
    set request.jwt.claim.sub = '${USER_D}';
    set role authenticated;
    insert into public.users (id, nutrition_restrictive_ineligible, nutrition_safety_attested_at)
    values ('${USER_D}', false, now());
    `,
  );
  assert.match(adversarial, /set_nutrition_safety_attestation|42501/);
  rpc(
    `insert into public.users (id) values ('${USER_C}');`,
    USER_C,
  );
  const ineligible = psql(
    db,
    `select nutrition_restrictive_ineligible from public.users where id = '${USER_C}'`,
  );
  const attestedNull = psql(
    db,
    `select nutrition_safety_attested_at is null from public.users where id = '${USER_C}'`,
  );
  assert.equal(ineligible, "t");
  assert.equal(attestedNull, "t");
});

test("B-5: negative macros and non-positive grams are rejected", () => {
  const negTarget = psqlExpectError(
    db,
    `
    set request.jwt.claim.sub = '${USER_A}';
    set role authenticated;
    select public.set_nutrition_target('${JSON.stringify({
      calories: 2500,
      protein_g: 250,
      carbs_g: 600,
      fat_g: -100,
      target_source: "user_custom",
      effective_local_date: "2026-11-06",
      local_date: "2026-11-06",
      recorded_timezone: "America/Bogota",
      idempotency_key: "target:neg-fat",
    }).replaceAll("'", "''")}'::jsonb);
    `,
  );
  assert.match(negTarget, /infeasible_macros/);

  const negProtein = psqlExpectError(
    db,
    `
    set request.jwt.claim.sub = '${USER_A}';
    set role authenticated;
    select public.log_meal_event('${JSON.stringify({
      meal_id: "aaaaaaaa-aaaa-4aaa-8aaa-bbbbbbbbbb05",
      local_date: "2026-11-06",
      recorded_timezone: "America/Bogota",
      eaten_at: null,
      slot: "lunch",
      items: [mealItem({ protein_g: -50, calories: 300, carbs_g: 100, fat_g: 10, food_id: null, source_type: "user_manual" })],
      idempotency_key: "meal_logged:b5-neg-p",
    }).replaceAll("'", "''")}'::jsonb);
    `,
  );
  assert.match(negProtein, /infeasible_macros|invalid_payload/);

  const gramsZero = psqlExpectError(
    db,
    `
    set request.jwt.claim.sub = '${USER_A}';
    set role authenticated;
    select public.log_meal_event('${JSON.stringify({
      meal_id: "aaaaaaaa-aaaa-4aaa-8aaa-bbbbbbbbbb06",
      local_date: "2026-11-06",
      recorded_timezone: "America/Bogota",
      eaten_at: null,
      slot: "lunch",
      items: [mealItem({ grams: 0, food_id: null, source_type: "user_manual" })],
      idempotency_key: "meal_logged:b5-g0",
    }).replaceAll("'", "''")}'::jsonb);
    `,
  );
  assert.match(gramsZero, /invalid_payload/);

  const gramsNeg = psqlExpectError(
    db,
    `
    set request.jwt.claim.sub = '${USER_A}';
    set role authenticated;
    select public.log_meal_event('${JSON.stringify({
      meal_id: "aaaaaaaa-aaaa-4aaa-8aaa-bbbbbbbbbb07",
      local_date: "2026-11-06",
      recorded_timezone: "America/Bogota",
      eaten_at: null,
      slot: "lunch",
      items: [mealItem({ grams: -10, food_id: null, source_type: "user_manual" })],
      idempotency_key: "meal_logged:b5-gneg",
    }).replaceAll("'", "''")}'::jsonb);
    `,
  );
  assert.match(gramsNeg, /invalid_payload/);
});

test("B-6: correcting local_date invalidates the original affirmed day", () => {
  const mealId = "aaaaaaaa-aaaa-4aaa-8aaa-bbbbbbbbbb08";
  logMeal({ mealId, localDate: "2026-11-03", key: `meal_logged:${mealId}` });
  const affirmed = JSON.parse(
    rpc(
      `select public.mark_day_nutrition_status('2026-11-03'::date, 'complete_confirmed', 'day_status_marked:2026-11-03:b6')::text;`,
    ),
  );
  assert.equal(affirmed.idempotent_replay, false);
  JSON.parse(
    rpc(
      `select public.correct_meal_event('${JSON.stringify({
        meal_id: mealId,
        expected_revision: 1,
        local_date: "2026-11-04",
        recorded_timezone: "America/Bogota",
        eaten_at: null,
        slot: "lunch",
        items: [mealItem()],
        idempotency_key: `meal_corrected:${mealId}:move`,
      }).replaceAll("'", "''")}'::jsonb)::text;`,
    ),
  );
  const d3 = rpc(
    `select payload->>'status' from public.nutrition_ledger_events
      where local_date = '2026-11-03' and event_type = 'day_status_marked'
      order by recorded_at desc, seq desc limit 1;`,
  );
  assert.equal(d3, "status_cleared");
  const d4 = rpc(
    `select coalesce((
      select payload->>'status' from public.nutrition_ledger_events
       where local_date = '2026-11-04' and event_type = 'day_status_marked'
       order by recorded_at desc, seq desc limit 1
    ), 'none');`,
  );
  assert.notEqual(d4, "complete_confirmed");
});
