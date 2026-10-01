-- Persist biological sex on the profile so the avatar, protocol HUD, and
-- coach survive reinstalls instead of living only in local prefs.

alter table public.users
  add column if not exists biological_sex text;

do $$
begin
  alter table public.users
    add constraint users_biological_sex_check
    check (biological_sex is null or biological_sex in ('male', 'female'));
exception
  when duplicate_object then null;
end $$;
