-- Security hardening from the 2026-11-19 audit. No data changes.
--
-- 1) public.ai_usage is written only by public.bump_ai_usage() (SECURITY DEFINER,
--    owned by postgres, EXECUTE only for service_role) and read only by edge
--    functions through the service-role client. RLS is on with no policies, so
--    anon/authenticated already get zero rows; this removes the leftover table
--    privileges as a second layer. postgres and service_role are untouched.
revoke all on table public.ai_usage from public, anon, authenticated;

-- 2) Pin search_path on the two functions the security advisor flags
--    (function_search_path_mutable). Both bodies only use pg_catalog built-ins
--    (unnest, bool_and, coalesce, now), which stay resolvable with an empty
--    search_path. EXECUTE grants are deliberately unchanged:
--    target_muscles_are_valid() backs the workout_exercises CHECK constraint,
--    which runs as the inserting (authenticated) user.
alter function public.target_muscles_are_valid(text[]) set search_path = '';
alter function public.touch_muscle_state() set search_path = '';
