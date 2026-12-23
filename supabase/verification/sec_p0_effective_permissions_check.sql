-- Read-only SEC-P0 effective-permission verification.
-- Uses has_table_privilege / has_sequence_privilege / has_function_privilege
-- (not just relacl strings). Safe to run after SEC-P0 on any database.

-- V1: anon has ZERO table privileges on every public relation.
select n.nspname as table_schema,
       c.relname as table_name,
       p.priv,
       has_table_privilege('anon', c.oid, p.priv) as anon_has
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
cross join (values
  ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'),
  ('TRUNCATE'), ('REFERENCES'), ('TRIGGER'), ('MAINTAIN')
) as p(priv)
where n.nspname = 'public'
  and c.relkind in ('r', 'p', 'v', 'm')
  and has_table_privilege('anon', c.oid, p.priv)
order by 1, 2, 3;
-- Expected after P0: 0 rows.

-- V1b: authenticated has no TRUNCATE / REFERENCES / TRIGGER / MAINTAIN
-- on any public relation.
select c.relname as table_name,
       p.priv,
       has_table_privilege('authenticated', c.oid, p.priv) as auth_has
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
cross join (values ('TRUNCATE'), ('REFERENCES'), ('TRIGGER'), ('MAINTAIN')) as p(priv)
where n.nspname = 'public'
  and c.relkind in ('r', 'p', 'v', 'm')
  and has_table_privilege('authenticated', c.oid, p.priv)
order by 1, 2;
-- Expected after P0: 0 rows.

-- V1d: shipped-client CRUD preserved for authenticated.
select t.table_name,
       has_table_privilege('authenticated', format('public.%I', t.table_name), 'SELECT') as sel,
       has_table_privilege('authenticated', format('public.%I', t.table_name), 'INSERT') as ins,
       has_table_privilege('authenticated', format('public.%I', t.table_name), 'UPDATE') as upd,
       has_table_privilege('authenticated', format('public.%I', t.table_name), 'DELETE') as del
from (values
  ('fuel_entries'),
  ('fuel_targets'),
  ('users'),
  ('messages'),
  ('muscle_states'),
  ('sleep_checks'),
  ('workouts'),
  ('workout_exercises'),
  ('workout_sets')
) as t(table_name)
order by 1;
-- Expected:
--   fuel_entries/fuel_targets/users/muscle_states/sleep_checks/workouts/workout_exercises
--     sel/ins/upd/del = true
--   messages: sel/ins/del = true, upd = false
--   workout_sets: sel/ins = true, upd/del = false

-- Functions: anon has no EXECUTE; authenticated keeps shipped RPCs.
select p.proname,
       pg_get_function_identity_arguments(p.oid) as args,
       has_function_privilege('anon', p.oid, 'EXECUTE') as anon_exec,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth_exec
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('record_streak_checkin', 'target_muscles_are_valid', 'touch_muscle_state')
order by 1;

-- Sequences: anon has nothing (vacuous today; still asserted).
select c.relname,
       p.priv,
       has_sequence_privilege('anon', c.oid, p.priv) as anon_has
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
cross join (values ('USAGE'), ('SELECT'), ('UPDATE')) as p(priv)
where n.nspname = 'public'
  and c.relkind = 'S'
  and has_sequence_privilege('anon', c.oid, p.priv)
order by 1, 2;
-- Expected after P0: 0 rows.

-- Default ACLs in public: no anon= and no =X/PUBLIC for tables/functions/sequences.
select r.rolname as owner_role,
       d.defaclnamespace::regnamespace as schema,
       d.defaclobjtype,
       d.defaclacl
from pg_default_acl d
join pg_roles r on r.oid = d.defaclrole
where d.defaclnamespace = 'public'::regnamespace
   or d.defaclnamespace = 0
order by 1, 2, 3;
