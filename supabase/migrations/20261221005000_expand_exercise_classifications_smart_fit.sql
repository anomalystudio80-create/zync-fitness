-- Smart Fit Colombia / LatAm exercise catalog expansion.
-- Additive rows for muscle-class-1.0.0. Does not bump the version.
-- Existing 34 library lifts + dips keep the stamps from 20261221002000.
--
-- NOT APPLIED LIVE. Local file only until someone pushes this migration.
-- Never apply this to live Supabase.

-- NOT APPLIED LIVE

insert into public.exercise_classifications (
  classification_version,
  exercise_key,
  laterality,
  load_convention,
  primary_muscles,
  secondary_muscles
)
values
  ('muscle-class-1.0.0', 'hammer_strength_chest_press', 'unilateral', 'per_side', array['chest'], array['triceps', 'shoulders']),
  ('muscle-class-1.0.0', 'hammer_strength_incline_chest_press', 'unilateral', 'per_side', array['chest'], array['shoulders']),
  ('muscle-class-1.0.0', 'machine_chest_press', 'bilateral', 'total', array['chest'], array['triceps', 'shoulders']),
  ('muscle-class-1.0.0', 'pec_deck', 'bilateral', 'total', array['chest'], array[]::text[]),
  ('muscle-class-1.0.0', 'db_bench_press', 'unilateral', 'per_side', array['chest'], array['triceps', 'shoulders']),
  ('muscle-class-1.0.0', 'smith_machine_bench_press', 'bilateral', 'total', array['chest'], array['triceps', 'shoulders']),
  ('muscle-class-1.0.0', 'smith_machine_incline_press', 'bilateral', 'total', array['chest'], array['shoulders', 'triceps']),
  ('muscle-class-1.0.0', 'high_to_low_cable_fly', 'bilateral', 'total', array['chest'], array[]::text[]),
  ('muscle-class-1.0.0', 'low_to_high_cable_fly', 'bilateral', 'total', array['chest'], array['shoulders']),
  ('muscle-class-1.0.0', 'hammer_strength_iso_lateral_row', 'unilateral', 'per_side', array['back'], array['lats', 'biceps']),
  ('muscle-class-1.0.0', 'hammer_strength_iso_lateral_high_row', 'unilateral', 'per_side', array['back'], array['lats', 'biceps']),
  ('muscle-class-1.0.0', 'hammer_strength_iso_lateral_lat_pulldown', 'unilateral', 'per_side', array['lats'], array['biceps', 'back']),
  ('muscle-class-1.0.0', 'machine_seated_row', 'bilateral', 'total', array['back'], array['lats', 'biceps']),
  ('muscle-class-1.0.0', 'assisted_pull_up', 'bilateral', 'total', array['lats'], array['biceps', 'back']),
  ('muscle-class-1.0.0', 'straight_arm_pulldown', 'bilateral', 'total', array['lats'], array[]::text[]),
  ('muscle-class-1.0.0', 'chest_supported_row', 'bilateral', 'total', array['back'], array['lats', 'biceps']),
  ('muscle-class-1.0.0', 't_bar_row', 'bilateral', 'total', array['back'], array['lats', 'biceps']),
  ('muscle-class-1.0.0', 'hammer_strength_shoulder_press', 'unilateral', 'per_side', array['shoulders'], array['triceps']),
  ('muscle-class-1.0.0', 'machine_shoulder_press', 'bilateral', 'total', array['shoulders'], array['triceps']),
  ('muscle-class-1.0.0', 'machine_lateral_raise', 'bilateral', 'total', array['shoulders'], array[]::text[]),
  ('muscle-class-1.0.0', 'cable_lateral_raise', 'unilateral', 'per_side', array['shoulders'], array[]::text[]),
  ('muscle-class-1.0.0', 'rear_delt_fly', 'unilateral', 'per_side', array['shoulders'], array['back']),
  ('muscle-class-1.0.0', 'reverse_pec_deck', 'bilateral', 'total', array['shoulders'], array['back']),
  ('muscle-class-1.0.0', 'preacher_curl_machine', 'bilateral', 'total', array['biceps'], array[]::text[]),
  ('muscle-class-1.0.0', 'cable_curl', 'bilateral', 'total', array['biceps'], array[]::text[]),
  ('muscle-class-1.0.0', 'ez_bar_curl', 'bilateral', 'total', array['biceps'], array[]::text[]),
  ('muscle-class-1.0.0', 'incline_db_curl', 'unilateral', 'per_side', array['biceps'], array[]::text[]),
  ('muscle-class-1.0.0', 'assisted_dip', 'bilateral', 'total', array['triceps'], array['chest', 'shoulders']),
  ('muscle-class-1.0.0', 'machine_triceps_extension', 'bilateral', 'total', array['triceps'], array[]::text[]),
  ('muscle-class-1.0.0', 'overhead_cable_triceps_extension', 'bilateral', 'total', array['triceps'], array[]::text[]),
  ('muscle-class-1.0.0', 'skull_crusher', 'bilateral', 'total', array['triceps'], array[]::text[]),
  ('muscle-class-1.0.0', 'close_grip_bench_press', 'bilateral', 'total', array['triceps'], array['chest']),
  ('muscle-class-1.0.0', 'leg_press_45', 'bilateral', 'total', array['quads'], array['glutes']),
  ('muscle-class-1.0.0', 'hack_squat', 'bilateral', 'total', array['quads'], array['glutes']),
  ('muscle-class-1.0.0', 'linear_hack_squat', 'bilateral', 'total', array['quads'], array['glutes']),
  ('muscle-class-1.0.0', 'smith_machine_squat', 'bilateral', 'total', array['quads'], array['glutes', 'core']),
  ('muscle-class-1.0.0', 'bulgarian_split_squat', 'unilateral', 'per_side', array['quads'], array['glutes']),
  ('muscle-class-1.0.0', 'leg_extension', 'bilateral', 'total', array['quads'], array[]::text[]),
  ('muscle-class-1.0.0', 'seated_leg_curl', 'bilateral', 'total', array['hamstrings'], array[]::text[]),
  ('muscle-class-1.0.0', 'lying_leg_curl', 'bilateral', 'total', array['hamstrings'], array[]::text[]),
  ('muscle-class-1.0.0', 'smith_machine_rdl', 'bilateral', 'total', array['hamstrings'], array['glutes']),
  ('muscle-class-1.0.0', 'hip_thrust_machine', 'bilateral', 'total', array['glutes'], array['hamstrings']),
  ('muscle-class-1.0.0', 'hip_abduction_machine', 'bilateral', 'total', array['glutes'], array[]::text[]),
  ('muscle-class-1.0.0', 'hip_adduction_machine', 'bilateral', 'total', array['glutes'], array[]::text[]),
  ('muscle-class-1.0.0', 'seated_calf_raise', 'bilateral', 'total', array['calves'], array[]::text[]),
  ('muscle-class-1.0.0', 'standing_calf_machine', 'bilateral', 'total', array['calves'], array[]::text[]),
  ('muscle-class-1.0.0', 'machine_crunch', 'bilateral', 'total', array['core'], array[]::text[]),
  ('muscle-class-1.0.0', 'hanging_leg_raise', 'bilateral', 'total', array['core'], array[]::text[])
on conflict (classification_version, exercise_key) do nothing;
