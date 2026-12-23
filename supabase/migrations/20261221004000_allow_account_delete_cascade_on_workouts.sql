-- Allow account-deletion CASCADE on Completed / locked workouts.
--
-- NOT APPLIED LIVE. Local file only until someone pushes this migration.
-- Do NOT apply this against the live Supabase project from this PR.
--
-- Why: public.workouts.user_id references public.users(id) ON DELETE CASCADE.
-- The live workouts_touch_lock BEFORE DELETE trigger (20261221003000) raises
-- AS-64 on any DELETE of a Completed/locked workout. The delete-account Edge
-- Function calls auth.admin.deleteUser, which cascades auth.users →
-- public.users → public.workouts and then fails for anyone with a Completed
-- session.
--
-- This keeps RF-2 / AS-64 for direct authenticated/anon DELETEs of
-- Completed/locked workouts, and allows the row to go away when:
--   - the parent public.users row is already gone (FK cascade), or
--   - the deleting role is postgres / service_role (Edge Function / superuser).
--
-- Depends on: 20261221003000_harden_workout_lock_and_unilateral_sets.sql

-- NOT APPLIED LIVE

create or replace function public.touch_workout_lock()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_role text := current_setting('role', true);
  v_user text := current_user;
begin
  if tg_op = 'DELETE' then
    -- Account deletion: parent public.users row is already removed by CASCADE.
    if not exists (select 1 from public.users where id = old.user_id) then
      return old;
    end if;

    -- Privileged cascade from the delete-account Edge Function / superuser.
    if v_user in ('postgres', 'service_role', 'supabase_admin', 'supabase_auth_admin')
       or v_role in ('service_role', 'postgres') then
      return old;
    end if;

    if old.status = 'Completed' or old.locked_at is not null then
      raise exception 'AS-64: completed workouts cannot be modified or deleted'
        using errcode = 'P0001';
    end if;
    return old;
  end if;

  if tg_op = 'INSERT' then
    if new.status = 'Completed' then
      new.locked_at := coalesce(new.locked_at, now());
    end if;
    return new;
  end if;

  -- UPDATE: stamp lock on the first transition into Completed.
  if new.status = 'Completed' and old.status is distinct from 'Completed' then
    new.locked_at := coalesce(new.locked_at, now());
  end if;

  if old.status = 'Completed' or old.locked_at is not null then
    if new.status is distinct from 'Completed' then
      raise exception 'AS-64: completed workouts cannot be modified or deleted'
        using errcode = 'P0001';
    end if;
    if new.locked_at is distinct from old.locked_at then
      raise exception 'AS-64: completed workouts cannot be modified or deleted'
        using errcode = 'P0001';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists workouts_touch_lock on public.workouts;
create trigger workouts_touch_lock
  before insert or update or delete on public.workouts
  for each row execute function public.touch_workout_lock();

revoke execute on function public.touch_workout_lock() from public, anon, authenticated;

comment on function public.touch_workout_lock() is
  'RF-2 / AS-64: stamp locked_at on Completed; refuse status unlock, locked_at edits, and authenticated/anon DELETE of a Completed/locked workout. Account-deletion cascade (missing parent public.users, or postgres/service_role) is allowed.';
