-- Phase 3 player capture fields on public.workout_sets (v1.0-rc5).
--
-- NOT APPLIED LIVE. Local file only until someone pushes this migration.
-- Does not rewrite existing rows: missing set_type / source /
-- confirmation_state stay NULL so legacy logs remain 0 completed volume
-- (PD-5). The player writes these columns explicitly on confirm.
--
-- Enum (text + check, never Postgres ENUM):
--   set_type: working | warmup | other | unclassified  (never warm_up)
--   side: left | right | unknown | NULL (NULL = bilateral)
--   source: player | coach | import | legacy
--   confirmation_state: confirmed | unconfirmed
--   value_origin: typed | edited | accepted_prefill
--   load_convention: total | per_side | unknown
--
-- RF-3 / AS-64: clients may SELECT and INSERT their own rows. Confirmed
-- rows cannot be UPDATE'd or DELETE'd from the client — corrections are
-- soft voids.
--
-- C3 / next server phase: a write RPC for `confirmed` inserts and
-- non-destructive plan replacement on days that already have a Completed
-- workout. Client RLS already blocks UPDATE/DELETE; createWorkout never
-- hard-deletes Completed workouts. The previous FOR ALL policy is replaced.

-- NOT APPLIED LIVE

alter table public.workout_sets
  add column if not exists set_type text;

alter table public.workout_sets
  add column if not exists source text;

alter table public.workout_sets
  add column if not exists confirmation_state text;

alter table public.workout_sets
  add column if not exists confirmed_at timestamptz;

alter table public.workout_sets
  add column if not exists confirmed_by text;

alter table public.workout_sets
  add column if not exists value_origin text;

alter table public.workout_sets
  add column if not exists load_convention text;

alter table public.workout_sets
  add column if not exists assistance_kg double precision;

alter table public.workout_sets
  drop constraint if exists workout_sets_set_type_check;

alter table public.workout_sets
  add constraint workout_sets_set_type_check
  check (
    set_type is null
    or set_type in ('working', 'warmup', 'other', 'unclassified')
  );

alter table public.workout_sets
  drop constraint if exists workout_sets_source_check;

alter table public.workout_sets
  add constraint workout_sets_source_check
  check (
    source is null
    or source in ('player', 'coach', 'import', 'legacy')
  );

alter table public.workout_sets
  drop constraint if exists workout_sets_confirmation_state_check;

alter table public.workout_sets
  add constraint workout_sets_confirmation_state_check
  check (
    confirmation_state is null
    or confirmation_state in ('confirmed', 'unconfirmed')
  );

alter table public.workout_sets
  drop constraint if exists workout_sets_value_origin_check;

alter table public.workout_sets
  add constraint workout_sets_value_origin_check
  check (
    value_origin is null
    or value_origin in ('typed', 'edited', 'accepted_prefill')
  );

alter table public.workout_sets
  drop constraint if exists workout_sets_load_convention_check;

alter table public.workout_sets
  add constraint workout_sets_load_convention_check
  check (
    load_convention is null
    or load_convention in ('total', 'per_side', 'unknown')
  );

alter table public.workout_sets
  drop constraint if exists workout_sets_assistance_kg_check;

alter table public.workout_sets
  add constraint workout_sets_assistance_kg_check
  check (assistance_kg is null or assistance_kg > 0);

-- Allow explicit `unknown` for unilateral lifts without inventing L/R (PRIN-11).
-- NULL remains the bilateral / not-applicable value.
alter table public.workout_sets
  drop constraint if exists workout_sets_side_check;

alter table public.workout_sets
  add constraint workout_sets_side_check
  check (side is null or side in ('left', 'right', 'unknown'));

-- RF-3 / AS-64: drop the overly permissive FOR ALL policy. Clients cannot
-- UPDATE or DELETE confirmed workout_sets (soft voids only).
drop policy if exists "users manage own workout sets" on public.workout_sets;
drop policy if exists "users read own workout sets" on public.workout_sets;
drop policy if exists "users insert own workout sets" on public.workout_sets;

create policy "users read own workout sets"
  on public.workout_sets for select
  to authenticated
  using (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.workouts w
      where w.id = workout_sets.workout_id
        and w.user_id = (select auth.uid())
    )
  );

create policy "users insert own workout sets"
  on public.workout_sets for insert
  to authenticated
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

comment on column public.workout_sets.set_type is
  'v1.0-rc5: working | warmup | other | unclassified. NULL on legacy rows (PD-5).';

comment on column public.workout_sets.source is
  'Who wrote the row. Player confirms as player. Coach/import/legacy never count.';

comment on column public.workout_sets.confirmation_state is
  'PD-2: only confirmed player rows become completed volume. Unconfirmed earn 0.';

comment on column public.workout_sets.confirmed_at is
  'When the athlete tapped confirm in the player. NULL when unconfirmed or legacy.';

comment on column public.workout_sets.confirmed_by is
  'Who confirmed the set. Player rows store player. NULL on legacy rows.';

comment on column public.workout_sets.value_origin is
  'typed | edited | accepted_prefill. NULL on legacy rows.';

comment on column public.workout_sets.load_convention is
  'Stamped total | per_side | unknown. NULL when classification is missing.';

comment on column public.workout_sets.assistance_kg is
  'Assisted load in kg (D14: strictly > 0). NULL when not captured.';

comment on column public.workout_sets.side is
  'Unilateral L/R, or unknown when the athlete did not pick a side. NULL if bilateral.';

comment on table public.workout_sets is
  'One confirmed working set. Clients may SELECT/INSERT; UPDATE/DELETE of confirmed rows is server-only (soft voids).';
