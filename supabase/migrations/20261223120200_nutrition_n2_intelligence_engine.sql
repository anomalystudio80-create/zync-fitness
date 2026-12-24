-- Phase N2: Nutrition Intelligence engine + NB-6 / SECURITY DEFINER hardening.
--
-- NOT APPLIED LIVE. Isolated / non-production only.
-- Does NOT apply SEC-P0 or Phase N1 to production.
-- Does NOT enable restrictive_targets_rd_approved (must remain false).
-- Does NOT enable adaptive TDEE, autonomous calorie prescriptions, or
-- unapproved restrictive nutrition recommendations (NPD-1 / F-4).
--
-- NB-6: replace spoofable GUC zync.allow_safety_attestation_write with a
-- non-spoofable authorization path. The trigger allows safety-column writes
-- only when current_user is the owner of public.set_nutrition_safety_attestation
-- and is neither authenticated nor anon. set_config cannot forge current_user.
--
-- SECURITY DEFINER Nutrition RPCs and INVOKER helpers: SET search_path = ''
-- (empty). Call sites use public.* / auth.* qualification; pg_catalog
-- builtins remain visible. Payload hashes use pg_catalog.sha256 and do not
-- call pgcrypto (hosted Supabase keeps that extension in schema extensions).

-- NOT APPLIED LIVE

begin;

-- ---------------------------------------------------------------------------
-- 0. Pin: restrictive targets stay off
-- ---------------------------------------------------------------------------
update public.nutrition_rule_sets
   set restrictive_targets_rd_approved = false
 where version = 'nutrition-rules-1.1.0'
   and restrictive_targets_rd_approved is distinct from false;

-- ---------------------------------------------------------------------------
-- 1. NB-6 — non-spoofable safety attestation authorization
-- ---------------------------------------------------------------------------
-- Definer-owned ticket table. authenticated / anon have zero DML (and no
-- INSERT). Even if a client spoofs any custom GUC, they cannot mint a ticket.
create table if not exists public.nutrition_safety_write_tickets (
  user_id uuid primary key,
  minted_at timestamptz not null default clock_timestamp()
);

alter table public.nutrition_safety_write_tickets enable row level security;
revoke all on table public.nutrition_safety_write_tickets from public, anon, authenticated;
-- Owner (migrator / postgres) retains full access; no client grants.

comment on table public.nutrition_safety_write_tickets is
  'NB-6: ephemeral SECURITY DEFINER write tickets. authenticated has zero access. GUCs are not authorization.';

create or replace function public.nutrition_safety_writer_is_authorized()
returns boolean
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_owner name;
  v_role name := current_user;
begin
  -- Custom GUCs are ignored on purpose (NB-6). set_config is not authorization.
  select pg_catalog.pg_get_userbyid(p.proowner)
    into v_owner
  from pg_catalog.pg_proc p
  join pg_catalog.pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'set_nutrition_safety_attestation'
  order by p.oid
  limit 1;

  if v_role in ('authenticated', 'anon') then
    return false;
  end if;
  if v_owner is null then
    return false;
  end if;
  return v_role is not distinct from v_owner;
end;
$$;

revoke all on function public.nutrition_safety_writer_is_authorized() from public, anon;
grant execute on function public.nutrition_safety_writer_is_authorized() to authenticated, postgres, service_role;

create or replace function public.protect_nutrition_safety_columns()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_authorized boolean := public.nutrition_safety_writer_is_authorized();
  v_ticket boolean := false;
begin
  -- Ticket is readable only by the table owner. authenticated SELECT is revoked,
  -- so a direct client UPDATE never sees a ticket (permission denied → false via
  -- a SECURITY DEFINER probe below is unnecessary: we check current_user first).
  if v_authorized then
    select exists (
      select 1
        from public.nutrition_safety_write_tickets t
       where t.user_id = new.id
    ) into v_ticket;
  end if;

  if tg_op = 'INSERT' then
    if new.nutrition_restrictive_ineligible is distinct from true
       or new.nutrition_safety_attested_at is not null then
      if not (v_authorized and v_ticket) then
        raise exception 'nutrition_restrictive_ineligible can only be updated via set_nutrition_safety_attestation'
          using errcode = '42501';
      end if;
    end if;
    return new;
  end if;

  if new.nutrition_restrictive_ineligible is not distinct from old.nutrition_restrictive_ineligible
     and new.nutrition_safety_attested_at is not distinct from old.nutrition_safety_attested_at then
    return new;
  end if;

  if not (v_authorized and v_ticket) then
    raise exception 'nutrition_restrictive_ineligible can only be updated via set_nutrition_safety_attestation'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists users_protect_nutrition_safety on public.users;
create trigger users_protect_nutrition_safety
  before insert or update on public.users
  for each row execute function public.protect_nutrition_safety_columns();

revoke all on function public.protect_nutrition_safety_columns() from public, anon;
grant execute on function public.protect_nutrition_safety_columns() to authenticated, postgres, service_role;

create or replace function public.set_nutrition_safety_attestation(
  p_ineligible boolean,
  p_attestation text default 'explicit'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.nutrition_require_uid();
  v_flag boolean;
  v_at timestamptz := pg_catalog.timezone('utc', pg_catalog.now());
begin
  -- Fail-safe: skip / prefer-not-to-answer / any checked item => ineligible true.
  if p_attestation in ('prefer_not_to_answer', 'skipped', 'checked_item') then
    v_flag := true;
  else
    v_flag := coalesce(p_ineligible, true);
  end if;

  -- Non-spoofable gate: mint a definer-owned ticket, then UPDATE. GUCs unused.
  insert into public.nutrition_safety_write_tickets (user_id, minted_at)
  values (v_uid, pg_catalog.clock_timestamp())
  on conflict (user_id) do update
    set minted_at = pg_catalog.clock_timestamp();

  update public.users
     set nutrition_restrictive_ineligible = v_flag,
         nutrition_safety_attested_at = v_at
   where id = v_uid;

  delete from public.nutrition_safety_write_tickets where user_id = v_uid;

  return pg_catalog.jsonb_build_object(
    'nutrition_restrictive_ineligible', v_flag,
    'nutrition_safety_attested_at', v_at
  );
end;
$$;

revoke all on function public.set_nutrition_safety_attestation(boolean, text) from public, anon;
grant execute on function public.set_nutrition_safety_attestation(boolean, text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Empty search_path on Nutrition SECURITY DEFINER RPCs and INVOKER helpers
-- ---------------------------------------------------------------------------
do $$
declare
  r record;
begin
  for r in
    select p.oid::regprocedure as sig
      from pg_catalog.pg_proc p
      join pg_catalog.pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in (
         'log_meal_event',
         'correct_meal_event',
         'void_meal_event',
         'restore_meal_event',
         'set_nutrition_target',
         'log_bodyweight',
         'mark_day_nutrition_status',
         'upsert_meal_memory',
         'archive_meal_memory',
         'upsert_insight_acknowledgement',
         'set_nutrition_safety_attestation',
         'nutrition_ledger_immutable',
         'protect_nutrition_safety_columns',
         'nutrition_maintenance_ref_kcal',
         'guard_legacy_fuel_targets',
         'nutrition_require_uid',
         'nutrition_payload_hash',
         'nutrition_next_seq',
         'nutrition_validate_timezone',
         'nutrition_validate_local_date',
         'nutrition_derive_item',
         'nutrition_derive_items',
         'nutrition_latest_meal',
         'nutrition_invalidate_affirmed_day',
         'nutrition_day_has_blocking_quality',
         'nutrition_safety_writer_is_authorized'
       )
  loop
    execute format('alter function %s set search_path = ''''', r.sig);
  end loop;
end
$$;

-- Helpers invoked by DEFINER RPCs: empty search_path + fully qualified refs.
create or replace function public.nutrition_require_uid()
returns uuid
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'unauthenticated' using errcode = '42501';
  end if;
  return v_uid;
end;
$$;

create or replace function public.nutrition_payload_hash(p jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select pg_catalog.encode(
    pg_catalog.sha256(pg_catalog.convert_to(coalesce(p, '{}'::jsonb)::text, 'UTF8')),
    'hex'
  );
$$;

-- Documented heuristic weights (NAS-07) — unvalidated internal heuristics,
-- not empirically calibrated variance estimators.
comment on function public.set_nutrition_safety_attestation(boolean, text) is
  'NB-6: mints a definer-owned ticket then writes users safety columns. GUCs are not consulted.';

comment on function public.protect_nutrition_safety_columns() is
  'NB-6: allows safety-column mutation only for the SECURITY DEFINER owner holding a write ticket. set_config of zync.* is ignored.';

-- No PUBLIC / anon EXECUTE on Nutrition DEFINER RPCs (re-assert).
revoke all on function public.log_meal_event(jsonb) from public, anon;
revoke all on function public.correct_meal_event(jsonb) from public, anon;
revoke all on function public.void_meal_event(uuid, integer, text, text) from public, anon;
revoke all on function public.restore_meal_event(uuid, integer, text, text) from public, anon;
revoke all on function public.set_nutrition_target(jsonb) from public, anon;
revoke all on function public.log_bodyweight(date, text, numeric, text) from public, anon;
revoke all on function public.mark_day_nutrition_status(date, text, text) from public, anon;
revoke all on function public.upsert_meal_memory(jsonb) from public, anon;
revoke all on function public.archive_meal_memory(uuid) from public, anon;
revoke all on function public.upsert_insight_acknowledgement(text, text, text, timestamptz) from public, anon;
revoke all on function public.set_nutrition_safety_attestation(boolean, text) from public, anon;
revoke all on function public.nutrition_require_uid() from public, anon;
revoke all on function public.nutrition_payload_hash(jsonb) from public, anon;
grant execute on function public.nutrition_require_uid() to postgres, service_role, authenticated;
grant execute on function public.nutrition_payload_hash(jsonb) to postgres, service_role, authenticated;

grant execute on function public.log_meal_event(jsonb) to authenticated, service_role;
grant execute on function public.correct_meal_event(jsonb) to authenticated, service_role;
grant execute on function public.void_meal_event(uuid, integer, text, text) to authenticated, service_role;
grant execute on function public.restore_meal_event(uuid, integer, text, text) to authenticated, service_role;
grant execute on function public.set_nutrition_target(jsonb) to authenticated, service_role;
grant execute on function public.log_bodyweight(date, text, numeric, text) to authenticated, service_role;
grant execute on function public.mark_day_nutrition_status(date, text, text) to authenticated, service_role;
grant execute on function public.upsert_meal_memory(jsonb) to authenticated, service_role;
grant execute on function public.archive_meal_memory(uuid) to authenticated, service_role;
grant execute on function public.upsert_insight_acknowledgement(text, text, text, timestamptz) to authenticated, service_role;
grant execute on function public.set_nutrition_safety_attestation(boolean, text) to authenticated, service_role;

commit;
