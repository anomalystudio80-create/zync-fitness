-- One free meal-photo scan per non-Premium account (approved 2026-11-29).
--
-- Written only by zync-ai (service_role) through the SECURITY DEFINER
-- functions below. No client access: RLS on, no policies, grants revoked.
-- Premium scans are untouched (meal_scan_usage / consume_meal_scan).

create table if not exists public.meal_scan_free (
  user_id uuid primary key references auth.users (id) on delete cascade,
  used_at timestamptz not null default now()
);

alter table public.meal_scan_free enable row level security;
-- No policies: anon/authenticated get nothing. service_role bypasses RLS.
revoke all on table public.meal_scan_free from public, anon, authenticated;
grant all on table public.meal_scan_free to postgres, service_role;

-- Take the free scan. True only for the one call that inserted the row; the
-- primary key makes concurrent calls serialize, so only one can win.
create or replace function public.consume_free_meal_scan(p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inserted integer;
begin
  if p_user_id is null then
    raise exception 'user required';
  end if;

  insert into public.meal_scan_free (user_id)
  values (p_user_id)
  on conflict (user_id) do nothing;

  get diagnostics v_inserted = row_count;
  return v_inserted = 1;
end;
$$;

-- Give the free scan back when the model call fails (or finds no food).
create or replace function public.release_free_meal_scan(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.meal_scan_free where user_id = p_user_id;
end;
$$;

revoke all on function public.consume_free_meal_scan(uuid) from public, anon, authenticated;
revoke all on function public.release_free_meal_scan(uuid) from public, anon, authenticated;
grant execute on function public.consume_free_meal_scan(uuid) to postgres, service_role;
grant execute on function public.release_free_meal_scan(uuid) to postgres, service_role;
