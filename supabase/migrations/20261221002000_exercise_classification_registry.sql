-- PD-3 versioned stamped exercise classification registry (v1.0-rc5).
--
-- NOT APPLIED LIVE. Local file only until someone pushes this migration.
-- Keyed by (classification_version, exercise_key). Known rows for
-- muscle-class-1.0.0 are seeded from the app's canonical library.
-- Unknown keys are omitted — they stay `"unknown"` laterality/load and
-- earn 0 muscle credit. Clients may SELECT. Writes are not granted.
--
-- Does not infer laterality from names or primary/secondary from
-- stored target_muscles order.

-- NOT APPLIED LIVE

create table if not exists public.exercise_classifications (
  classification_version text not null,
  exercise_key text not null,
  laterality text not null check (laterality in ('bilateral', 'unilateral', 'unknown')),
  load_convention text not null check (load_convention in ('total', 'per_side', 'unknown')),
  primary_muscles text[] not null default '{}',
  secondary_muscles text[] not null default '{}',
  created_at timestamptz not null default timezone('utc'::text, now()),
  primary key (classification_version, exercise_key)
);

comment on table public.exercise_classifications is
  'PD-3 stamped exercise classification. Unknown keys are absent and earn 0 credit.';

alter table public.exercise_classifications enable row level security;

revoke all on table public.exercise_classifications from public, anon, authenticated;
grant select on table public.exercise_classifications to authenticated;

drop policy if exists "users read exercise classifications" on public.exercise_classifications;
create policy "users read exercise classifications"
  on public.exercise_classifications for select
  to authenticated
  using (true);

insert into public.exercise_classifications (
  classification_version,
  exercise_key,
  laterality,
  load_convention,
  primary_muscles,
  secondary_muscles
)
values
  ('muscle-class-1.0.0', 'barbell_bench_press', 'bilateral', 'total', array['chest'], array['triceps', 'shoulders']),
  ('muscle-class-1.0.0', 'incline_db_press', 'unilateral', 'per_side', array['chest'], array['shoulders']),
  ('muscle-class-1.0.0', 'push_up', 'bilateral', 'total', array['chest'], array['triceps', 'shoulders']),
  ('muscle-class-1.0.0', 'cable_fly', 'bilateral', 'total', array['chest'], array[]::text[]),
  ('muscle-class-1.0.0', 'overhead_press', 'bilateral', 'total', array['shoulders'], array['triceps']),
  ('muscle-class-1.0.0', 'db_overhead_press', 'unilateral', 'per_side', array['shoulders'], array['triceps']),
  ('muscle-class-1.0.0', 'lateral_raise', 'unilateral', 'per_side', array['shoulders'], array[]::text[]),
  ('muscle-class-1.0.0', 'pike_push_up', 'bilateral', 'total', array['shoulders'], array['triceps']),
  ('muscle-class-1.0.0', 'barbell_row', 'bilateral', 'total', array['back'], array['lats', 'biceps']),
  ('muscle-class-1.0.0', 'db_row', 'unilateral', 'per_side', array['back'], array['lats', 'biceps']),
  ('muscle-class-1.0.0', 'pull_up', 'bilateral', 'total', array['lats'], array['biceps', 'back']),
  ('muscle-class-1.0.0', 'lat_pulldown', 'bilateral', 'total', array['lats'], array['biceps']),
  ('muscle-class-1.0.0', 'seated_cable_row', 'bilateral', 'total', array['back'], array['lats']),
  ('muscle-class-1.0.0', 'face_pull', 'bilateral', 'total', array['shoulders'], array['back']),
  ('muscle-class-1.0.0', 'barbell_curl', 'bilateral', 'total', array['biceps'], array[]::text[]),
  ('muscle-class-1.0.0', 'db_curl', 'unilateral', 'per_side', array['biceps'], array[]::text[]),
  ('muscle-class-1.0.0', 'hammer_curl', 'unilateral', 'per_side', array['biceps'], array['forearms']),
  ('muscle-class-1.0.0', 'triceps_pushdown', 'bilateral', 'total', array['triceps'], array[]::text[]),
  ('muscle-class-1.0.0', 'db_triceps_extension', 'unilateral', 'per_side', array['triceps'], array[]::text[]),
  ('muscle-class-1.0.0', 'close_grip_push_up', 'bilateral', 'total', array['triceps'], array['chest']),
  ('muscle-class-1.0.0', 'back_squat', 'bilateral', 'total', array['quads'], array['glutes', 'core']),
  ('muscle-class-1.0.0', 'goblet_squat', 'bilateral', 'total', array['quads'], array['glutes', 'core']),
  ('muscle-class-1.0.0', 'bodyweight_squat', 'bilateral', 'total', array['quads'], array['glutes', 'core']),
  ('muscle-class-1.0.0', 'romanian_deadlift', 'bilateral', 'total', array['hamstrings'], array['glutes']),
  ('muscle-class-1.0.0', 'db_romanian_deadlift', 'unilateral', 'per_side', array['hamstrings'], array['glutes']),
  ('muscle-class-1.0.0', 'walking_lunge', 'unilateral', 'per_side', array['quads'], array['glutes']),
  ('muscle-class-1.0.0', 'hip_thrust', 'bilateral', 'total', array['glutes'], array['hamstrings']),
  ('muscle-class-1.0.0', 'leg_press', 'bilateral', 'total', array['quads'], array['glutes']),
  ('muscle-class-1.0.0', 'leg_curl', 'bilateral', 'total', array['hamstrings'], array[]::text[]),
  ('muscle-class-1.0.0', 'standing_calf_raise', 'bilateral', 'total', array['calves'], array[]::text[]),
  ('muscle-class-1.0.0', 'hanging_knee_raise', 'bilateral', 'total', array['core'], array[]::text[]),
  ('muscle-class-1.0.0', 'cable_crunch', 'bilateral', 'total', array['core'], array[]::text[]),
  ('muscle-class-1.0.0', 'plank', 'bilateral', 'total', array['core'], array[]::text[]),
  ('muscle-class-1.0.0', 'farmer_carry', 'bilateral', 'total', array['forearms'], array['core']),
  ('muscle-class-1.0.0', 'dips', 'bilateral', 'total', array['triceps'], array['chest', 'shoulders'])
on conflict (classification_version, exercise_key) do nothing;
