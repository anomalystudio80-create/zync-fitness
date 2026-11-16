-- Revoke PUBLIC/anon/authenticated EXECUTE on signup SECURITY DEFINER helpers.
--
-- ALREADY APPLIED LIVE on project angzflgdzakdhjmvhqoo (grants only).
-- Do NOT execute this file against that project again.
--
-- This source migration exists so a rebuild (new project or local
-- `supabase db reset`) reproduces the same grants. After this file is in
-- the repo, reconcile live migration history without re-running the SQL:
--   supabase migration repair --status applied 20261110030258
-- (confirm the current CLI flag with `supabase migration repair --help`).
--
-- Unchanged: postgres ownership, SECURITY DEFINER, function bodies, and the
-- auth.users AFTER INSERT trigger on_auth_user_created -> handle_new_user(),
-- which inserts public.users then seeds 12 muscle states.

revoke all on function public.seed_muscle_states(uuid) from public;
revoke all on function public.seed_muscle_states(uuid) from anon;
revoke all on function public.seed_muscle_states(uuid) from authenticated;

revoke all on function public.handle_new_user() from public;
revoke all on function public.handle_new_user() from anon;
revoke all on function public.handle_new_user() from authenticated;

grant execute on function public.seed_muscle_states(uuid) to postgres;
grant execute on function public.seed_muscle_states(uuid) to service_role;

grant execute on function public.handle_new_user() to postgres;
grant execute on function public.handle_new_user() to service_role;
