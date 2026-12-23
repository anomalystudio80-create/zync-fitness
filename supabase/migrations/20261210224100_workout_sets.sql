-- Per-set logs for completed lifts.
--
-- NOT APPLIED LIVE. Local file only until someone pushes this migration.
-- Does not depend on 0008_custom_routines (also unapplied).
--
-- Muscle group tags stay on workout_exercises. This table stores one row per
-- confirmed working set so later features can read the real set ladder without
-- changing the existing per-exercise summary (sets / last reps / last weight).

create table if not exists public.workout_sets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  workout_id uuid not null references public.workouts (id) on delete cascade,
  workout_exercise_id uuid not null references public.workout_exercises (id) on delete cascade,
  set_index integer not null check (set_index between 1 and 30),
  reps integer check (reps is null or reps between 0 and 500),
  weight_kg double precision check (weight_kg is null or weight_kg >= 0),
  -- Optional reps-in-reserve. Null when the runner did not capture effort.
  rir integer check (rir is null or rir between 0 and 10),
  -- Optional unilateral side. Null when the lift is not left/right.
  side text check (side is null or side in ('left', 'right')),
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now()),
  constraint workout_sets_exercise_set_index_key unique (workout_exercise_id, set_index)
);

create index if not exists workout_sets_user_id_idx
  on public.workout_sets (user_id);

create index if not exists workout_sets_workout_id_idx
  on public.workout_sets (workout_id);

alter table public.workout_sets enable row level security;

drop policy if exists "users manage own workout sets" on public.workout_sets;
create policy "users manage own workout sets"
  on public.workout_sets for all
  to authenticated
  using (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.workouts w
      where w.id = workout_sets.workout_id
        and w.user_id = (select auth.uid())
    )
  )
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.workouts w
      where w.id = workout_sets.workout_id
        and w.user_id = (select auth.uid())
    )
    and exists (
      select 1 from public.workout_exercises e
      where e.id = workout_sets.workout_exercise_id
        and e.workout_id = workout_sets.workout_id
    )
  );

comment on table public.workout_sets is
  'One confirmed working set. The per-exercise summary still lives on workout_exercises.';

comment on column public.workout_sets.rir is
  'Optional reps-in-reserve. Null when the runner did not capture effort.';

comment on column public.workout_sets.side is
  'Optional left/right. Null when the lift is not unilateral.';
