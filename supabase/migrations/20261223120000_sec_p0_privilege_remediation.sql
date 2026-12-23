-- SEC-P0 privilege remediation (ZYNC-DB-SEC-REM-V1, Option S-1).
--
-- NOT APPLIED LIVE. Isolated / non-production only until Pedro authorizes
-- production execution. Do NOT run against angzflgdzakdhjmvhqoo from this
-- file without that authorization.
--
-- Closes SEC-01..SEC-05 privilege findings on the 9 live public relations
-- that currently grant anon ALL (incl. TRUNCATE / REFERENCES / TRIGGER /
-- MAINTAIN) and on default ACLs / function EXECUTE.
--
-- Postgres subtleties encoded here (SEC-01):
--   1. Schema-specific ALTER DEFAULT PRIVILEGES IN SCHEMA public cannot
--      strip the built-in GLOBAL default that grants PUBLIC EXECUTE on new
--      functions. We revoke globally (no IN SCHEMA) AND in public.
--   2. On Supabase, postgres is not a superuser and is not a member of
--      supabase_admin, so bare ALTER DEFAULT PRIVILEGES FOR ROLE
--      supabase_admin errors. That block is guarded.
--
-- Current-user default-privilege statements apply to the owner role the
-- migration runs as (postgres on Supabase). All public relations/functions
-- are owned by postgres.

-- NOT APPLIED LIVE

begin;

-- ---------------------------------------------------------------------------
-- 1. Strip ALL privileges (incl. TRUNCATE, REFERENCES, TRIGGER, MAINTAIN)
--    from PUBLIC and anon on every affected live public relation.
-- ---------------------------------------------------------------------------
revoke all
  on table public.fuel_entries, public.fuel_targets, public.users,
           public.messages, public.muscle_states, public.sleep_checks,
           public.workouts, public.workout_exercises, public.workout_sets
  from public, anon;

-- Explicit confirm already-hardened ledger tables carry no anon/PUBLIC grants.
revoke all
  on table public.nutrition_ledger_events, public.bodyweight_logs
  from public, anon;

-- ---------------------------------------------------------------------------
-- 2. Strip ALL from authenticated, then re-grant ONLY the CRUD shipped
--    clients use. REVOKE ALL (not just TRUNCATE/REFERENCES/TRIGGER) also
--    removes MAINTAIN.
-- ---------------------------------------------------------------------------
revoke all
  on table public.fuel_entries, public.fuel_targets, public.users,
           public.messages, public.muscle_states, public.sleep_checks,
           public.workouts, public.workout_exercises, public.workout_sets
  from authenticated;

grant select, insert, update, delete
  on table public.fuel_entries, public.fuel_targets, public.users,
           public.muscle_states, public.sleep_checks,
           public.workouts, public.workout_exercises
  to authenticated;

grant select, insert, delete
  on table public.messages
  to authenticated;

grant select, insert
  on table public.workout_sets
  to authenticated;

grant select
  on table public.nutrition_ledger_events, public.bodyweight_logs
  to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Function EXECUTE hygiene. Trigger/check helpers keep EXECUTE for
--    authenticated because shipped clients fire them via DML.
-- ---------------------------------------------------------------------------
revoke all on function public.record_streak_checkin(uuid, date) from public, anon;
grant execute on function public.record_streak_checkin(uuid, date) to authenticated, service_role;

revoke all on function public.target_muscles_are_valid(text[]) from public, anon;
grant execute on function public.target_muscles_are_valid(text[]) to authenticated, service_role;

revoke all on function public.touch_muscle_state() from public, anon;
grant execute on function public.touch_muscle_state() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. Default privileges — GLOBAL first (SEC-01.1), then schema public.
--    ALTER DEFAULT PRIVILEGES without FOR ROLE binds CURRENT_USER (postgres
--    on Supabase). This is what actually strips built-in PUBLIC EXECUTE.
-- ---------------------------------------------------------------------------
alter default privileges
  revoke execute on functions from public, anon;
alter default privileges
  revoke all on tables from public, anon, authenticated;
alter default privileges
  revoke all on sequences from public, anon, authenticated;

alter default privileges in schema public
  revoke execute on functions from public, anon;
alter default privileges in schema public
  revoke all on tables from public, anon, authenticated;
alter default privileges in schema public
  revoke all on sequences from public, anon, authenticated;

-- Explicit FOR ROLE postgres when we are postgres (live) or a member.
-- Harmless duplicate of the current-user statements on Supabase.
do $$
begin
  if current_user = 'postgres' or pg_has_role(current_user, 'postgres', 'MEMBER') then
    execute 'alter default privileges for role postgres revoke execute on functions from public, anon';
    execute 'alter default privileges for role postgres revoke all on tables from public, anon, authenticated';
    execute 'alter default privileges for role postgres revoke all on sequences from public, anon, authenticated';
    execute 'alter default privileges for role postgres in schema public revoke execute on functions from public, anon';
    execute 'alter default privileges for role postgres in schema public revoke all on tables from public, anon, authenticated';
    execute 'alter default privileges for role postgres in schema public revoke all on sequences from public, anon, authenticated';
  end if;
end
$$;

-- FOR ROLE supabase_admin is skipped unless we are a member. Live postgres
-- is not a member; all public objects are owned by postgres so the skip is
-- correct. Running this as postgres must not error.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'supabase_admin')
     and pg_has_role(current_user, 'supabase_admin', 'MEMBER') then
    execute 'alter default privileges for role supabase_admin revoke execute on functions from public, anon';
    execute 'alter default privileges for role supabase_admin revoke all on tables from public, anon, authenticated';
    execute 'alter default privileges for role supabase_admin revoke all on sequences from public, anon, authenticated';
    execute 'alter default privileges for role supabase_admin in schema public revoke execute on functions from public, anon';
    execute 'alter default privileges for role supabase_admin in schema public revoke all on tables from public, anon, authenticated';
    execute 'alter default privileges for role supabase_admin in schema public revoke all on sequences from public, anon, authenticated';
    raise notice 'SEC-P0: applied ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin as %', current_user;
  else
    raise notice 'SEC-P0: skipping ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin because % is not a member of supabase_admin (all public tables/functions are owned by postgres)', current_user;
  end if;
end
$$;

commit;
