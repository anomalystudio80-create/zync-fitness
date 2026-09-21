-- Zync MVP schema.
--
-- Run against a Supabase project with either:
--   supabase db push                     (linked project, recommended)
--   or paste into the SQL editor         (quick start)
--
-- Every table is protected by row level security: a signed-in user can only
-- ever read or write rows that belong to them.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- users: profile data that mirrors auth.users one-to-one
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
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- muscle_states: one row per user per muscle group; drives the 3D avatar
-- ---------------------------------------------------------------------------
create table if not exists public.muscle_states (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  muscle_group text not null check (
    muscle_group in (
      'chest', 'back', 'lats', 'shoulders', 'biceps', 'triceps',
      'forearms', 'core', 'glutes', 'quads', 'hamstrings', 'calves'
    )
  ),
  -- 0 = fresh, 100 = fully fatigued. Above 50 the avatar turns red/orange.
  fatigue_level double precision not null default 0 check (fatigue_level between 0 and 100),
  -- 1.0 = baseline size; scales the muscle mesh to visualize hypertrophy.
  growth_level double precision not null default 1.0 check (growth_level between 0.5 and 3.0),
  last_updated timestamptz not null default now(),
  -- One state per muscle per user, so fatigue updates can safely upsert.
  unique (user_id, muscle_group)
);

create index if not exists muscle_states_user_id_idx
  on public.muscle_states (user_id);

-- ---------------------------------------------------------------------------
-- workouts: one per day per user, including checked-in rest days
-- ---------------------------------------------------------------------------
create table if not exists public.workouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  type text not null check (type in ('Workout', 'Active Recovery')),
  status text not null default 'Pending' check (status in ('Pending', 'Completed', 'Skipped')),
  date date not null default current_date,
  user_feedback text,
  created_at timestamptz not null default now()
);

create index if not exists workouts_user_date_idx
  on public.workouts (user_id, date desc);

-- ---------------------------------------------------------------------------
-- workout_exercises: the prescribed movements inside a workout
-- ---------------------------------------------------------------------------
create table if not exists public.workout_exercises (
  id uuid primary key default gen_random_uuid(),
  workout_id uuid not null references public.workouts (id) on delete cascade,
  exercise_name text not null,
  sets integer check (sets is null or sets between 0 and 30),
  reps integer check (reps is null or reps between 0 and 500),
  weight_used double precision check (weight_used is null or weight_used >= 0),
  time_minutes integer check (time_minutes is null or time_minutes between 0 and 600),
  -- Muscles this movement loads; drives the fatigue write-back after a session.
  target_muscles text[] not null default '{}',
  position integer not null default 0
);

create index if not exists workout_exercises_workout_id_idx
  on public.workout_exercises (workout_id);

-- Guard the array contents: a typo here would silently break the heatmap.
create or replace function public.target_muscles_are_valid(muscles text[])
returns boolean
language sql
immutable
as $$
  select coalesce(
    bool_and(
      muscle in (
        'chest', 'back', 'lats', 'shoulders', 'biceps', 'triceps',
        'forearms', 'core', 'glutes', 'quads', 'hamstrings', 'calves'
      )
    ),
    true
  )
  from unnest(muscles) as muscle;
$$;

alter table public.workout_exercises
  drop constraint if exists workout_exercises_target_muscles_check;
alter table public.workout_exercises
  add constraint workout_exercises_target_muscles_check
  check (public.target_muscles_are_valid(target_muscles));

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table public.users enable row level security;
alter table public.muscle_states enable row level security;
alter table public.workouts enable row level security;
alter table public.workout_exercises enable row level security;

drop policy if exists "users manage own profile" on public.users;
create policy "users manage own profile"
  on public.users for all
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

drop policy if exists "users manage own muscle states" on public.muscle_states;
create policy "users manage own muscle states"
  on public.muscle_states for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "users manage own workouts" on public.workouts;
create policy "users manage own workouts"
  on public.workouts for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- workout_exercises has no user_id, so ownership is proven through the parent
-- workout row.
drop policy if exists "users manage own workout exercises" on public.workout_exercises;
create policy "users manage own workout exercises"
  on public.workout_exercises for all
  to authenticated
  using (
    exists (
      select 1 from public.workouts w
      where w.id = workout_exercises.workout_id
        and w.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.workouts w
      where w.id = workout_exercises.workout_id
        and w.user_id = auth.uid()
    )
  );

-- ---------------------------------------------------------------------------
-- On signup: create the profile row and seed a full set of muscle states so
-- the avatar always has something to render.
-- ---------------------------------------------------------------------------
create or replace function public.seed_muscle_states(p_user_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.muscle_states (user_id, muscle_group)
  select p_user_id, muscle_group
  from unnest(array[
    'chest', 'back', 'lats', 'shoulders', 'biceps', 'triceps',
    'forearms', 'core', 'glutes', 'quads', 'hamstrings', 'calves'
  ]) as muscle_group
  on conflict (user_id, muscle_group) do nothing;
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.users (id) values (new.id)
  on conflict (id) do nothing;

  perform public.seed_muscle_states(new.id);
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Keep last_updated honest without trusting the client.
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

-- ---------------------------------------------------------------------------
-- Smart streaks
--
-- The differentiator: a checked-in rest day counts exactly like a workout.
-- Both paths call this function, so the streak only resets when a day passes
-- with no check-in of any kind.
-- ---------------------------------------------------------------------------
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
    -- A late-arriving check-in for an older date must not rewind the streak.
    return query
      select u.current_streak, u.last_streak_date
      from public.users u
      where u.id = p_user_id;
    return;
  end if;

  if v_last = p_date then
    -- Already counted today; checking in twice must not inflate the streak.
    null;
  elsif v_last = p_date - 1 then
    v_streak := v_streak + 1;
  else
    v_streak := 1;
  end if;

  update public.users
     set current_streak = v_streak,
         last_streak_date = p_date
   where id = p_user_id;

  return query
    select u.current_streak, u.last_streak_date
    from public.users u
    where u.id = p_user_id;
end;
$$;
