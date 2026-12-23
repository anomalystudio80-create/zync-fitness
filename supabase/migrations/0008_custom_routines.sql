-- Custom routines (Premium) — NOT APPLIED LIVE.
-- Zync v1 stores routines on-device (AsyncStorage `zync.routines.v1.<userId>`).
-- Apply this migration only when syncing routines to Supabase is approved.
-- RLS: each user only sees / mutates their own rows.

create table if not exists public.custom_routines (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  split_kind text not null,
  source text not null check (source in ('template', 'custom')),
  days jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.custom_routine_prefs (
  user_id uuid primary key references auth.users (id) on delete cascade,
  active_routine_id uuid references public.custom_routines (id) on delete set null,
  updated_at timestamptz not null default now()
);

create index if not exists custom_routines_user_id_idx on public.custom_routines (user_id);

alter table public.custom_routines enable row level security;
alter table public.custom_routine_prefs enable row level security;

create policy "custom_routines_select_own"
  on public.custom_routines for select
  using (auth.uid() = user_id);

create policy "custom_routines_insert_own"
  on public.custom_routines for insert
  with check (auth.uid() = user_id);

create policy "custom_routines_update_own"
  on public.custom_routines for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "custom_routines_delete_own"
  on public.custom_routines for delete
  using (auth.uid() = user_id);

create policy "custom_routine_prefs_select_own"
  on public.custom_routine_prefs for select
  using (auth.uid() = user_id);

create policy "custom_routine_prefs_upsert_own"
  on public.custom_routine_prefs for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

comment on table public.custom_routines is
  'Premium custom routines. Client v1 uses AsyncStorage; sync shape mirrors RoutinesState.';
