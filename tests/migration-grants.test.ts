import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const root = path.resolve(import.meta.dirname, "..");

test("security migration revokes PUBLIC/anon/authenticated execute and keeps postgres + service_role", () => {
  const sql = readFileSync(
    path.join(
      root,
      "supabase/migrations/20261110030258_revoke_public_security_definer_execute.sql",
    ),
    "utf8",
  );
  assert.match(sql, /ALREADY APPLIED LIVE/);
  assert.match(sql, /Do NOT execute this file against that project again/i);
  assert.match(sql, /migration repair/);
  for (const fn of ["seed_muscle_states(uuid)", "handle_new_user()"]) {
    for (const role of ["public", "anon", "authenticated"]) {
      assert.match(sql, new RegExp(`revoke all on function public\\.${fn.replace("(", "\\(").replace(")", "\\)")} from ${role}`));
    }
    assert.match(sql, new RegExp(`grant execute on function public\\.${fn.replace("(", "\\(").replace(")", "\\)")} to postgres`));
    assert.match(sql, new RegExp(`grant execute on function public\\.${fn.replace("(", "\\(").replace(")", "\\)")} to service_role`));
  }
  assert.doesNotMatch(sql, /create or replace function public\.handle_new_user/i);
  assert.doesNotMatch(sql, /alter owner/i);
});

test("premium entitlements migration is service-role only and not marked applied", () => {
  const sql = readFileSync(
    path.join(root, "supabase/migrations/20261110030503_premium_entitlements.sql"),
    "utf8",
  );
  assert.match(sql, /NOT APPLIED LIVE/);
  assert.match(sql, /premium_entitlements/);
  assert.match(sql, /revenuecat_events/);
  assert.match(sql, /user_ai_state/);
  assert.match(sql, /revoke all on table public.premium_entitlements from public, anon, authenticated/);
  assert.match(sql, /enable row level security/);
  assert.doesNotMatch(sql, /create policy/i);
  assert.match(sql, /consume_free_coach_call/);
  assert.match(sql, /mark_first_protocol/);
  assert.match(
    sql,
    /revoke all on function public\.consume_free_coach_call\(uuid\) from public, anon, authenticated/,
  );
  assert.match(
    sql,
    /grant execute on function public\.consume_free_coach_call\(uuid\) to postgres, service_role/,
  );
  assert.match(sql, /lifetime_coach_calls < 3/);
});

test("SEC-P0 and N1 migrations revoke PUBLIC/anon and keep restrictive_targets_rd_approved false", () => {
  const p0 = readFileSync(
    path.join(root, "supabase/migrations/20261224042630_sec_p0_privilege_remediation.sql"),
    "utf8",
  );
  const n1 = readFileSync(
    path.join(root, "supabase/migrations/20261224050100_nutrition_n1_infrastructure.sql"),
    "utf8",
  );
  assert.match(p0, /NOT APPLIED LIVE/);
  assert.match(n1, /NOT APPLIED LIVE/);
  assert.match(p0, /revoke all[\s\S]*from public, anon/i);
  assert.match(p0, /alter default privileges[\s\S]*revoke execute on functions from public, anon/i);
  assert.match(p0, /pg_has_role\(current_user, 'supabase_admin', 'MEMBER'\)/);
  assert.match(n1, /restrictive_targets_rd_approved boolean not null default false/);
  assert.match(n1, /security definer\s+set search_path = ''/);
  assert.doesNotMatch(n1, /\bdigest\s*\(/);
  assert.match(n1, /revoke all on function public\.log_meal_event\(jsonb\) from public, anon/i);
  assert.match(n1, /grant execute on function public\.log_meal_event\(jsonb\) to authenticated, service_role/i);
  assert.match(n1, /create or replace function public\.set_nutrition_safety_attestation/);
  assert.doesNotMatch(n1, /restrictive_targets_rd_approved\s*=\s*true/);
  const n2 = readFileSync(
    path.join(root, "supabase/migrations/20261224050200_nutrition_n2_intelligence.sql"),
    "utf8",
  );
  assert.match(n2, /NOT APPLIED LIVE/);
  assert.match(n2, /nutrition_safety_write_tickets/);
  assert.match(n2, /set search_path = ''/);
  assert.match(n2, /alter function %s set search_path = ''''/);
  assert.match(n2, /pg_catalog\.sha256/);
  assert.doesNotMatch(n2, /\bdigest\s*\(/);
  // Comments may name the retired GUC; operational SQL must not read or set it.
  assert.doesNotMatch(n2, /set_config\s*\(\s*'zync\.allow_safety_attestation_write'/i);
  assert.doesNotMatch(n2, /current_setting\s*\(\s*'zync\.allow_safety_attestation_write'/i);
  assert.doesNotMatch(n2, /restrictive_targets_rd_approved\s*=\s*true/);
  assert.match(n2, /revoke all on table public\.nutrition_safety_write_tickets from public, anon, authenticated/);
  const n3 = readFileSync(
    path.join(root, "supabase/migrations/20261224050300_nutrition_n3_food_intelligence.sql"),
    "utf8",
  );
  assert.match(n3, /NOT APPLIED LIVE/);
  assert.match(n3, /security definer\s+set search_path = ''/);
  assert.match(n3, /pg_catalog\.sha256/);
  assert.doesNotMatch(n3, /\bdigest\s*\(/);
  assert.doesNotMatch(n3, /restrictive_targets_rd_approved\s*=\s*true/);
  assert.match(n3, /restrictive_targets_rd_approved = false/);
  assert.match(n3, /403 icbf_unauthorized/);
  assert.match(n3, /nutrition_icbf_authorized/);
  assert.match(n3, /select false/);
  assert.match(n3, /repeat_meal_memory/);
  assert.match(n3, /revoke all on function public\.repeat_meal_memory\(jsonb\) from public, anon/);
  assert.match(n3, /grant execute on function public\.repeat_meal_memory\(jsonb\) to authenticated, service_role/);
  assert.match(
    n3,
    /revoke all on function public\.nutrition_ingest_catalog_item\(jsonb\) from public, anon, authenticated/,
  );
  assert.match(n3, /grant execute on function public\.nutrition_ingest_catalog_item\(jsonb\) to postgres, service_role/);
  assert.match(n3, /current_setting\('role', true\)/);
  assert.doesNotMatch(n3, /if current_user in \('authenticated', 'anon'\)/);
  assert.match(n3, /400 photo_bytes_forbidden/);
  assert.match(n3, /400 invalid_license_tag/);
  assert.match(n3, /nutrition_assert_no_photo_bytes/);
  assert.doesNotMatch(n3, /icbf_tcac_2018['"]?\s*,\s*true/);
  const n4 = readFileSync(
    path.join(root, "supabase/migrations/20261224050400_nutrition_n4_hardening.sql"),
    "utf8",
  );
  assert.match(n4, /NOT APPLIED LIVE/);
  assert.match(n4, /nutrition_compact_provenance/);
  assert.match(n4, /nutrition_strip_format_chars/);
  assert.match(n4, /normalize\(coalesce\(p_text, ''\), NFKC\)/);
  assert.match(n4, /tabladecomposicion/);
  assert.match(n4, /nutrition_flatten_jsonb_text/);
  assert.match(n4, /nutrition_assert_untrusted_json/);
  assert.match(n4, /set search_path = ''/);
  assert.match(n4, /revoke all on function public\.nutrition_compact_provenance\(text\) from public, anon/);
  assert.doesNotMatch(n4, /restrictive_targets_rd_approved\s*=\s*true/);
  assert.doesNotMatch(n4, /icbf_tcac_2018['"]?\s*,\s*true/);
  assert.match(n1, /invalid_target_source/);
  assert.match(n1, /before insert or update on public\.users/i);
  const rollback = readFileSync(
    path.join(root, "supabase/rollbacks/20261224042630_sec_p0_privilege_remediation_rollback.sql"),
    "utf8",
  );
  assert.doesNotMatch(
    rollback,
    /alter default privileges\s+grant all on tables to anon, authenticated/,
  );
  assert.match(rollback, /alter default privileges in schema public\s+grant all on tables to anon, authenticated/);
});

test("app backends do not write premium entitlements from the client", () => {
  const mock = readFileSync(path.join(root, "src/services/mockBackend.ts"), "utf8");
  const live = readFileSync(path.join(root, "src/services/supabaseBackend.ts"), "utf8");
  const sub = readFileSync(path.join(root, "src/lib/subscription/index.tsx"), "utf8");
  for (const source of [mock, live]) {
    assert.doesNotMatch(source, /premium_entitlements/);
    assert.doesNotMatch(source, /user_ai_state/);
    assert.doesNotMatch(source, /revenuecat_events/);
  }
  assert.doesNotMatch(sub, /user_metadata/);
  assert.match(sub, /fallbackPremium = !isEnabled && isMock/);
});
