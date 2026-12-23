-- Isolated non-production bootstrap for SEC-P0 + Phase N1 tests.
-- Mimics live Supabase roles, auth.uid(), the 9 affected tables, ledger
-- tables, and pre-P0 grants / default ACLs. Never used against production.

create extension if not exists pgcrypto;

-- Roles (idempotent).
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin bypassrls;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'supabase_admin') then
    create role supabase_admin nologin;
  end if;
end
$$;

grant usage on schema public to anon, authenticated, service_role;

-- auth stub
create schema if not exists auth;
grant usage on schema auth to anon, authenticated, service_role;

create table if not exists auth.users (
  id uuid primary key,
  email text
);

create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;

grant usage on schema auth to public;
grant execute on function auth.uid() to public;

-- ---------------------------------------------------------------------------
-- Core tables (subset of live public schema needed by SEC-P0 / N1)
-- ---------------------------------------------------------------------------
create table if not exists public.users (
  id uuid primary key references auth.users (id) on delete cascade,
  objective text not null default 'General Health'
    check (objective in ('Hypertrophy', 'Strength', 'Marathon', 'Fat Loss', 'General Health')),
  weight_kg double precision check (weight_kg is null or weight_kg between 20 and 400),
  height_cm double precision check (height_cm is null or height_cm between 80 and 260),
  age integer check (age is null or age between 13 and 100),
  current_streak integer not null default 0 check (current_streak >= 0),
  last_streak_date date,
  created_at timestamptz not null default now(),
  display_name text,
  experience text not null default 'intermediate'
    check (experience in ('beginner', 'intermediate', 'advanced')),
  equipment text[] not null default array['full_gym', 'dumbbells', 'bodyweight']::text[],
  session_minutes integer not null default 45 check (session_minutes in (30, 45, 60)),
  biological_sex text check (biological_sex is null or biological_sex in ('male', 'female'))
);

create table if not exists public.muscle_states (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  muscle_group text not null,
  fatigue_level double precision not null default 0,
  growth_level double precision not null default 1.0,
  last_updated timestamptz not null default now(),
  unique (user_id, muscle_group)
);

create table if not exists public.workouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  type text not null default 'Workout',
  status text not null default 'Pending',
  date date not null default current_date,
  user_feedback text,
  created_at timestamptz not null default now(),
  locked_at timestamptz
);

create table if not exists public.workout_exercises (
  id uuid primary key default gen_random_uuid(),
  workout_id uuid not null references public.workouts (id) on delete cascade,
  exercise_name text not null,
  sets integer,
  reps integer,
  weight_used double precision,
  time_minutes integer,
  target_muscles text[] not null default '{}',
  position integer not null default 0
);

create or replace function public.target_muscles_are_valid(muscles text[])
returns boolean
language sql
immutable
as $$
  select coalesce(
    bool_and(muscle in (
      'chest', 'back', 'lats', 'shoulders', 'biceps', 'triceps',
      'forearms', 'core', 'glutes', 'quads', 'hamstrings', 'calves'
    )),
    true
  )
  from unnest(muscles) as muscle;
$$;

create or replace function public.touch_muscle_state()
returns trigger
language plpgsql
as $$
begin
  new.last_updated = now();
  return new;
end;
$$;

drop trigger if exists muscle_states_touch on public.muscle_states;
create trigger muscle_states_touch
  before update on public.muscle_states
  for each row execute function public.touch_muscle_state();

create or replace function public.record_streak_checkin(
  p_user_id uuid,
  p_date date default current_date
)
returns table (current_streak integer, last_streak_date date)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_last date;
  v_streak integer;
begin
  select u.last_streak_date, u.current_streak
    into v_last, v_streak
  from public.users u
  where u.id = p_user_id
  for update;
  if not found then
    raise exception 'No profile for user %', p_user_id;
  end if;
  if v_last is not null and p_date < v_last then
    return query select u.current_streak, u.last_streak_date from public.users u where u.id = p_user_id;
    return;
  end if;
  if v_last = p_date then
    null;
  elsif v_last = p_date - 1 then
    v_streak := v_streak + 1;
  else
    v_streak := 1;
  end if;
  update public.users
     set current_streak = v_streak, last_streak_date = p_date
   where id = p_user_id;
  return query select u.current_streak, u.last_streak_date from public.users u where u.id = p_user_id;
end;
$$;

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.users (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  created_at timestamptz not null default timezone('utc'::text, now())
);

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
  source text not null default 'text' check (source in ('text', 'template', 'manual', 'photo')),
  created_at timestamptz not null default timezone('utc'::text, now())
);

create table if not exists public.sleep_checks (
  user_id uuid not null references public.users (id) on delete cascade,
  date date not null,
  night text not null check (night in ('well', 'ok', 'rough')),
  updated_at timestamptz not null default timezone('utc'::text, now()),
  primary key (user_id, date)
);

create table if not exists public.workout_sets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  workout_id uuid not null references public.workouts (id) on delete cascade,
  workout_exercise_id uuid not null references public.workout_exercises (id) on delete cascade,
  set_index integer not null,
  reps integer,
  weight_kg double precision,
  created_at timestamptz not null default timezone('utc'::text, now())
);

create table if not exists public.nutrition_ledger_events (
  event_id uuid primary key,
  user_id uuid not null references public.users (id) on delete cascade,
  event_type text not null check (
    event_type in (
      'meal_logged', 'meal_corrected', 'meal_voided',
      'macro_target_set', 'weigh_in_logged'
    )
  ),
  recorded_at timestamptz not null,
  seq bigint not null check (seq > 0),
  idempotency_key text not null,
  local_date date not null,
  timezone text not null default 'America/Bogota',
  source text not null check (
    source in ('player_confirmed', 'coach', 'import', 'legacy', 'ai', 'system')
  ),
  nutrition_rule_set_version text,
  payload jsonb not null default '{}'::jsonb,
  constraint nutrition_ledger_events_idempotency_key unique (user_id, idempotency_key),
  constraint nutrition_ledger_events_order_key unique (user_id, recorded_at, seq)
);

create table if not exists public.bodyweight_logs (
  id uuid primary key,
  user_id uuid not null references public.users (id) on delete cascade,
  local_date date not null,
  timezone text not null default 'America/Bogota',
  weight_kg numeric(5, 2) not null check (weight_kg > 0),
  recorded_at timestamptz not null,
  ledger_event_id uuid references public.nutrition_ledger_events (event_id) on delete set null,
  constraint bodyweight_logs_user_date_key unique (user_id, local_date)
);

create table if not exists public.muscle_rule_sets (
  version text primary key,
  classification_version text not null,
  snapshot_schema_version integer not null,
  notes text,
  created_at timestamptz not null default timezone('utc'::text, now())
);

-- RLS
alter table public.users enable row level security;
alter table public.muscle_states enable row level security;
alter table public.workouts enable row level security;
alter table public.workout_exercises enable row level security;
alter table public.messages enable row level security;
alter table public.fuel_targets enable row level security;
alter table public.fuel_entries enable row level security;
alter table public.sleep_checks enable row level security;
alter table public.workout_sets enable row level security;
alter table public.nutrition_ledger_events enable row level security;
alter table public.bodyweight_logs enable row level security;
alter table public.muscle_rule_sets enable row level security;

drop policy if exists "users manage own profile" on public.users;
create policy "users manage own profile" on public.users for all to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

drop policy if exists "users manage own muscle states" on public.muscle_states;
create policy "users manage own muscle states" on public.muscle_states for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "users manage own workouts" on public.workouts;
create policy "users manage own workouts" on public.workouts for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "users manage own workout exercises" on public.workout_exercises;
create policy "users manage own workout exercises" on public.workout_exercises for all to authenticated
  using (exists (select 1 from public.workouts w where w.id = workout_exercises.workout_id and w.user_id = (select auth.uid())))
  with check (exists (select 1 from public.workouts w where w.id = workout_exercises.workout_id and w.user_id = (select auth.uid())));

drop policy if exists "Users can view their own messages" on public.messages;
create policy "Users can view their own messages" on public.messages for select to authenticated
  using ((select auth.uid()) = user_id);
drop policy if exists "Users can insert their own messages" on public.messages;
create policy "Users can insert their own messages" on public.messages for insert to authenticated
  with check ((select auth.uid()) = user_id);
drop policy if exists "Users can delete their own messages" on public.messages;
create policy "Users can delete their own messages" on public.messages for delete to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "users manage own fuel target" on public.fuel_targets;
create policy "users manage own fuel target" on public.fuel_targets for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "users manage own fuel entries" on public.fuel_entries;
create policy "users manage own fuel entries" on public.fuel_entries for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "users manage own sleep checks" on public.sleep_checks;
create policy "users manage own sleep checks" on public.sleep_checks for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "users manage own workout sets" on public.workout_sets;
create policy "users manage own workout sets" on public.workout_sets for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "users read own nutrition ledger events" on public.nutrition_ledger_events;
create policy "users read own nutrition ledger events" on public.nutrition_ledger_events for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "users read own bodyweight logs" on public.bodyweight_logs;
create policy "users read own bodyweight logs" on public.bodyweight_logs for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "users read muscle rule sets" on public.muscle_rule_sets;
create policy "users read muscle rule sets" on public.muscle_rule_sets for select to authenticated
  using (true);

-- Pre-P0 live-like grants (the insecure baseline P0 closes).
grant all on table
  public.fuel_entries, public.fuel_targets, public.users,
  public.messages, public.muscle_states, public.sleep_checks,
  public.workouts, public.workout_exercises
  to anon, authenticated, service_role;

grant select, insert, references, trigger, maintain
  on table public.workout_sets
  to anon, authenticated;

grant all on table public.workout_sets to service_role;

grant select on table public.nutrition_ledger_events, public.bodyweight_logs, public.muscle_rule_sets
  to authenticated;
grant all on table public.nutrition_ledger_events, public.bodyweight_logs, public.muscle_rule_sets
  to service_role;

grant execute on function public.record_streak_checkin(uuid, date) to public, anon, authenticated, service_role;
grant execute on function public.target_muscles_are_valid(text[]) to public, anon, authenticated, service_role;
grant execute on function public.touch_muscle_state() to public, anon, authenticated, service_role;

-- Pre-P0 default ACLs matching live public schema (anon ALL / EXECUTE).
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
