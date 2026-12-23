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

const P0 = path.join(ROOT, "supabase/migrations/20261223120000_sec_p0_privilege_remediation.sql");
const ROLLBACK = path.join(ROOT, "supabase/rollbacks/20261223120000_sec_p0_privilege_remediation_rollback.sql");

const db = createTestDb("zync_secp0");
after(() => dropTestDb(db));

bootstrap(db);
seedUsers(db);
const p0ApplyOut = applyAsMigrator(db, P0);

test("SEC-01: SEC-P0 runs as non-superuser and skips supabase_admin", () => {
  const superuser = psql(db, "select rolsuper from pg_roles where rolname = 'zync_migrator'");
  assert.equal(superuser, "f");
  const member = psql(
    db,
    "select pg_has_role('zync_migrator', 'supabase_admin', 'MEMBER')",
  );
  assert.equal(member, "f");
  assert.match(p0ApplyOut, /COMMIT/);
  assert.equal(psql(db, "select has_table_privilege('anon', 'public.fuel_entries', 'SELECT')"), "f");
});

test("SEC-01: new function/table/sequence after P0 deny anon and PUBLIC EXECUTE", () => {
  psql(
    db,
    `
    set role zync_migrator;
    create function public.sec_p0_dummy_fn() returns int language sql as $$ select 1; $$;
    create table public.sec_p0_dummy_tbl (id int primary key);
    create sequence public.sec_p0_dummy_seq;
    reset role;
    do $$ begin
      if not exists (select 1 from pg_roles where rolname = 'sec_p0_public_probe') then
        create role sec_p0_public_probe nologin;
      end if;
    end $$;
    `,
  );
  assert.equal(psql(db, "select has_function_privilege('anon', 'public.sec_p0_dummy_fn()', 'EXECUTE')"), "f");
  assert.equal(
    psql(db, "select has_function_privilege('sec_p0_public_probe', 'public.sec_p0_dummy_fn()', 'EXECUTE')"),
    "f",
  );
  assert.equal(psql(db, "select has_table_privilege('anon', 'public.sec_p0_dummy_tbl', 'SELECT')"), "f");
  assert.equal(psql(db, "select has_sequence_privilege('anon', 'public.sec_p0_dummy_seq', 'USAGE')"), "f");
});

test("SEC-02: effective privileges — anon none, no TRUNCATE/MAINTAIN, shipped CRUD kept", () => {
  const tables = [
    "fuel_entries",
    "fuel_targets",
    "users",
    "messages",
    "muscle_states",
    "sleep_checks",
    "workouts",
    "workout_exercises",
    "workout_sets",
  ];
  for (const t of tables) {
    for (const priv of ["SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE", "REFERENCES", "TRIGGER", "MAINTAIN"]) {
      assert.equal(
        psql(db, `select has_table_privilege('anon', 'public.${t}', '${priv}')`),
        "f",
        `anon ${priv} on ${t}`,
      );
    }
    for (const priv of ["TRUNCATE", "REFERENCES", "TRIGGER", "MAINTAIN"]) {
      assert.equal(
        psql(db, `select has_table_privilege('authenticated', 'public.${t}', '${priv}')`),
        "f",
        `authenticated ${priv} on ${t}`,
      );
    }
  }
  for (const t of ["fuel_entries", "fuel_targets", "users", "muscle_states", "sleep_checks", "workouts", "workout_exercises"]) {
    for (const priv of ["SELECT", "INSERT", "UPDATE", "DELETE"]) {
      assert.equal(psql(db, `select has_table_privilege('authenticated', 'public.${t}', '${priv}')`), "t", `${t} ${priv}`);
    }
  }
  assert.equal(psql(db, "select has_table_privilege('authenticated', 'public.messages', 'SELECT')"), "t");
  assert.equal(psql(db, "select has_table_privilege('authenticated', 'public.messages', 'INSERT')"), "t");
  assert.equal(psql(db, "select has_table_privilege('authenticated', 'public.messages', 'DELETE')"), "t");
  assert.equal(psql(db, "select has_table_privilege('authenticated', 'public.messages', 'UPDATE')"), "f");
  assert.equal(psql(db, "select has_table_privilege('authenticated', 'public.workout_sets', 'SELECT')"), "t");
  assert.equal(psql(db, "select has_table_privilege('authenticated', 'public.workout_sets', 'INSERT')"), "t");
  assert.equal(psql(db, "select has_table_privilege('authenticated', 'public.workout_sets', 'UPDATE')"), "f");
  assert.equal(psql(db, "select has_function_privilege('anon', 'public.record_streak_checkin(uuid, date)', 'EXECUTE')"), "f");
  assert.equal(psql(db, "select has_function_privilege('authenticated', 'public.record_streak_checkin(uuid, date)', 'EXECUTE')"), "t");
});

test("SEC-03: shipped-client own-row CRUD succeeds; anon and TRUNCATE and cross-user fail", () => {
  psql(
    db,
    `
    set request.jwt.claim.sub = '${USER_A}';
    set role authenticated;
    insert into public.fuel_entries (user_id, date, slot, name, calories, protein_g, carbs_g, fat_g, source)
    values ('${USER_A}', current_date, 'lunch', 'arroz', 250, 5, 50, 2, 'text');
    insert into public.messages (user_id, role, content) values ('${USER_A}', 'user', 'hola');
    insert into public.sleep_checks (user_id, date, night) values ('${USER_A}', current_date, 'well')
      on conflict (user_id, date) do update set night = excluded.night;
    insert into public.workouts (user_id, type, status, date)
    values ('${USER_A}', 'Workout', 'Pending', current_date);
    update public.users set display_name = 'A' where id = '${USER_A}';
    select public.record_streak_checkin('${USER_A}', current_date);
    reset role;
    `,
  );
  const own = psql(
    db,
    `
    set request.jwt.claim.sub = '${USER_A}';
    set role authenticated;
    select count(*) from public.fuel_entries;
    `,
  );
  assert.equal(own, "1");

  const other = psql(
    db,
    `
    set request.jwt.claim.sub = '${USER_B}';
    set role authenticated;
    select count(*) from public.fuel_entries;
    `,
  );
  assert.equal(other, "0");

  const trunc = psqlExpectError(
    db,
    `
    set request.jwt.claim.sub = '${USER_A}';
    set role authenticated;
    truncate public.fuel_entries;
    `,
  );
  assert.match(trunc, /permission denied/i);

  const anonSel = psqlExpectError(db, "set role anon; select count(*) from public.fuel_entries;");
  assert.match(anonSel, /permission denied/i);

  const ledgerIns = psqlExpectError(
    db,
    `
    set request.jwt.claim.sub = '${USER_A}';
    set role authenticated;
    insert into public.nutrition_ledger_events (
      event_id, user_id, event_type, recorded_at, seq, idempotency_key, local_date, timezone, source, payload
    ) values (
      gen_random_uuid(), '${USER_A}', 'meal_logged', now(), 1, 'x', current_date, 'America/Bogota', 'player_confirmed', '{}'::jsonb
    );
    `,
  );
  assert.match(ledgerIns, /permission denied/i);

  const bwIns = psqlExpectError(
    db,
    `
    set request.jwt.claim.sub = '${USER_A}';
    set role authenticated;
    insert into public.bodyweight_logs (id, user_id, local_date, timezone, weight_kg, recorded_at)
    values (gen_random_uuid(), '${USER_A}', current_date, 'America/Bogota', 80, now());
    `,
  );
  assert.match(bwIns, /permission denied/i);

  const rulesIns = psqlExpectError(
    db,
    `
    set request.jwt.claim.sub = '${USER_A}';
    set role authenticated;
    insert into public.muscle_rule_sets (version, classification_version, snapshot_schema_version)
    values ('x', 'y', 1);
    `,
  );
  assert.match(rulesIns, /permission denied/i);
});

test("SEC-04: rollback restores authenticated CRUD; re-apply restores P0 lock", () => {
  applyAsMigrator(db, ROLLBACK);
  assert.equal(psql(db, "select has_table_privilege('authenticated', 'public.fuel_entries', 'SELECT')"), "t");
  assert.equal(psql(db, "select has_table_privilege('authenticated', 'public.fuel_entries', 'INSERT')"), "t");
  assert.equal(psql(db, "select has_table_privilege('anon', 'public.fuel_entries', 'SELECT')"), "f");
  applyAsMigrator(db, P0);
  assert.equal(psql(db, "select has_table_privilege('authenticated', 'public.fuel_entries', 'TRUNCATE')"), "f");
  assert.equal(psql(db, "select has_table_privilege('anon', 'public.fuel_entries', 'SELECT')"), "f");
  psql(
    db,
    `
    set role zync_migrator;
    create function public.sec_p0_dummy_fn_reapply() returns int language sql as $$ select 2; $$;
    reset role;
    `,
  );
  assert.equal(
    psql(db, "select has_function_privilege('anon', 'public.sec_p0_dummy_fn_reapply()', 'EXECUTE')"),
    "f",
  );
});
