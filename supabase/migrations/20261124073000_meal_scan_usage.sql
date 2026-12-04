-- Prepared: meal-photo calorie estimate limits.
--
-- NOT APPLIED LIVE. Apply before deploying the zync-ai version with the
-- "mealPhoto" action; until then that action answers 503 (missing RPC) and
-- nothing is charged. Written only by zync-ai (service_role). No client access.
--
-- Limits (keep in lockstep with src/lib/fuel/mealScan.ts):
--   Premium only: 3 scans per UTC day. Free users get no scans.
-- Premium is checked by the Edge Function from public.premium_entitlements
-- BEFORE this is called (free users never reach it); clients cannot call
-- these functions.

create table if not exists public.meal_scan_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  scans integer not null default 0 check (scans >= 0),
  primary key (user_id, day)
);

alter table public.meal_scan_usage enable row level security;
-- No policies: anon/authenticated get nothing. service_role bypasses RLS.
revoke all on table public.meal_scan_usage from public, anon, authenticated;
grant all on table public.meal_scan_usage to postgres, service_role;

-- Count one scan. Returns scans remaining after this one, or NULL at the cap.
create or replace function public.consume_meal_scan(p_user_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'utc')::date;
  v_limit constant integer := 3;
  v_used integer;
begin
  if p_user_id is null then
    raise exception 'user required';
  end if;

  -- Serialize per user so parallel requests can't both pass the cap.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('meal_scan:' || p_user_id::text, 0));

  select coalesce(u.scans, 0) into v_used
  from public.meal_scan_usage u
  where u.user_id = p_user_id and u.day = v_today;
  v_used := coalesce(v_used, 0);

  if v_used >= v_limit then
    return null;
  end if;

  insert into public.meal_scan_usage (user_id, day, scans)
  values (p_user_id, v_today, 1)
  on conflict (user_id, day)
  do update set scans = public.meal_scan_usage.scans + 1;

  return v_limit - v_used - 1;
end;
$$;

-- Give a scan back when the model call fails after it was counted.
create or replace function public.release_meal_scan(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.meal_scan_usage
  set scans = scans - 1
  where user_id = p_user_id
    and day = (now() at time zone 'utc')::date
    and scans > 0;
end;
$$;

revoke all on function public.consume_meal_scan(uuid) from public, anon, authenticated;
revoke all on function public.release_meal_scan(uuid) from public, anon, authenticated;
grant execute on function public.consume_meal_scan(uuid) to postgres, service_role;
grant execute on function public.release_meal_scan(uuid) to postgres, service_role;
