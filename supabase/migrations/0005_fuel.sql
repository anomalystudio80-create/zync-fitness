-- Training-aware food log. Targets stay off until the athlete saves a custom
-- row; a missing row means the app recomputes from the profile.
-- Apply after 0001–0004.

create table if not exists public.fuel_targets (
  user_id uuid primary key references public.users (id) on delete cascade,
  calories integer not null check (calories >= 0),
  protein_g integer not null check (protein_g >= 0),
  carbs_g integer not null check (carbs_g >= 0),
  fat_g integer not null check (fat_g >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.fuel_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  date date not null,
  slot text not null check (
    slot in ('breakfast', 'lunch', 'dinner', 'snack', 'pre_workout', 'post_workout')
  ),
  name text not null,
  calories integer not null check (calories >= 0),
  protein_g integer not null default 0 check (protein_g >= 0),
  carbs_g integer not null default 0 check (carbs_g >= 0),
  fat_g integer not null default 0 check (fat_g >= 0),
  grams integer check (grams is null or grams >= 0),
  source text not null default 'text' check (source in ('text', 'template', 'manual')),
  created_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists fuel_entries_user_date_idx
  on public.fuel_entries (user_id, date);

alter table public.fuel_targets enable row level security;
alter table public.fuel_entries enable row level security;

drop policy if exists "users manage own fuel target" on public.fuel_targets;
create policy "users manage own fuel target"
  on public.fuel_targets for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "users manage own fuel entries" on public.fuel_entries;
create policy "users manage own fuel entries"
  on public.fuel_entries for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
