-- Zync profile prefs: name, experience, equipment, session length.
-- Weight stays stored in kg; the app converts for a lbs display toggle.
-- Objective check constraint is unchanged.

alter table public.users
  add column if not exists display_name text;

alter table public.users
  add column if not exists experience text not null default 'intermediate';

alter table public.users
  add column if not exists equipment text[] not null default array['full_gym', 'dumbbells', 'bodyweight']::text[];

alter table public.users
  add column if not exists session_minutes integer not null default 45;

do $$
begin
  alter table public.users
    add constraint users_experience_check
    check (experience in ('beginner', 'intermediate', 'advanced'));
exception
  when duplicate_object then null;
end $$;

do $$
begin
  alter table public.users
    add constraint users_session_minutes_check
    check (session_minutes in (30, 45, 60));
exception
  when duplicate_object then null;
end $$;

do $$
begin
  alter table public.users
    add constraint users_equipment_values_check
    check (
      equipment <@ array['full_gym', 'dumbbells', 'bodyweight']::text[]
      and cardinality(equipment) >= 1
    );
exception
  when duplicate_object then null;
end $$;
