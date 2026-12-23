# SEC-P0 pre-migration baseline (read-only)

Captured **2026-12-23 17:32 America/Bogota** against live Supabase project `angzflgdzakdhjmvhqoo` (PostgreSQL 17.6). Mode: SELECT-only catalog queries. **Zero DDL/DML was executed against production.**

Full dump: `docs/sec-p0/sec-p0-pre-migration-baseline.json` (copy of the attached capture).

## Role facts (SEC-01)

- `postgres` is **not** a superuser.
- `postgres` is **not** a member of `supabase_admin`.
- Every `public` table and function is owned by `postgres`.
- `anon` and `authenticated` inherit privileges granted to `PUBLIC` (`rolinherit=true`).
- `pg_default_acl` has **zero global rows** (`defaclnamespace=0`). Public defaults are schema-specific for `postgres` and `supabase_admin`. A per-schema `REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC` **cannot** strip Postgres’s built-in global `PUBLIC EXECUTE` default on new functions.

## Nine affected live tables

| Relation | RLS | `anon` ACL | `authenticated` ACL |
|---|---|---|---|
| `fuel_entries` | on | `arwdDxtm` | `arwdDxtm` |
| `fuel_targets` | on | `arwdDxtm` | `arwdDxtm` |
| `users` | on | `arwdDxtm` | `arwdDxtm` |
| `messages` | on | `arwdDxtm` | `arwdDxtm` |
| `muscle_states` | on | `arwdDxtm` | `arwdDxtm` |
| `sleep_checks` | on | `arwdDxtm` | `arwdDxtm` |
| `workouts` | on | `arwdDxtm` | `arwdDxtm` |
| `workout_exercises` | on | `arwdDxtm` | `arwdDxtm` |
| `workout_sets` | on | `arxtm` | `arxtm` |

Already hardened (preserve): `nutrition_ledger_events`, `bodyweight_logs` (`authenticated` SELECT only; `anon` none).

## Latest recorded live migration

`20261223020640` (`creator_referral_registry`). Repo follow-up migrations **must** timestamp after this (this PR uses `20261223120000` and `20261223120100`).

## Production boundary

This baseline is evidence only. SEC-P0 SQL in this PR is **not applied** to `angzflgdzakdhjmvhqoo`.
