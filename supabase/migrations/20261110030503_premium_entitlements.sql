-- Prepared: server-side Premium entitlements + AI allowance.
--
-- NOT APPLIED LIVE. Do not db push / apply_migration until RevenueCat webhooks
-- and PREMIUM_ENFORCEMENT are configured. Until then, Edge Functions keep the
-- existing 60 AI calls/day for every authenticated user.
--
-- Client isPremium / user_metadata must not grant access. Only this table
-- (written by the service-role webhook) plus expiry is authoritative.

create table if not exists public.premium_entitlements (
  user_id uuid primary key references auth.users (id) on delete cascade,
  is_premium boolean not null default false,
  expires_at timestamptz,
  product_id text,
  store text,
  app_user_id text not null,
  original_app_user_id text,
  last_event_id text,
  last_event_at timestamptz,
  updated_at timestamptz not null default now()
);

create index if not exists premium_entitlements_app_user_id_idx
  on public.premium_entitlements (app_user_id);

create table if not exists public.revenuecat_events (
  event_id text primary key,
  app_user_id text,
  event_type text not null,
  event_timestamp_ms bigint,
  processed_at timestamptz not null default now(),
  skipped boolean not null default false,
  skip_reason text
);

create table if not exists public.user_ai_state (
  user_id uuid primary key references auth.users (id) on delete cascade,
  first_protocol_at timestamptz,
  lifetime_coach_calls integer not null default 0
    check (lifetime_coach_calls >= 0)
);

alter table public.premium_entitlements enable row level security;
alter table public.revenuecat_events enable row level security;
alter table public.user_ai_state enable row level security;

-- No policies for anon/authenticated: clients cannot read or write these.
-- service_role bypasses RLS.

revoke all on table public.premium_entitlements from public, anon, authenticated;
revoke all on table public.revenuecat_events from public, anon, authenticated;
revoke all on table public.user_ai_state from public, anon, authenticated;

grant all on table public.premium_entitlements to postgres, service_role;
grant all on table public.revenuecat_events to postgres, service_role;
grant all on table public.user_ai_state to postgres, service_role;

-- Race-safe free Coach increment. Lost races return NULL (already at cap).
create or replace function public.consume_free_coach_call(p_user_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_calls integer;
begin
  if p_user_id is null then
    raise exception 'user required';
  end if;

  insert into public.user_ai_state (user_id, lifetime_coach_calls)
  values (p_user_id, 0)
  on conflict (user_id) do nothing;

  update public.user_ai_state
  set lifetime_coach_calls = lifetime_coach_calls + 1
  where user_id = p_user_id
    and lifetime_coach_calls < 3
  returning lifetime_coach_calls into v_calls;

  return v_calls;
end;
$$;

revoke all on function public.consume_free_coach_call(uuid) from public, anon, authenticated;
grant execute on function public.consume_free_coach_call(uuid) to postgres, service_role;

-- First protocol writer wins. NULL means another request already marked it.
create or replace function public.mark_first_protocol(p_user_id uuid)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_at timestamptz;
begin
  if p_user_id is null then
    raise exception 'user required';
  end if;

  insert into public.user_ai_state (user_id)
  values (p_user_id)
  on conflict (user_id) do nothing;

  update public.user_ai_state
  set first_protocol_at = now()
  where user_id = p_user_id
    and first_protocol_at is null
  returning first_protocol_at into v_at;

  return v_at;
end;
$$;

revoke all on function public.mark_first_protocol(uuid) from public, anon, authenticated;
grant execute on function public.mark_first_protocol(uuid) to postgres, service_role;
