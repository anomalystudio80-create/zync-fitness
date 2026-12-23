-- SEC-P0 rollback (reversible grants only — zero table/column/data drops).
--
-- Restores the SAFE authenticated CRUD that P0 re-granted so shipped
-- 1.1.0 / 1.2.1 / 1.2.2 clients keep working. Intentionally does NOT
-- restore TRUNCATE, REFERENCES, TRIGGER, MAINTAIN, or any anon access
-- (ZYNC-DB-SEC-REM-V1 §7 N-6).
--
-- Default-privilege reversals restore pre-P0 owner defaults for the
-- current-user role so a subsequent re-apply of SEC-P0 is a clean cycle.
-- They do NOT re-grant anon ALL on existing tables.
--
-- NOT APPLIED LIVE.

begin;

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

grant execute on function public.record_streak_checkin(uuid, date) to authenticated, service_role;
grant execute on function public.target_muscles_are_valid(text[]) to authenticated, service_role;
grant execute on function public.touch_muscle_state() to authenticated, service_role;

-- Restore owner default ACLs to the pre-P0 shape (anon/authenticated ALL on
-- new tables, EXECUTE on new functions, rwU on new sequences) so re-applying
-- SEC-P0 has something to revoke. Does not grant anon on existing tables.
alter default privileges
  grant execute on functions to public, anon, authenticated;
alter default privileges
  grant all on tables to anon, authenticated;
alter default privileges
  grant all on sequences to anon, authenticated;

alter default privileges in schema public
  grant execute on functions to public, anon, authenticated;
alter default privileges in schema public
  grant all on tables to anon, authenticated;
alter default privileges in schema public
  grant all on sequences to anon, authenticated;

do $$
begin
  if current_user = 'postgres' or pg_has_role(current_user, 'postgres', 'MEMBER') then
    execute 'alter default privileges for role postgres grant execute on functions to public, anon, authenticated';
    execute 'alter default privileges for role postgres grant all on tables to anon, authenticated';
    execute 'alter default privileges for role postgres grant all on sequences to anon, authenticated';
    execute 'alter default privileges for role postgres in schema public grant execute on functions to public, anon, authenticated';
    execute 'alter default privileges for role postgres in schema public grant all on tables to anon, authenticated';
    execute 'alter default privileges for role postgres in schema public grant all on sequences to anon, authenticated';
  end if;
end
$$;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'supabase_admin')
     and pg_has_role(current_user, 'supabase_admin', 'MEMBER') then
    execute 'alter default privileges for role supabase_admin grant execute on functions to public, anon, authenticated';
    execute 'alter default privileges for role supabase_admin grant all on tables to anon, authenticated';
    execute 'alter default privileges for role supabase_admin grant all on sequences to anon, authenticated';
    execute 'alter default privileges for role supabase_admin in schema public grant execute on functions to public, anon, authenticated';
    execute 'alter default privileges for role supabase_admin in schema public grant all on tables to anon, authenticated';
    execute 'alter default privileges for role supabase_admin in schema public grant all on sequences to anon, authenticated';
  else
    raise notice 'SEC-P0 rollback: skipping FOR ROLE supabase_admin because % is not a member', current_user;
  end if;
end
$$;

commit;
