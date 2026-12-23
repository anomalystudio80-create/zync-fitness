# Zync SEC-P0 + Phase N1 — Read-Only Pre-Migration Baseline

| Field | Value |
|---|---|
| Project | Supabase `angzflgdzakdhjmvhqoo` (PostgreSQL 17.6) |
| Captured | 2026-12-23 ~17:32 America/Bogota (UTC-5) |
| Mode | **READ-ONLY** — SELECT-only catalog queries; zero DDL/DML, zero repo clone/commit/PR |
| Compared against | `ZYNC-DB-SEC-REM-V1` |
| Privilege letters | r=SELECT a=INSERT w=UPDATE d=DELETE D=TRUNCATE x=REFERENCES t=TRIGGER m=MAINTAIN |

## 1. Effective table privileges (SEC-02: `has_table_privilege`, includes PUBLIC + role inheritance)

All 24 `public` relations (22 tables + 2 views). `anon`/`authenticated` have `rolinherit = true`, so PUBLIC grants are included in the effective result. No column-level ACLs exist (`pg_attribute.attacl` empty everywhere); `information_schema.column_privileges` rows only mirror table grants.

| Relation | RLS | Policies | relacl (raw) | anon effective | authenticated effective |
|---|---|---|---|---|---|
| `ai_usage` | on | 0 | `{postgres=arwdDxtm/postgres,service_role=arwdDxtm/postgres}` | `—` | `—` |
| `bodyweight_logs` | on | 1 | `{postgres=arwdDxtm/postgres,service_role=arwdDxtm/postgres,authenticated=r/postgres}` | `—` | `r` |
| `creators` | on | 0 | `{postgres=arwdDxtm/postgres,service_role=arwdDxtm/postgres}` | `—` | `—` |
| `exercise_classifications` | on | 1 | `{postgres=arwdDxtm/postgres,service_role=arwdDxtm/postgres,authenticated=r/postgres}` | `—` | `r` |
| `fuel_entries` | on | 1 | `{postgres=arwdDxtm/postgres,anon=arwdDxtm/postgres,authenticated=arwdDxtm/postgres,service_role=arwdDxtm/postgres}` | `rawdDxtm` | `rawdDxtm` |
| `fuel_targets` | on | 1 | `{postgres=arwdDxtm/postgres,anon=arwdDxtm/postgres,authenticated=arwdDxtm/postgres,service_role=arwdDxtm/postgres}` | `rawdDxtm` | `rawdDxtm` |
| `meal_scan_free` | on | 0 | `{postgres=arwdDxtm/postgres,service_role=arwdDxtm/postgres}` | `—` | `—` |
| `meal_scan_usage` | on | 0 | `{postgres=arwdDxtm/postgres,service_role=arwdDxtm/postgres}` | `—` | `—` |
| `messages` | on | 3 | `{postgres=arwdDxtm/postgres,anon=arwdDxtm/postgres,authenticated=arwdDxtm/postgres,service_role=arwdDxtm/postgres}` | `rawdDxtm` | `rawdDxtm` |
| `muscle_intelligence_events` | on | 1 | `{postgres=arwdDxtm/postgres,service_role=arwdDxtm/postgres,authenticated=r/postgres}` | `—` | `r` |
| `muscle_rule_sets` | on | 1 | `{postgres=arwdDxtm/postgres,service_role=arwdDxtm/postgres,authenticated=r/postgres}` | `—` | `r` |
| `muscle_states` | on | 1 | `{postgres=arwdDxtm/postgres,anon=arwdDxtm/postgres,authenticated=arwdDxtm/postgres,service_role=arwdDxtm/postgres}` | `rawdDxtm` | `rawdDxtm` |
| `nutrition_ledger_events` | on | 1 | `{postgres=arwdDxtm/postgres,service_role=arwdDxtm/postgres,authenticated=r/postgres}` | `—` | `r` |
| `premium_entitlements` | on | 0 | `{postgres=arwdDxtm/postgres,service_role=arwdDxtm/postgres}` | `—` | `—` |
| `referral_attributions` | on | 0 | `{postgres=arwdDxtm/postgres,service_role=arwdDxtm/postgres}` | `—` | `—` |
| `revenuecat_events` | on | 0 | `{postgres=arwdDxtm/postgres,service_role=arwdDxtm/postgres}` | `—` | `—` |
| `sleep_checks` | on | 1 | `{postgres=arwdDxtm/postgres,anon=arwdDxtm/postgres,authenticated=arwdDxtm/postgres,service_role=arwdDxtm/postgres}` | `rawdDxtm` | `rawdDxtm` |
| `user_ai_state` | on | 0 | `{postgres=arwdDxtm/postgres,service_role=arwdDxtm/postgres}` | `—` | `—` |
| `users` | on | 1 | `{postgres=arwdDxtm/postgres,anon=arwdDxtm/postgres,authenticated=arwdDxtm/postgres,service_role=arwdDxtm/postgres}` | `rawdDxtm` | `rawdDxtm` |
| `workout_exercises` | on | 1 | `{postgres=arwdDxtm/postgres,anon=arwdDxtm/postgres,authenticated=arwdDxtm/postgres,service_role=arwdDxtm/postgres}` | `rawdDxtm` | `rawdDxtm` |
| `workout_sets` | on | 2 | `{postgres=arwdDxtm/postgres,anon=arxtm/postgres,authenticated=arxtm/postgres,service_role=arwdDxtm/postgres}` | `raxtm` | `raxtm` |
| `workouts` | on | 1 | `{postgres=arwdDxtm/postgres,anon=arwdDxtm/postgres,authenticated=arwdDxtm/postgres,service_role=arwdDxtm/postgres}` | `rawdDxtm` | `rawdDxtm` |
| `creator_payout_summary` (view) | off | 0 | `{postgres=arwdDxtm/postgres,service_role=arwdDxtm/postgres}` | `—` | `—` |
| `referral_code_stats` (view) | off | 0 | `{postgres=arwdDxtm/postgres,service_role=arwdDxtm/postgres}` | `—` | `—` |

**Result:** effective privileges equal the raw ACL on every relation — no hidden PUBLIC or inherited grants. The 9 affected relations are exactly those in the plan (`fuel_entries`, `fuel_targets`, `users`, `messages`, `muscle_states`, `sleep_checks`, `workouts`, `workout_exercises`, `workout_sets`). `nutrition_ledger_events`, `bodyweight_logs`, `muscle_rule_sets`, `muscle_intelligence_events`, `exercise_classifications`: authenticated SELECT only, anon none. Views are `security_invoker=true`, service_role only. No PUBLIC grants on any relation.

## 2. Sequences

- `public` schema: **0 sequences** → sequence privilege check is vacuous today.
- Other schemas: `auth.refresh_tokens_id_seq` (anon/authenticated USAGE: no); `realtime.subscription_id_seq` (anon/authenticated USAGE: yes — outside `public`, out of SEC-P0 scope).

## 3. Functions / RPCs (effective EXECUTE via `has_function_privilege`)

| Function | Security | proconfig | proacl | anon EXECUTE | authenticated EXECUTE | Trigger on |
|---|---|---|---|---|---|---|
| `append_muscle_intelligence_event(p_event jsonb)` | DEFINER | `search_path=public` | `{postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}` | no | yes |  |
| `bump_ai_usage(p_user_id uuid)` | DEFINER | `search_path=public` | `{postgres=X/postgres,service_role=X/postgres}` | no | no |  |
| `confirm_workout_sets(p_payload jsonb)` | DEFINER | `search_path=public` | `{postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}` | no | yes |  |
| `consume_free_coach_call(p_user_id uuid)` | DEFINER | `search_path=public` | `{postgres=X/postgres,service_role=X/postgres}` | no | no |  |
| `consume_free_meal_scan(p_user_id uuid)` | DEFINER | `search_path=""` | `{postgres=X/postgres,service_role=X/postgres}` | no | no |  |
| `consume_meal_scan(p_user_id uuid)` | DEFINER | `search_path=""` | `{postgres=X/postgres,service_role=X/postgres}` | no | no |  |
| `handle_new_user()` | DEFINER | `search_path=""` | `{postgres=X/postgres,service_role=X/postgres}` | no | no | auth.users |
| `mark_first_protocol(p_user_id uuid)` | DEFINER | `search_path=public` | `{postgres=X/postgres,service_role=X/postgres}` | no | no |  |
| `next_muscle_intelligence_seq(p_user_id uuid)` | INVOKER | `search_path=public` | `{postgres=X/postgres,service_role=X/postgres}` | no | no |  |
| `record_streak_checkin(p_user_id uuid, p_date date)` | INVOKER | `search_path=""` | `{=X/postgres,postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}` | **yes** | yes |  |
| `release_free_meal_scan(p_user_id uuid)` | DEFINER | `search_path=""` | `{postgres=X/postgres,service_role=X/postgres}` | no | no |  |
| `release_meal_scan(p_user_id uuid)` | DEFINER | `search_path=""` | `{postgres=X/postgres,service_role=X/postgres}` | no | no |  |
| `seed_muscle_states(p_user_id uuid)` | DEFINER | `search_path=""` | `{postgres=X/postgres,service_role=X/postgres}` | no | no |  |
| `target_muscles_are_valid(muscles text[])` | INVOKER | `search_path=""` | `{=X/postgres,postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}` | **yes** | yes |  |
| `touch_muscle_state()` | INVOKER | `search_path=""` | `{=X/postgres,postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}` | **yes** | yes | muscle_states |
| `touch_workout_lock()` | INVOKER | `search_path=public` | `{postgres=X/postgres,service_role=X/postgres}` | no | no | workouts |
| `void_workout_set(p_voided_event_id uuid, p_reason text, p_idempotency_key text, p_workout_id uuid)` | DEFINER | `search_path=public` | `{postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}` | no | yes |  |

- PUBLIC EXECUTE exists only on `record_streak_checkin`, `target_muscles_are_valid`, `touch_muscle_state` (matches plan §1.3).
- `record_streak_checkin` is SECURITY INVOKER, takes arbitrary `p_user_id`, does not reference `auth.uid()`; relies on `users` RLS.
- All SECURITY DEFINER functions pin `search_path` (`public` or `""`); none use `public, pg_temp` yet (P1 template applies to new N1 RPCs).
- All 17 functions and all 24 relations are owned by `postgres`.

## 4. `pg_default_acl` — global vs schema-specific (SEC-01)

**Global rows (`defaclnamespace = 0`): 0.** All entries are schema-specific:

| defaclrole | schema | objtype | defaclacl |
|---|---|---|---|
| postgres | public | S | `{postgres=rwU/postgres,anon=rwU/postgres,authenticated=rwU/postgres,service_role=rwU/postgres}` |
| postgres | public | f | `{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}` |
| postgres | public | r | `{postgres=arwdDxtm/postgres,anon=arwdDxtm/postgres,authenticated=arwdDxtm/postgres,service_role=arwdDxtm/postgres}` |
| postgres | storage | S | `{postgres=rwU/postgres,anon=rwU/postgres,authenticated=rwU/postgres,service_role=rwU/postgres}` |
| postgres | storage | f | `{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}` |
| postgres | storage | r | `{postgres=arwdDxtm/postgres,anon=arwdDxtm/postgres,authenticated=arwdDxtm/postgres,service_role=arwdDxtm/postgres}` |
| supabase_admin | public | S | `{postgres=rwU/supabase_admin,anon=rwU/supabase_admin,authenticated=rwU/supabase_admin,service_role=rwU/supabase_admin}` |
| supabase_admin | public | f | `{postgres=X/supabase_admin,anon=X/supabase_admin,authenticated=X/supabase_admin,service_role=X/supabase_admin}` |
| supabase_admin | public | r | `{postgres=arwdDxtm/supabase_admin,anon=arwdDxtm/supabase_admin,authenticated=arwdDxtm/supabase_admin,service_role=arwdDxtm/supabase_admin}` |
| supabase_admin | extensions | S | `{postgres=r*w*U*/supabase_admin}` |
| supabase_admin | extensions | f | `{postgres=X*/supabase_admin}` |
| supabase_admin | extensions | r | `{postgres=a*r*w*d*D*x*t*m*/supabase_admin}` |
| supabase_admin | realtime | S | `{postgres=rwU/supabase_admin,dashboard_user=rwU/supabase_admin}` |
| supabase_admin | realtime | f | `{postgres=X/supabase_admin,dashboard_user=X/supabase_admin}` |
| supabase_admin | realtime | r | `{postgres=a*r*wdDxtm/supabase_admin,dashboard_user=arwdDxtm/supabase_admin}` |
| supabase_admin | graphql_public | S | `{postgres=rwU/supabase_admin,anon=rwU/supabase_admin,authenticated=rwU/supabase_admin,service_role=rwU/supabase_admin}` |
| supabase_admin | graphql_public | f | `{postgres=X/supabase_admin,anon=X/supabase_admin,authenticated=X/supabase_admin,service_role=X/supabase_admin}` |
| supabase_admin | graphql_public | r | `{postgres=arwdDxtm/supabase_admin,anon=arwdDxtm/supabase_admin,authenticated=arwdDxtm/supabase_admin,service_role=arwdDxtm/supabase_admin}` |
| supabase_admin | graphql | S | `{postgres=rwU/supabase_admin,anon=rwU/supabase_admin,authenticated=rwU/supabase_admin,service_role=rwU/supabase_admin}` |
| supabase_admin | graphql | f | `{postgres=X/supabase_admin,anon=X/supabase_admin,authenticated=X/supabase_admin,service_role=X/supabase_admin}` |
| supabase_admin | graphql | r | `{postgres=arwdDxtm/supabase_admin,anon=arwdDxtm/supabase_admin,authenticated=arwdDxtm/supabase_admin,service_role=arwdDxtm/supabase_admin}` |
| supabase_auth_admin | auth | S | `{postgres=rwU/supabase_auth_admin,dashboard_user=rwU/supabase_auth_admin}` |
| supabase_auth_admin | auth | f | `{postgres=X/supabase_auth_admin,dashboard_user=X/supabase_auth_admin}` |
| supabase_auth_admin | auth | r | `{postgres=arwdDxtm/supabase_auth_admin,dashboard_user=arwdDxtm/supabase_auth_admin}` |

`public` entries (6): for both `postgres` and `supabase_admin` — tables `r`: anon/authenticated `arwdDxtm`; functions `f`: anon/authenticated `X` (no PUBLIC entry stored); sequences `S`: anon/authenticated `rwU`.

**SEC-01 implications (PostgreSQL 17 docs, ALTER DEFAULT PRIVILEGES):** "Default privileges that are specified per-schema are added to whatever the global default privileges are … you cannot revoke privileges per-schema if they are granted globally (either by default, or according to a previous ALTER DEFAULT PRIVILEGES command that did not specify a schema)."
1. The built-in global default grants EXECUTE on new functions to PUBLIC. The plan's `ALTER DEFAULT PRIVILEGES … IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon` can remove the schema-level `anon` grant but **cannot remove the built-in PUBLIC EXECUTE**, so future functions may still be executable by PUBLIC (hence by anon/authenticated). The corrected migration must handle the PUBLIC function default globally (`ALTER DEFAULT PRIVILEGES FOR ROLE <creator>` without `IN SCHEMA`, accounting for the effect on other schemas) and verify on a disposable DB by actually creating a test function.
2. `postgres` is **not** superuser and **not** a member of `supabase_admin` → `ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin …` in a migration run as `postgres` is expected to fail with a permission error. Since every `public` relation/function is owned by `postgres`, the `supabase_admin` rows only matter for objects `supabase_admin` itself creates (dashboard/platform). Needs a disposable-DB test and an explicit decision; do not silently expand scope.
3. Table/sequence anon/authenticated defaults in `public` are schema-level grants, so `IN SCHEMA public` revocation is effective for them (verify on disposable DB).

## 5. RLS policies (`public`)

| Table | Policy | Roles | Cmd | USING | WITH CHECK |
|---|---|---|---|---|---|
| `bodyweight_logs` | users read own bodyweight logs | {authenticated} | SELECT | (( SELECT auth.uid() AS uid) = user_id) |  |
| `exercise_classifications` | users read exercise classifications | {authenticated} | SELECT | true |  |
| `fuel_entries` | users manage own fuel entries | {authenticated} | ALL | (auth.uid() = user_id) | (auth.uid() = user_id) |
| `fuel_targets` | users manage own fuel target | {authenticated} | ALL | (auth.uid() = user_id) | (auth.uid() = user_id) |
| `messages` | Users can delete their own messages | {authenticated} | DELETE | (auth.uid() = user_id) |  |
| `messages` | Users can insert their own messages | {authenticated} | INSERT |  | (auth.uid() = user_id) |
| `messages` | Users can view their own messages | {authenticated} | SELECT | (auth.uid() = user_id) |  |
| `muscle_intelligence_events` | users read own muscle intelligence events | {authenticated} | SELECT | (( SELECT auth.uid() AS uid) = user_id) |  |
| `muscle_rule_sets` | users read muscle rule sets | {authenticated} | SELECT | true |  |
| `muscle_states` | users manage own muscle states | {authenticated} | ALL | (auth.uid() = user_id) | (auth.uid() = user_id) |
| `nutrition_ledger_events` | users read own nutrition ledger events | {authenticated} | SELECT | (( SELECT auth.uid() AS uid) = user_id) |  |
| `sleep_checks` | users manage own sleep checks | {authenticated} | ALL | (auth.uid() = user_id) | (auth.uid() = user_id) |
| `users` | users manage own profile | {authenticated} | ALL | (auth.uid() = id) | (auth.uid() = id) |
| `workout_exercises` | users manage own workout exercises | {authenticated} | ALL | (EXISTS ( SELECT 1 FROM workouts w WHERE ((w.id = workout_exercises.workout_id) AND (w.user_id = auth.uid())))) | (EXISTS ( SELECT 1 FROM workouts w WHERE ((w.id = workout_exercises.workout_id) AND (w.user_id = auth.uid())))) |
| `workout_sets` | users insert own unconfirmed workout sets | {authenticated} | INSERT |  | ((( SELECT auth.uid() AS uid) = user_id) AND (EXISTS ( SELECT 1 FROM workouts w WHERE ((w.id = workout_sets.workout_id) AND (w.user_id = ( SELECT auth.uid() AS uid))))) AND (EXISTS ( SELECT 1 FROM workout_exercises e WHERE ((e.id = workout_sets.workout_exercise_id) AND (e.workout_id = workout_sets.workout_id)))) AND ((confirmation_state IS NULL) OR (confirmation_state = 'unconfirmed'::text))) |
| `workout_sets` | users read own workout sets | {authenticated} | SELECT | ((( SELECT auth.uid() AS uid) = user_id) AND (EXISTS ( SELECT 1 FROM workouts w WHERE ((w.id = workout_sets.workout_id) AND (w.user_id = ( SELECT auth.uid() AS uid)))))) |  |
| `workouts` | users manage own workouts | {authenticated} | ALL | (auth.uid() = user_id) | (auth.uid() = user_id) |

No policies target `anon`. No table has `FORCE ROW LEVEL SECURITY`. `nutrition_ledger_events`, `bodyweight_logs`, `fuel_entries`, `fuel_targets`, `users` have **no user triggers** (no append-only trigger on the ledger yet — N1 scope).

## 6. Columns & constraints

#### `nutrition_ledger_events`
Columns: `event_id` uuid; `user_id` uuid; `event_type` text; `recorded_at` timestamp with time zone; `seq` bigint; `idempotency_key` text; `local_date` date; `timezone` text DEFAULT 'America/Bogota'::text; `source` text; `nutrition_rule_set_version` text; `payload` jsonb DEFAULT '{}'::jsonb

- CHECK `nutrition_ledger_events_event_type_check`: CHECK ((event_type = ANY (ARRAY['meal_logged'::text, 'meal_corrected'::text, 'meal_voided'::text, 'macro_target_set'::text, 'weigh_in_logged'::text])))
- CHECK `nutrition_ledger_events_seq_check`: CHECK ((seq > 0))
- CHECK `nutrition_ledger_events_source_check`: CHECK ((source = ANY (ARRAY['player_confirmed'::text, 'coach'::text, 'import'::text, 'legacy'::text, 'ai'::text, 'system'::text])))
- FK `nutrition_ledger_events_user_id_fkey`: FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
- PK `nutrition_ledger_events_pkey`: PRIMARY KEY (event_id)
- UNIQUE `nutrition_ledger_events_idempotency_key`: UNIQUE (user_id, idempotency_key)
- UNIQUE `nutrition_ledger_events_order_key`: UNIQUE (user_id, recorded_at, seq)

#### `bodyweight_logs`
Columns: `id` uuid; `user_id` uuid; `local_date` date; `timezone` text DEFAULT 'America/Bogota'::text; `weight_kg` numeric(5,2); `recorded_at` timestamp with time zone; `ledger_event_id` uuid

- CHECK `bodyweight_logs_weight_kg_check`: CHECK ((weight_kg > (0)::numeric))
- FK `bodyweight_logs_ledger_event_id_fkey`: FOREIGN KEY (ledger_event_id) REFERENCES nutrition_ledger_events(event_id) ON DELETE SET NULL
- FK `bodyweight_logs_user_id_fkey`: FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
- PK `bodyweight_logs_pkey`: PRIMARY KEY (id)
- UNIQUE `bodyweight_logs_user_date_key`: UNIQUE (user_id, local_date)

#### `fuel_entries`
Columns: `id` uuid DEFAULT gen_random_uuid(); `user_id` uuid; `date` date; `slot` text; `name` text; `calories` integer; `protein_g` integer DEFAULT 0; `carbs_g` integer DEFAULT 0; `fat_g` integer DEFAULT 0; `grams` integer; `source` text DEFAULT 'text'::text; `created_at` timestamp with time zone DEFAULT timezone('utc'::text, now())

- CHECK `fuel_entries_calories_check`: CHECK ((calories >= 0))
- CHECK `fuel_entries_carbs_g_check`: CHECK ((carbs_g >= 0))
- CHECK `fuel_entries_fat_g_check`: CHECK ((fat_g >= 0))
- CHECK `fuel_entries_grams_check`: CHECK (((grams IS NULL) OR (grams >= 0)))
- CHECK `fuel_entries_protein_g_check`: CHECK ((protein_g >= 0))
- CHECK `fuel_entries_slot_check`: CHECK ((slot = ANY (ARRAY['breakfast'::text, 'lunch'::text, 'dinner'::text, 'snack'::text, 'pre_workout'::text, 'post_workout'::text])))
- CHECK `fuel_entries_source_check`: CHECK ((source = ANY (ARRAY['text'::text, 'template'::text, 'manual'::text, 'photo'::text])))
- FK `fuel_entries_user_id_fkey`: FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
- PK `fuel_entries_pkey`: PRIMARY KEY (id)

#### `fuel_targets`
Columns: `user_id` uuid; `calories` integer; `protein_g` integer; `carbs_g` integer; `fat_g` integer; `updated_at` timestamp with time zone DEFAULT now()

- CHECK `fuel_targets_calories_check`: CHECK ((calories >= 0))
- CHECK `fuel_targets_carbs_g_check`: CHECK ((carbs_g >= 0))
- CHECK `fuel_targets_fat_g_check`: CHECK ((fat_g >= 0))
- CHECK `fuel_targets_protein_g_check`: CHECK ((protein_g >= 0))
- FK `fuel_targets_user_id_fkey`: FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
- PK `fuel_targets_pkey`: PRIMARY KEY (user_id)

#### `users`
Columns: `id` uuid; `objective` text DEFAULT 'General Health'::text; `weight_kg` double precision; `height_cm` double precision; `age` integer; `current_streak` integer DEFAULT 0; `last_streak_date` date; `created_at` timestamp with time zone DEFAULT now(); `display_name` text; `experience` text DEFAULT 'intermediate'::text; `equipment` text[] DEFAULT ARRAY['full_gym'::text, 'dumbbells'::text, 'bodyweight'::text]; `session_minutes` integer DEFAULT 45; `biological_sex` text

- CHECK `users_age_check`: CHECK (((age IS NULL) OR ((age >= 13) AND (age <= 100))))
- CHECK `users_biological_sex_check`: CHECK (((biological_sex IS NULL) OR (biological_sex = ANY (ARRAY['male'::text, 'female'::text]))))
- CHECK `users_current_streak_check`: CHECK ((current_streak >= 0))
- CHECK `users_equipment_values_check`: CHECK (((equipment <@ ARRAY['full_gym'::text, 'dumbbells'::text, 'bodyweight'::text]) AND (cardinality(equipment) >= 1)))
- CHECK `users_experience_check`: CHECK ((experience = ANY (ARRAY['beginner'::text, 'intermediate'::text, 'advanced'::text])))
- CHECK `users_height_cm_check`: CHECK (((height_cm IS NULL) OR ((height_cm >= (80)::double precision) AND (height_cm <= (260)::double precision))))
- CHECK `users_objective_check`: CHECK ((objective = ANY (ARRAY['Hypertrophy'::text, 'Strength'::text, 'Marathon'::text, 'Fat Loss'::text, 'General Health'::text])))
- CHECK `users_session_minutes_check`: CHECK ((session_minutes = ANY (ARRAY[30, 45, 60])))
- CHECK `users_weight_kg_check`: CHECK (((weight_kg IS NULL) OR ((weight_kg >= (20)::double precision) AND (weight_kg <= (400)::double precision))))
- FK `users_id_fkey`: FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE
- PK `users_pkey`: PRIMARY KEY (id)

Notes for N1: `users` has no `nutrition_restrictive_ineligible` column yet; `fuel_entries.protein_g/carbs_g/fat_g` are `NOT NULL DEFAULT 0` (legacy missing-macro-as-zero behavior the spec forbids for V1 completeness); `fuel_targets` has only `>= 0` CHECKs (no safety floor).

Row counts: users 32 (plan baseline said 31), fuel_entries 37, fuel_targets 0, nutrition_ledger_events 0, bodyweight_logs 0, muscle_rule_sets 1.

## 7. Applied migrations (`supabase_migrations.schema_migrations`, latest 15 of 25)

| version | name |
|---|---|
| 20261223020640 | creator_referral_registry |
| 20261222005728 | expand_exercise_classifications_smart_fit |
| 20261222003436 | allow_account_delete_cascade_on_workouts |
| 20261221211029 | harden_workout_lock_and_unilateral_sets |
| 20261221064548 | exercise_classification_registry |
| 20261221064544 | server_write_rpc_and_workout_lock |
| 20261221062910 | revoke_workout_sets_client_mutating_grants |
| 20261221062010 | workout_sets_phase3_capture |
| 20261221062003 | macro_intelligence_ledger |
| 20261221061957 | muscle_intelligence_ledger |
| 20261221061950 | rule_set_registry |
| 20261210224648 | workout_sets |
| 20261130001056 | meal_scan_free |
| 20261124073000 | meal_scan_usage |
| 20261124065000 | referral_attributions |

## 8. SEC-01 – SEC-05 status against this baseline

| Finding | Baseline evidence | Status |
|---|---|---|
| **SEC-01** global vs schema default privileges | 0 global rows; 6 schema-specific `public` rows; built-in PUBLIC EXECUTE on functions cannot be revoked per schema; `postgres` cannot alter `supabase_admin` defaults | **Open — plan §4.1 step 5 needs correction** |
| **SEC-02** effective permissions | Effective = raw ACL everywhere; no PUBLIC table grants; no column ACLs | Baseline captured; post-migration verification must reuse `has_*_privilege` |
| **SEC-03** supported-client compatibility & authorization tests | Shipped-client CRUD documented in plan §5; no tests executed here | **Not executed** (engineering step) |
| **SEC-04** pre-migration baseline & tested recovery | This capture is the baseline; rollback SQL in plan §7 untested | Baseline done; recovery test pending on disposable DB |
| **SEC-05** legacy write paths / authenticated bypass | `authenticated` holds INSERT/UPDATE/DELETE on `fuel_entries`, `fuel_targets`, `users` (direct PostgREST writes, RLS own-row only); ledger has no append-only trigger; `record_streak_checkin` executable by PUBLIC/anon | **Open — N1 must prove legacy paths cannot bypass ledger/safety gates** |

## 9. Drift vs `ZYNC-DB-SEC-REM-V1`

- **Privilege drift: none.** All 24 relations, the 9 affected tables, function grants, and default ACLs match the plan.
- Non-privilege observations (reported, **not** scope expansion): `users` row count 32 vs 31; repo file `0008_custom_routines.sql` has no live tables and is not recorded in `schema_migrations`; later migration filenames differ from recorded versions.
- Newly surfaced SEC-01 facts (global-vs-schema semantics and `supabase_admin` role limitation) are corrections to the plan's default-privilege step, not new production objects.

## 10. Repository baseline (`anomalystudio80-create/zync-fitness`, read via GitHub API)

- Default branch is **`release/1.1.0`** (no `main` branch exists), head `aa41dea4e99ea4d20dfacf1f95ee335d979a339a`.
- Dev branch `cursor/body-map-redesign-6ae2` head `4e4336a6f82a1661eda89efd988b169602c34f78` (merge of PR #21, 2026-12-22 21:06 Bogota). **No newer commits**; open PR #1 from this branch still at `4e4336a`.
- `supabase/migrations/` on dev branch (25 files): `0001_init.sql`, `0002_profile_prefs.sql`, `0003_biological_sex.sql`, `0004_messages.sql`, `0005_fuel.sql`, `0006_sleep.sql`, `0007_ai_usage.sql`, `0008_custom_routines.sql`, `20261110030258_revoke_public_security_definer_execute.sql`, `20261110030503_premium_entitlements.sql`, `20261120035925_harden_ai_usage_grants_and_search_path.sql`, `20261124065000_referral_attributions.sql`, `20261124073000_meal_scan_usage.sql`, `20261130001056_meal_scan_free.sql`, `20261210224100_workout_sets.sql`, `20261220000500_rule_set_registry.sql`, `20261220001000_muscle_intelligence_ledger.sql`, `20261220002000_macro_intelligence_ledger.sql`, `20261220003000_workout_sets_phase3_capture.sql`, `20261221001000_server_write_rpc_and_workout_lock.sql`, `20261221002000_exercise_classification_registry.sql`, `20261221003000_harden_workout_lock_and_unilateral_sets.sql`, `20261221004000_allow_account_delete_cascade_on_workouts.sql`, `20261221005000_expand_exercise_classifications_smart_fit.sql`, `20261222001000_creator_referral_registry.sql`.
- Latest migration file: `supabase/migrations/20261222001000_creator_referral_registry.sql`. New migrations must sort after `20261222001000`; since live history records versions up to `20261223020640`, use timestamps after `20261223020640` (e.g. `20261224…`).
