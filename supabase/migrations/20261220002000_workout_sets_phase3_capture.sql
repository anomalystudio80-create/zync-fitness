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

-- Allow explicit `unknown` for unilateral lifts without inventing L/R (PRIN-11).
-- NULL remains the bilateral / not-applicable value.
alter table public.workout_sets
  drop constraint if exists workout_sets_side_check;

alter table public.workout_sets
  add constraint workout_sets_side_check
  check (side is null or side in ('left', 'right', 'unknown'));

comment on column public.workout_sets.set_type is
  'v1.0-rc5: working | warmup | other | unclassified. NULL on legacy rows (PD-5).';

comment on column public.workout_sets.source is
  'Who wrote the row. Player confirms as player. Coach/import/legacy never count.';

comment on column public.workout_sets.confirmation_state is
  'PD-2: only confirmed player rows become completed volume. Unconfirmed earn 0.';

comment on column public.workout_sets.confirmed_at is
  'When the athlete tapped confirm in the player. NULL when unconfirmed or legacy.';

comment on column public.workout_sets.side is
  'Unilateral L/R, or unknown when the athlete did not pick a side. NULL if bilateral.';
