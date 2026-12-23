-- Phase N1: Nutrition Intelligence V1 infrastructure (v1.0-rc3).
--
-- NOT APPLIED LIVE. Isolated / non-production only.
-- Does NOT enable restrictive_targets_rd_approved (must remain false).
-- Does NOT enable adaptive TDEE or AI calorie prescriptions (NPD-1).
--
-- Depends on SEC-P0 (20261223120000) having locked default privileges so
-- new tables/functions do not inherit anon ALL / PUBLIC EXECUTE.

-- NOT APPLIED LIVE

begin;

-- ===========================================================================
-- 1. Nutrition rule-set registry
-- ===========================================================================
create table if not exists public.nutrition_rule_sets (
  version text primary key,
  snapshot_schema_version integer not null default 1,
  min_weekly_sufficient_days integer not null default 4,
  min_daily_kcal_floor integer not null default 1400,
  bmr_floor_factor numeric(4,2) not null default 1.10,
  restrictive_targets_rd_approved boolean not null default false,
  rd_signoff_ref text,
  notes text,
  created_at timestamptz not null default now()
);

insert into public.nutrition_rule_sets (
  version, snapshot_schema_version, min_weekly_sufficient_days,
  min_daily_kcal_floor, bmr_floor_factor, restrictive_targets_rd_approved,
  rd_signoff_ref, notes
) values (
  'nutrition-rules-1.1.0',
  1,
  4,
  1400,
  1.10,
  false,
  null,
  'V1.1 N1 seed. restrictive_targets_rd_approved MUST remain false until RD/CSSD sign-off (NPD-3). Adaptive TDEE disabled (NPD-1).'
)
on conflict (version) do nothing;

alter table public.nutrition_rule_sets enable row level security;

drop policy if exists "authenticated read nutrition rule sets" on public.nutrition_rule_sets;
create policy "authenticated read nutrition rule sets"
  on public.nutrition_rule_sets for select to authenticated
  using (true);

revoke all on table public.nutrition_rule_sets from public, anon, authenticated;
grant select on table public.nutrition_rule_sets to authenticated;
grant all on table public.nutrition_rule_sets to postgres, service_role;

-- ===========================================================================
-- 2. Extend nutrition_ledger_events (append-only)
-- ===========================================================================
alter table public.nutrition_ledger_events
  drop constraint if exists nutrition_ledger_events_event_type_check;

alter table public.nutrition_ledger_events
  add constraint nutrition_ledger_events_event_type_check
  check (event_type in (
    'meal_logged',
    'meal_corrected',
    'meal_voided',
    'meal_restored',
    'macro_target_set',
    'weigh_in_logged',
    'day_status_marked'
  ));

alter table public.nutrition_ledger_events
  add column if not exists payload_hash text;

alter table public.nutrition_ledger_events
  add column if not exists meal_id uuid;

alter table public.nutrition_ledger_events
  add column if not exists meal_revision integer;

update public.nutrition_ledger_events
   set payload_hash = coalesce(payload_hash, encode(digest(convert_to(payload::text, 'UTF8'), 'sha256'), 'hex'))
 where payload_hash is null;

alter table public.nutrition_ledger_events
  alter column payload_hash set not null;

alter table public.nutrition_ledger_events
  drop constraint if exists nutrition_ledger_events_rule_set_fk;

alter table public.nutrition_ledger_events
  add constraint nutrition_ledger_events_rule_set_fk
  foreign key (nutrition_rule_set_version)
  references public.nutrition_rule_sets (version);

create unique index if not exists nutrition_ledger_meal_revision_key
  on public.nutrition_ledger_events (user_id, meal_id, meal_revision)
  where meal_id is not null;

create or replace function public.nutrition_ledger_immutable()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'UPDATE' then
    raise exception 'nutrition_ledger_events is append-only'
      using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then
    if pg_trigger_depth() = 1 and exists (
      select 1 from public.users u where u.id = old.user_id
    ) then
      raise exception 'nutrition_ledger_events is append-only'
        using errcode = '42501';
    end if;
    return old;
  end if;
  return null;
end;
$$;

drop trigger if exists nutrition_ledger_events_immutable on public.nutrition_ledger_events;
create trigger nutrition_ledger_events_immutable
  before update or delete on public.nutrition_ledger_events
  for each row execute function public.nutrition_ledger_immutable();

revoke all on function public.nutrition_ledger_immutable() from public, anon, authenticated;
grant execute on function public.nutrition_ledger_immutable() to postgres, service_role;

create index if not exists idx_bodyweight_logs_ledger_event_id
  on public.bodyweight_logs (ledger_event_id);

alter table public.fuel_entries
  add column if not exists ledger_meal_id uuid;

-- ===========================================================================
-- 3. Food catalog (SELECT-only). License CHECK includes spec + execution tags.
-- ===========================================================================
create table if not exists public.food_catalog_items (
  food_id text primary key,
  catalog_version text not null default 'latam-cat-1.0.0',
  canonical_name_en text not null,
  canonical_name_es text not null,
  region_tags text[] not null default '{}',
  aliases_es text[] not null default '{}',
  preparation_method text not null default 'unknown',
  kcal_per_100g numeric(7,2) not null check (kcal_per_100g >= 0),
  protein_g_per_100g numeric(6,2) check (protein_g_per_100g >= 0),
  carbs_g_per_100g numeric(6,2) check (carbs_g_per_100g >= 0),
  fat_g_per_100g numeric(6,2) check (fat_g_per_100g >= 0),
  household_units jsonb not null default '[]'::jsonb,
  composition_source text not null,
  source_ref_code text,
  license_tag text not null check (license_tag in (
    'usda_cc0',
    'public_domain_cc0',
    'icbf_authorized',
    'zync_recipe_cc0',
    'zync_decomposed_cc0',
    'user_transcribed_label'
  )),
  updated_at timestamptz not null default now()
);

insert into public.food_catalog_items (
  food_id, catalog_version, canonical_name_en, canonical_name_es,
  region_tags, preparation_method, kcal_per_100g, protein_g_per_100g,
  carbs_g_per_100g, fat_g_per_100g, household_units, composition_source,
  source_ref_code, license_tag
) values (
  'usda:171077',
  'latam-cat-1.0.0',
  'Chicken, broiler, breast, meat only, cooked, roasted',
  'Pechuga de pollo asada',
  array['LATAM', 'CO'],
  'grilled',
  165.00,
  31.00,
  0.00,
  3.60,
  '[{"unit":"unidad","label_es":"1 pechuga (120 g)","grams":120}]'::jsonb,
  'usda_fdc_foundation',
  '171077',
  'usda_cc0'
), (
  'zync:arepa-maiz-blanco-asada',
  'latam-cat-1.0.0',
  'White corn arepa, grilled',
  'Arepa de maíz blanco asada',
  array['CO', 'LATAM'],
  'grilled',
  218.00,
  5.50,
  44.00,
  2.20,
  '[{"unit":"unidad","label_es":"1 arepa (100 g)","grams":100}]'::jsonb,
  'zync_decomposed_cc0',
  null,
  'zync_recipe_cc0'
)
on conflict (food_id) do nothing;

alter table public.food_catalog_items enable row level security;

drop policy if exists "authenticated read food catalog" on public.food_catalog_items;
create policy "authenticated read food catalog"
  on public.food_catalog_items for select to authenticated using (true);

revoke all on table public.food_catalog_items from public, anon, authenticated;
grant select on table public.food_catalog_items to authenticated;
grant all on table public.food_catalog_items to postgres, service_role;

-- Server-issued scan sessions (NDI-04b). No client DML.
create table if not exists public.meal_scan_sessions (
  scan_id uuid primary key,
  user_id uuid not null references public.users (id) on delete cascade,
  scanner_model_version text not null,
  scanner_prompt_version text not null,
  created_at timestamptz not null default now()
);
alter table public.meal_scan_sessions enable row level security;
revoke all on table public.meal_scan_sessions from public, anon, authenticated;
grant all on table public.meal_scan_sessions to postgres, service_role;

-- ===========================================================================
-- 4. Meal memories + insight acknowledgements
-- ===========================================================================
create table if not exists public.meal_memories (
  meal_memory_id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  default_slot text check (default_slot in ('breakfast','lunch','dinner','snack','pre_workout','post_workout')),
  items jsonb not null,
  use_count integer not null default 0 check (use_count >= 0),
  last_used_at timestamptz,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.meal_memories enable row level security;
drop policy if exists "users read own meal memories" on public.meal_memories;
create policy "users read own meal memories"
  on public.meal_memories for select to authenticated
  using ((select auth.uid()) = user_id);
revoke all on table public.meal_memories from public, anon, authenticated;
grant select on table public.meal_memories to authenticated;
grant all on table public.meal_memories to postgres, service_role;

create table if not exists public.insight_acknowledgements (
  user_id uuid not null references public.users (id) on delete cascade,
  insight_id text not null,
  evidence_fingerprint text not null,
  status text not null check (status in ('acknowledged', 'dismissed')),
  snoozed_until timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, insight_id)
);

alter table public.insight_acknowledgements enable row level security;
drop policy if exists "users read own insight acknowledgements" on public.insight_acknowledgements;
create policy "users read own insight acknowledgements"
  on public.insight_acknowledgements for select to authenticated
  using ((select auth.uid()) = user_id);
revoke all on table public.insight_acknowledgements from public, anon, authenticated;
grant select on table public.insight_acknowledgements to authenticated;
grant all on table public.insight_acknowledgements to postgres, service_role;

-- ===========================================================================
-- 5. users columns + safety trigger (cannot silently clear ineligible)
-- ===========================================================================
alter table public.users
  add column if not exists calorie_visibility_mode text not null default 'standard';
alter table public.users
  add column if not exists timezone text not null default 'America/Bogota';
alter table public.users
  add column if not exists nutrition_restrictive_ineligible boolean not null default true;
alter table public.users
  add column if not exists nutrition_safety_attested_at timestamptz;

do $$
begin
  alter table public.users
    add constraint users_calorie_visibility_mode_check
    check (calorie_visibility_mode in ('standard', 'macros_only', 'qualitative'));
exception
  when duplicate_object then null;
end $$;

create or replace function public.protect_nutrition_safety_columns()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  if current_setting('zync.allow_safety_attestation_write', true) = 'true' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.nutrition_restrictive_ineligible is distinct from true
       or new.nutrition_safety_attested_at is not null then
      raise exception 'nutrition_restrictive_ineligible can only be updated via set_nutrition_safety_attestation'
        using errcode = '42501';
    end if;
    return new;
  end if;
  if new.nutrition_restrictive_ineligible is distinct from old.nutrition_restrictive_ineligible
     or new.nutrition_safety_attested_at is distinct from old.nutrition_safety_attested_at then
    raise exception 'nutrition_restrictive_ineligible can only be updated via set_nutrition_safety_attestation'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists users_protect_nutrition_safety on public.users;
create trigger users_protect_nutrition_safety
  before insert or update on public.users
  for each row execute function public.protect_nutrition_safety_columns();

revoke all on function public.protect_nutrition_safety_columns() from public, anon;
grant execute on function public.protect_nutrition_safety_columns() to authenticated, postgres, service_role;

-- ===========================================================================
-- 6. Legacy fuel_targets cannot bypass NPD-3 / 1200 kcal floor
-- ===========================================================================
create or replace function public.nutrition_maintenance_ref_kcal(p_user_id uuid)
returns integer
language plpgsql
stable
security invoker
set search_path = public, pg_temp
as $$
declare
  v_u public.users%rowtype;
  v_bmr numeric;
  v_floor integer;
  v_baseline numeric;
  v_offset numeric;
begin
  select * into v_u from public.users where id = p_user_id;
  if not found then
    return null;
  end if;
  if v_u.weight_kg is null or v_u.height_cm is null or v_u.age is null then
    return null;
  end if;
  v_offset := case when v_u.biological_sex = 'female' then -161 else 5 end;
  v_bmr := 10 * v_u.weight_kg + 6.25 * v_u.height_cm - 5 * v_u.age + v_offset;
  v_floor := greatest(1400, round(v_bmr * 1.10)::integer);
  v_baseline := v_bmr * 1.375;
  return (round(greatest(v_floor, v_baseline) / 10.0) * 10)::integer;
end;
$$;

revoke all on function public.nutrition_maintenance_ref_kcal(uuid) from public, anon;
grant execute on function public.nutrition_maintenance_ref_kcal(uuid) to authenticated, postgres, service_role;

create or replace function public.guard_legacy_fuel_targets()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_u public.users%rowtype;
  v_rd boolean;
  v_maint integer;
  v_recon integer;
begin
  select * into v_u from public.users where id = new.user_id;
  if not found then
    raise exception '403 unauthenticated' using errcode = '42501';
  end if;

  select restrictive_targets_rd_approved into v_rd
    from public.nutrition_rule_sets
   where version = 'nutrition-rules-1.1.0';
  v_rd := coalesce(v_rd, false);

  if new.calories < 1200 then
    raise exception '403 custom_kcal_floor' using errcode = 'P0001';
  end if;

  if new.protein_g < 0 or new.carbs_g < 0 or new.fat_g < 0 then
    raise exception '400 infeasible_macros' using errcode = 'P0001';
  end if;

  v_maint := public.nutrition_maintenance_ref_kcal(new.user_id);

  if v_u.age is null or v_u.age < 18 or v_u.nutrition_restrictive_ineligible then
    if v_maint is null or new.calories < v_maint then
      raise exception '403 restrictive_target_blocked age_unknown_or_vulnerable'
        using errcode = 'P0001';
    end if;
  end if;

  if v_rd is not true and (v_maint is null or new.calories < v_maint) then
    raise exception '403 restrictive_target_blocked rd_review_pending'
      using errcode = 'P0001';
  end if;

  v_recon := 4 * new.protein_g + 4 * new.carbs_g + 9 * new.fat_g;
  if abs(v_recon - new.calories) > 5 then
    raise exception '400 infeasible_macros'
      using errcode = 'P0001';
  end if;

  return new;
end;
$$;

drop trigger if exists fuel_targets_nutrition_safety on public.fuel_targets;
create trigger fuel_targets_nutrition_safety
  before insert or update on public.fuel_targets
  for each row execute function public.guard_legacy_fuel_targets();

revoke all on function public.guard_legacy_fuel_targets() from public, anon;
grant execute on function public.guard_legacy_fuel_targets() to authenticated, postgres, service_role;

-- ===========================================================================
-- 7. Helpers
-- ===========================================================================
create or replace function public.nutrition_require_uid()
returns uuid
language plpgsql
stable
security invoker
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'unauthenticated' using errcode = '42501';
  end if;
  return v_uid;
end;
$$;

create or replace function public.nutrition_payload_hash(p jsonb)
returns text
language sql
immutable
set search_path = public, pg_temp
as $$
  select encode(digest(convert_to(coalesce(p, '{}'::jsonb)::text, 'UTF8'), 'sha256'), 'hex');
$$;

create or replace function public.nutrition_next_seq(p_user_id uuid)
returns bigint
language sql
stable
set search_path = public, pg_temp
as $$
  select coalesce(max(seq), 0) + 1
  from public.nutrition_ledger_events
  where user_id = p_user_id;
$$;

create or replace function public.nutrition_validate_timezone(p_tz text)
returns void
language plpgsql
stable
set search_path = public, pg_temp
as $$
begin
  perform now() at time zone p_tz;
exception
  when others then
    raise exception '400 invalid_timezone' using errcode = '22023';
end;
$$;

create or replace function public.nutrition_validate_local_date(p_date date, p_tz text)
returns void
language plpgsql
stable
set search_path = public, pg_temp
as $$
declare
  v_today date;
begin
  perform public.nutrition_validate_timezone(p_tz);
  v_today := (timezone('utc', now()) at time zone p_tz)::date;
  if p_date < (v_today - 365) or p_date > (v_today + 1) then
    raise exception '400 local_date_out_of_bounds' using errcode = '22023';
  end if;
end;
$$;

create or replace function public.nutrition_derive_item(p_item jsonb, p_user_id uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public, pg_temp
as $$
declare
  v_claim text := coalesce(p_item->>'source_type', 'user_manual');
  v_conf text := coalesce(p_item->>'confirmation_state', 'unconfirmed');
  v_prec text := coalesce(p_item->>'measurement_precision', 'unknown');
  v_food text := p_item->>'food_id';
  v_cat public.food_catalog_items%rowtype;
  v_kcal numeric := (p_item->>'calories')::numeric;
  v_p numeric := nullif(p_item->>'protein_g', '')::numeric;
  v_c numeric := nullif(p_item->>'carbs_g', '')::numeric;
  v_f numeric := nullif(p_item->>'fat_g', '')::numeric;
  v_g numeric := nullif(p_item->>'grams', '')::numeric;
  v_source text;
  v_class text;
  v_complete text;
  v_scan uuid;
  v_scale numeric;
  v_tol boolean;
  v_atw boolean;
  v_out jsonb;
begin
  if v_kcal is null or v_kcal < 0 then
    raise exception '400 calories_required' using errcode = '22023';
  end if;
  if v_p < 0 or v_c < 0 or v_f < 0 then
    raise exception '400 infeasible_macros' using errcode = '22023';
  end if;
  if v_g is not null and v_g <= 0 then
    raise exception '400 invalid_payload' using errcode = '22023';
  end if;
  v_complete := case
    when v_p is not null and v_c is not null and v_f is not null then 'full_macros'
    else 'calories_only_missing_macros'
  end;

  if v_conf = 'unconfirmed' then
    v_source := v_claim;
    v_class := 'E4_unconfirmed_estimate';
  elsif v_claim in ('ai_photo', 'ai_text') then
    v_scan := nullif(p_item #>> '{scan_id}', '')::uuid;
    if v_scan is null then
      v_scan := nullif(current_setting('zync.scan_id', true), '')::uuid;
    end if;
    if v_scan is null or not exists (
      select 1 from public.meal_scan_sessions s
       where s.scan_id = v_scan and s.user_id = p_user_id
    ) then
      raise exception '400 invalid_scan_provenance' using errcode = '22023';
    end if;
    v_source := v_claim;
    v_class := 'E3_ai_confirmed';
  elsif v_claim = 'barcode_verified' then
    -- V1: no server-side barcode resolver shipped; always downgrade.
    v_source := 'user_manual';
    v_class := 'E3_ai_confirmed';
  elsif v_food is not null and (
      v_food like 'usda:%' or v_food like 'zync:%' or v_food like 'icbf:%'
    ) then
    select * into v_cat from public.food_catalog_items where food_id = v_food;
    if not found then
      raise exception '400 invalid_catalog_reference' using errcode = '22023';
    end if;
    if coalesce(p_item->>'catalog_version', v_cat.catalog_version) is distinct from v_cat.catalog_version then
      raise exception '400 invalid_catalog_reference' using errcode = '22023';
    end if;
    if v_cat.license_tag not in (
      'usda_cc0', 'public_domain_cc0', 'icbf_authorized',
      'zync_recipe_cc0', 'zync_decomposed_cc0'
    ) then
      raise exception '400 invalid_catalog_reference' using errcode = '22023';
    end if;
    v_tol := false;
    v_atw := false;
    if v_g is not null and v_g > 0 and v_complete = 'full_macros' then
      v_scale := v_g / 100.0;
      v_tol := abs(v_kcal - v_cat.kcal_per_100g * v_scale)
               <= greatest(15, 0.10 * v_cat.kcal_per_100g * v_scale)
           and abs(v_p - coalesce(v_cat.protein_g_per_100g, 0) * v_scale)
               <= greatest(1, 0.10 * coalesce(v_cat.protein_g_per_100g, 0) * v_scale)
           and abs(v_c - coalesce(v_cat.carbs_g_per_100g, 0) * v_scale)
               <= greatest(1, 0.10 * coalesce(v_cat.carbs_g_per_100g, 0) * v_scale)
           and abs(v_f - coalesce(v_cat.fat_g_per_100g, 0) * v_scale)
               <= greatest(1, 0.10 * coalesce(v_cat.fat_g_per_100g, 0) * v_scale);
      v_atw := abs(v_kcal - (4 * v_p + 4 * v_c + 9 * v_f)) <= greatest(50, 0.25 * v_kcal);
    end if;
    if not (v_tol and v_atw) then
      v_source := 'user_manual';
      v_class := 'E3_ai_confirmed';
    else
      v_source := case when v_food like 'zync:%' then 'zync_recipe' else 'nutrition_db' end;
      if v_prec = 'weighed_gram_ml' then
        v_class := 'E1_reference_weighed';
      else
        v_class := 'E2_reference_household';
      end if;
    end if;
  elsif v_claim = 'packaged_label_user' or coalesce(v_food, '') like 'custom:%' then
    v_source := case when v_claim = 'packaged_label_user' then 'packaged_label_user' else 'user_manual' end;
    if v_complete = 'full_macros' then
      v_class := 'E2_reference_household';
    else
      v_class := 'E3_ai_confirmed';
    end if;
  else
    v_source := 'user_manual';
    v_class := 'E3_ai_confirmed';
  end if;

  v_out := (p_item - 'evidence_class')
    || jsonb_build_object(
      'source_type', v_source,
      'evidence_class', v_class,
      'item_completeness', v_complete
    );
  return v_out;
end;
$$;

create or replace function public.nutrition_derive_items(p_items jsonb, p_user_id uuid, p_scan uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public, pg_temp
as $$
declare
  v_item jsonb;
  v_out jsonb := '[]'::jsonb;
begin
  perform set_config('zync.scan_id', coalesce(p_scan::text, ''), true);
  for v_item in select value from jsonb_array_elements(coalesce(p_items, '[]'::jsonb))
  loop
    v_out := v_out || jsonb_build_array(public.nutrition_derive_item(v_item, p_user_id));
  end loop;
  return v_out;
end;
$$;

create or replace function public.nutrition_latest_meal(p_user_id uuid, p_meal_id uuid)
returns public.nutrition_ledger_events
language sql
stable
set search_path = public, pg_temp
as $$
  select e.*
  from public.nutrition_ledger_events e
  where e.user_id = p_user_id and e.meal_id = p_meal_id
  order by e.recorded_at desc, e.seq desc
  limit 1;
$$;

create or replace function public.nutrition_invalidate_affirmed_day(
  p_user_id uuid,
  p_local_date date,
  p_timezone text,
  p_reason text
)
returns void
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_latest public.nutrition_ledger_events%rowtype;
  v_now timestamptz := timezone('utc', now());
  v_seq bigint;
  v_hash text;
  v_key text;
  v_payload jsonb;
begin
  select * into v_latest
    from public.nutrition_ledger_events
   where user_id = p_user_id
     and local_date = p_local_date
     and event_type = 'day_status_marked'
   order by recorded_at desc, seq desc
   limit 1;
  if not found then
    return;
  end if;
  if coalesce(v_latest.payload->>'status', '') is distinct from 'complete_confirmed' then
    return;
  end if;
  v_seq := public.nutrition_next_seq(p_user_id);
  v_key := 'day_status_marked:' || p_local_date::text || ':invalidate:' || gen_random_uuid()::text;
  v_payload := jsonb_build_object(
    'status', 'status_cleared',
    'reason', p_reason,
    'invalidated_prior', 'complete_confirmed'
  );
  v_hash := public.nutrition_payload_hash(v_payload);
  insert into public.nutrition_ledger_events (
    event_id, user_id, event_type, recorded_at, seq, idempotency_key,
    local_date, timezone, source, nutrition_rule_set_version, payload, payload_hash
  ) values (
    gen_random_uuid(), p_user_id, 'day_status_marked', v_now, v_seq, v_key,
    p_local_date, p_timezone, 'system', 'nutrition-rules-1.1.0', v_payload, v_hash
  );
end;
$$;

create or replace function public.nutrition_day_has_blocking_quality(
  p_user_id uuid,
  p_local_date date
)
returns boolean
language plpgsql
stable
set search_path = public, pg_temp
as $$
declare
  v_row record;
  v_item jsonb;
  v_items jsonb;
  v_confirmed int := 0;
  v_e4 boolean := false;
  v_missing boolean := false;
begin
  for v_row in
    select distinct on (meal_id) *
    from public.nutrition_ledger_events
    where user_id = p_user_id
      and local_date = p_local_date
      and meal_id is not null
      and event_type in ('meal_logged', 'meal_corrected', 'meal_voided', 'meal_restored')
    order by meal_id, recorded_at desc, seq desc
  loop
    if v_row.event_type = 'meal_voided' then
      continue;
    end if;
    v_confirmed := v_confirmed + 1;
    v_items := v_row.payload->'items';
    if v_row.event_type = 'meal_restored'
       and (v_items is null or v_items = '[]'::jsonb) then
      select e.payload->'items' into v_items
        from public.nutrition_ledger_events e
       where e.user_id = p_user_id
         and e.meal_id = v_row.meal_id
         and e.event_type in ('meal_logged', 'meal_corrected')
       order by e.recorded_at desc, e.seq desc
       limit 1;
    end if;
    for v_item in select value from jsonb_array_elements(coalesce(v_items, '[]'::jsonb))
    loop
      if coalesce(v_item->>'evidence_class', '') = 'E4_unconfirmed_estimate'
         or coalesce(v_item->>'confirmation_state', '') = 'unconfirmed' then
        v_e4 := true;
      end if;
      if v_item->>'protein_g' is null or v_item->>'carbs_g' is null or v_item->>'fat_g' is null then
        v_missing := true;
      end if;
    end loop;
  end loop;
  if v_confirmed = 0 then
    return true;
  end if;
  return v_e4 or v_missing;
end;
$$;

revoke all on function public.nutrition_require_uid() from public, anon;
revoke all on function public.nutrition_payload_hash(jsonb) from public, anon;
revoke all on function public.nutrition_next_seq(uuid) from public, anon;
revoke all on function public.nutrition_validate_timezone(text) from public, anon;
revoke all on function public.nutrition_validate_local_date(date, text) from public, anon;
revoke all on function public.nutrition_derive_item(jsonb, uuid) from public, anon;
revoke all on function public.nutrition_derive_items(jsonb, uuid, uuid) from public, anon;
revoke all on function public.nutrition_latest_meal(uuid, uuid) from public, anon;
revoke all on function public.nutrition_invalidate_affirmed_day(uuid, date, text, text) from public, anon;
revoke all on function public.nutrition_day_has_blocking_quality(uuid, date) from public, anon;

grant execute on function public.nutrition_require_uid() to postgres, service_role, authenticated;
grant execute on function public.nutrition_payload_hash(jsonb) to postgres, service_role, authenticated;
grant execute on function public.nutrition_next_seq(uuid) to postgres, service_role;
grant execute on function public.nutrition_validate_timezone(text) to postgres, service_role, authenticated;
grant execute on function public.nutrition_validate_local_date(date, text) to postgres, service_role, authenticated;
grant execute on function public.nutrition_derive_item(jsonb, uuid) to postgres, service_role;
grant execute on function public.nutrition_derive_items(jsonb, uuid, uuid) to postgres, service_role;
grant execute on function public.nutrition_latest_meal(uuid, uuid) to postgres, service_role, authenticated;
grant execute on function public.nutrition_invalidate_affirmed_day(uuid, date, text, text) to postgres, service_role;
grant execute on function public.nutrition_day_has_blocking_quality(uuid, date) to postgres, service_role, authenticated;

-- ===========================================================================
-- 8. Write RPCs (SECURITY DEFINER, NDI-06c order)
-- ===========================================================================
create or replace function public.log_meal_event(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := public.nutrition_require_uid();
  v_hash text;
  v_existing public.nutrition_ledger_events%rowtype;
  v_meal_id uuid;
  v_key text;
  v_items jsonb;
  v_scan uuid;
  v_now timestamptz := timezone('utc', now());
  v_seq bigint;
  v_event_id uuid;
  v_local date;
  v_tz text;
  v_canon jsonb;
begin
  perform pg_advisory_xact_lock(hashtext('nutrition:' || v_uid::text));
  v_meal_id := (p_payload->>'meal_id')::uuid;
  v_key := p_payload->>'idempotency_key';
  v_tz := coalesce(p_payload->>'recorded_timezone', 'America/Bogota');
  v_local := (p_payload->>'local_date')::date;
  if v_meal_id is null or v_key is null or v_local is null then
    raise exception '400 invalid_payload' using errcode = '22023';
  end if;
  perform public.nutrition_validate_local_date(v_local, v_tz);
  v_scan := nullif(p_payload #>> '{scan_provenance,scan_id}', '')::uuid;
  v_items := public.nutrition_derive_items(p_payload->'items', v_uid, v_scan);
  v_canon := jsonb_build_object(
    'meal_id', v_meal_id,
    'local_date', v_local,
    'recorded_timezone', v_tz,
    'eaten_at', p_payload->'eaten_at',
    'slot', p_payload->>'slot',
    'items', v_items,
    'meal_memory_id', p_payload->'meal_memory_id',
    'duplicated_from_meal_id', p_payload->'duplicated_from_meal_id',
    'scan_provenance', p_payload->'scan_provenance'
  );
  v_hash := public.nutrition_payload_hash(v_canon);

  -- (2) idempotency FIRST
  select * into v_existing
    from public.nutrition_ledger_events
   where user_id = v_uid and idempotency_key = v_key;
  if found then
    if v_existing.payload_hash is distinct from v_hash then
      raise exception '409 idempotency_conflict' using errcode = 'P0409';
    end if;
    return jsonb_build_object(
      'event_id', v_existing.event_id,
      'meal_id', v_existing.meal_id,
      'meal_revision', v_existing.meal_revision,
      'recorded_at', v_existing.recorded_at,
      'seq', v_existing.seq,
      'idempotent_replay', true
    );
  end if;

  -- (4) duplicate meal_id
  if exists (
    select 1 from public.nutrition_ledger_events
     where user_id = v_uid and meal_id = v_meal_id and event_type = 'meal_logged'
  ) then
    raise exception '409 meal_id_already_exists' using errcode = 'P0409';
  end if;

  v_seq := public.nutrition_next_seq(v_uid);
  v_event_id := gen_random_uuid();
  insert into public.nutrition_ledger_events (
    event_id, user_id, event_type, recorded_at, seq, idempotency_key,
    local_date, timezone, source, nutrition_rule_set_version, payload,
    payload_hash, meal_id, meal_revision
  ) values (
    v_event_id, v_uid, 'meal_logged', v_now, v_seq, v_key,
    v_local, v_tz, 'player_confirmed', 'nutrition-rules-1.1.0', v_canon,
    v_hash, v_meal_id, 1
  );
  perform public.nutrition_invalidate_affirmed_day(v_uid, v_local, v_tz, 'subsequent_meal_logged');
  return jsonb_build_object(
    'event_id', v_event_id,
    'meal_id', v_meal_id,
    'meal_revision', 1,
    'recorded_at', v_now,
    'seq', v_seq,
    'idempotent_replay', false
  );
end;
$$;

create or replace function public.correct_meal_event(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := public.nutrition_require_uid();
  v_hash text;
  v_existing public.nutrition_ledger_events%rowtype;
  v_latest public.nutrition_ledger_events%rowtype;
  v_meal_id uuid;
  v_key text;
  v_expected integer;
  v_items jsonb;
  v_scan uuid;
  v_now timestamptz := timezone('utc', now());
  v_seq bigint;
  v_event_id uuid;
  v_local date;
  v_tz text;
  v_canon jsonb;
  v_rev integer;
begin
  perform pg_advisory_xact_lock(hashtext('nutrition:' || v_uid::text));
  v_meal_id := (p_payload->>'meal_id')::uuid;
  v_key := p_payload->>'idempotency_key';
  v_expected := (p_payload->>'expected_revision')::integer;
  v_tz := coalesce(p_payload->>'recorded_timezone', 'America/Bogota');
  v_local := (p_payload->>'local_date')::date;
  if v_meal_id is null or v_key is null or v_expected is null then
    raise exception '400 invalid_payload' using errcode = '22023';
  end if;
  perform public.nutrition_validate_local_date(v_local, v_tz);
  v_scan := nullif(p_payload #>> '{scan_provenance,scan_id}', '')::uuid;
  v_items := public.nutrition_derive_items(p_payload->'items', v_uid, v_scan);
  v_canon := jsonb_build_object(
    'meal_id', v_meal_id,
    'expected_revision', v_expected,
    'local_date', v_local,
    'recorded_timezone', v_tz,
    'eaten_at', p_payload->'eaten_at',
    'slot', p_payload->>'slot',
    'items', v_items,
    'scan_provenance', p_payload->'scan_provenance'
  );
  v_hash := public.nutrition_payload_hash(v_canon);

  select * into v_existing
    from public.nutrition_ledger_events
   where user_id = v_uid and idempotency_key = v_key;
  if found then
    if v_existing.payload_hash is distinct from v_hash then
      raise exception '409 idempotency_conflict' using errcode = 'P0409';
    end if;
    return jsonb_build_object(
      'event_id', v_existing.event_id,
      'meal_id', v_existing.meal_id,
      'meal_revision', v_existing.meal_revision,
      'recorded_at', v_existing.recorded_at,
      'seq', v_existing.seq,
      'idempotent_replay', true
    );
  end if;

  v_latest := public.nutrition_latest_meal(v_uid, v_meal_id);
  if v_latest.event_id is null or v_latest.user_id is distinct from v_uid then
    raise exception '403 forbidden' using errcode = '42501';
  end if;
  if v_latest.event_type = 'meal_voided' then
    raise exception '409 meal_voided' using errcode = 'P0409';
  end if;
  if v_latest.meal_revision is distinct from v_expected then
    raise exception '409 revision_conflict' using errcode = 'P0409';
  end if;

  v_rev := v_latest.meal_revision + 1;
  v_seq := public.nutrition_next_seq(v_uid);
  v_event_id := gen_random_uuid();
  insert into public.nutrition_ledger_events (
    event_id, user_id, event_type, recorded_at, seq, idempotency_key,
    local_date, timezone, source, nutrition_rule_set_version, payload,
    payload_hash, meal_id, meal_revision
  ) values (
    v_event_id, v_uid, 'meal_corrected', v_now, v_seq, v_key,
    v_local, v_tz, 'player_confirmed', 'nutrition-rules-1.1.0', v_canon,
    v_hash, v_meal_id, v_rev
  );
  perform public.nutrition_invalidate_affirmed_day(v_uid, v_local, v_tz, 'subsequent_meal_correction');
  if v_latest.local_date is distinct from v_local then
    perform public.nutrition_invalidate_affirmed_day(
      v_uid,
      v_latest.local_date,
      coalesce(v_latest.timezone, v_tz),
      'subsequent_meal_correction'
    );
  end if;
  return jsonb_build_object(
    'event_id', v_event_id,
    'meal_id', v_meal_id,
    'meal_revision', v_rev,
    'recorded_at', v_now,
    'seq', v_seq,
    'idempotent_replay', false
  );
end;
$$;

create or replace function public.void_meal_event(
  p_meal_id uuid,
  p_expected_revision integer,
  p_reason text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := public.nutrition_require_uid();
  v_hash text;
  v_existing public.nutrition_ledger_events%rowtype;
  v_latest public.nutrition_ledger_events%rowtype;
  v_now timestamptz := timezone('utc', now());
  v_seq bigint;
  v_event_id uuid;
  v_canon jsonb;
  v_rev integer;
begin
  perform pg_advisory_xact_lock(hashtext('nutrition:' || v_uid::text));
  if p_meal_id is null or p_expected_revision is null or p_idempotency_key is null then
    raise exception '400 invalid_payload' using errcode = '22023';
  end if;
  v_canon := jsonb_build_object(
    'meal_id', p_meal_id,
    'expected_revision', p_expected_revision,
    'reason', coalesce(p_reason, '')
  );
  v_hash := public.nutrition_payload_hash(v_canon);

  select * into v_existing
    from public.nutrition_ledger_events
   where user_id = v_uid and idempotency_key = p_idempotency_key;
  if found then
    if v_existing.payload_hash is distinct from v_hash then
      raise exception '409 idempotency_conflict' using errcode = 'P0409';
    end if;
    return jsonb_build_object(
      'event_id', v_existing.event_id,
      'meal_id', v_existing.meal_id,
      'meal_revision', v_existing.meal_revision,
      'recorded_at', v_existing.recorded_at,
      'seq', v_existing.seq,
      'idempotent_replay', true,
      'already_voided', v_existing.event_type = 'meal_voided'
    );
  end if;

  v_latest := public.nutrition_latest_meal(v_uid, p_meal_id);
  if v_latest.event_id is null then
    raise exception '403 forbidden' using errcode = '42501';
  end if;
  if v_latest.event_type = 'meal_voided' then
    return jsonb_build_object(
      'event_id', v_latest.event_id,
      'meal_id', p_meal_id,
      'meal_revision', v_latest.meal_revision,
      'recorded_at', v_latest.recorded_at,
      'seq', v_latest.seq,
      'idempotent_replay', false,
      'already_voided', true
    );
  end if;
  if v_latest.meal_revision is distinct from p_expected_revision then
    raise exception '409 revision_conflict' using errcode = 'P0409';
  end if;

  v_rev := v_latest.meal_revision + 1;
  v_seq := public.nutrition_next_seq(v_uid);
  v_event_id := gen_random_uuid();
  insert into public.nutrition_ledger_events (
    event_id, user_id, event_type, recorded_at, seq, idempotency_key,
    local_date, timezone, source, nutrition_rule_set_version, payload,
    payload_hash, meal_id, meal_revision
  ) values (
    v_event_id, v_uid, 'meal_voided', v_now, v_seq, p_idempotency_key,
    v_latest.local_date, v_latest.timezone, 'player_confirmed', 'nutrition-rules-1.1.0',
    v_canon, v_hash, p_meal_id, v_rev
  );
  perform public.nutrition_invalidate_affirmed_day(v_uid, v_latest.local_date, v_latest.timezone, 'subsequent_meal_void');
  return jsonb_build_object(
    'event_id', v_event_id,
    'meal_id', p_meal_id,
    'meal_revision', v_rev,
    'recorded_at', v_now,
    'seq', v_seq,
    'idempotent_replay', false,
    'already_voided', false
  );
end;
$$;

create or replace function public.restore_meal_event(
  p_meal_id uuid,
  p_expected_revision integer,
  p_reason text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := public.nutrition_require_uid();
  v_hash text;
  v_existing public.nutrition_ledger_events%rowtype;
  v_latest public.nutrition_ledger_events%rowtype;
  v_now timestamptz := timezone('utc', now());
  v_seq bigint;
  v_event_id uuid;
  v_canon jsonb;
  v_stored jsonb;
  v_pre public.nutrition_ledger_events%rowtype;
  v_rev integer;
begin
  perform pg_advisory_xact_lock(hashtext('nutrition:' || v_uid::text));
  if p_meal_id is null or p_expected_revision is null or p_idempotency_key is null then
    raise exception '400 invalid_payload' using errcode = '22023';
  end if;
  v_canon := jsonb_build_object(
    'meal_id', p_meal_id,
    'expected_revision', p_expected_revision,
    'reason', coalesce(p_reason, '')
  );
  v_hash := public.nutrition_payload_hash(v_canon);

  select * into v_existing
    from public.nutrition_ledger_events
   where user_id = v_uid and idempotency_key = p_idempotency_key;
  if found then
    if v_existing.payload_hash is distinct from v_hash then
      raise exception '409 idempotency_conflict' using errcode = 'P0409';
    end if;
    return jsonb_build_object(
      'event_id', v_existing.event_id,
      'meal_id', v_existing.meal_id,
      'meal_revision', v_existing.meal_revision,
      'recorded_at', v_existing.recorded_at,
      'seq', v_existing.seq,
      'idempotent_replay', true
    );
  end if;

  v_latest := public.nutrition_latest_meal(v_uid, p_meal_id);
  if v_latest.event_id is null then
    raise exception '403 forbidden' using errcode = '42501';
  end if;
  if v_latest.event_type is distinct from 'meal_voided' then
    raise exception '409 meal_not_voided' using errcode = 'P0409';
  end if;
  if v_latest.meal_revision is distinct from p_expected_revision then
    raise exception '409 revision_conflict' using errcode = 'P0409';
  end if;

  select * into v_pre
    from public.nutrition_ledger_events
   where user_id = v_uid
     and meal_id = p_meal_id
     and event_type in ('meal_logged', 'meal_corrected')
   order by recorded_at desc, seq desc
   limit 1;

  v_rev := v_latest.meal_revision + 1;
  v_seq := public.nutrition_next_seq(v_uid);
  v_event_id := gen_random_uuid();
  -- Keep payload_hash on the client identity (meal_id, expected_revision, reason)
  -- so retries match. Copy pre-void items onto the stored payload only.
  v_stored := v_canon || jsonb_build_object(
    'restored_from_void_event_id', v_latest.event_id,
    'items', coalesce(v_pre.payload->'items', '[]'::jsonb),
    'slot', v_pre.payload->>'slot',
    'eaten_at', v_pre.payload->'eaten_at'
  );
  insert into public.nutrition_ledger_events (
    event_id, user_id, event_type, recorded_at, seq, idempotency_key,
    local_date, timezone, source, nutrition_rule_set_version, payload,
    payload_hash, meal_id, meal_revision
  ) values (
    v_event_id, v_uid, 'meal_restored', v_now, v_seq, p_idempotency_key,
    v_latest.local_date, v_latest.timezone, 'player_confirmed', 'nutrition-rules-1.1.0',
    v_stored, v_hash, p_meal_id, v_rev
  );
  perform public.nutrition_invalidate_affirmed_day(v_uid, v_latest.local_date, v_latest.timezone, 'subsequent_meal_restore');
  return jsonb_build_object(
    'event_id', v_event_id,
    'meal_id', p_meal_id,
    'meal_revision', v_rev,
    'recorded_at', v_now,
    'seq', v_seq,
    'idempotent_replay', false
  );
end;
$$;

create or replace function public.set_nutrition_target(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := public.nutrition_require_uid();
  v_u public.users%rowtype;
  v_rd boolean;
  v_maint integer;
  v_calories integer;
  v_protein integer;
  v_carbs integer;
  v_fat integer;
  v_source text;
  v_delta integer;
  v_hash text;
  v_existing public.nutrition_ledger_events%rowtype;
  v_key text;
  v_now timestamptz := timezone('utc', now());
  v_seq bigint;
  v_event_id uuid;
  v_local date;
  v_tz text;
  v_canon jsonb;
  v_recon integer;
  v_bmr numeric;
  v_offset numeric;
begin
  perform pg_advisory_xact_lock(hashtext('nutrition:' || v_uid::text));
  select * into v_u from public.users where id = v_uid;
  v_key := p_payload->>'idempotency_key';
  v_source := coalesce(p_payload->>'target_source', 'user_custom');
  if v_source not in ('formula_v1', 'user_custom') then
    raise exception '400 invalid_target_source' using errcode = '22023';
  end if;
  v_tz := coalesce(p_payload->>'recorded_timezone', 'America/Bogota');
  v_local := coalesce((p_payload->>'effective_local_date')::date, (p_payload->>'local_date')::date);
  v_calories := nullif(p_payload->>'calories', '')::integer;
  v_protein := nullif(p_payload->>'protein_g', '')::integer;
  v_carbs := nullif(p_payload->>'carbs_g', '')::integer;
  v_fat := nullif(p_payload->>'fat_g', '')::integer;
  v_delta := coalesce(nullif(p_payload->>'delta', '')::integer, 0);
  if v_key is null or v_local is null then
    raise exception '400 invalid_payload' using errcode = '22023';
  end if;
  perform public.nutrition_validate_local_date(v_local, v_tz);

  select restrictive_targets_rd_approved into v_rd
    from public.nutrition_rule_sets where version = 'nutrition-rules-1.1.0';
  v_rd := coalesce(v_rd, false);

  v_maint := public.nutrition_maintenance_ref_kcal(v_uid);

  if v_source = 'formula_v1' then
    if v_u.weight_kg is null or v_u.height_cm is null or v_u.age is null then
      raise exception '403 restrictive_target_blocked age_unknown' using errcode = 'P0001';
    end if;
    v_offset := case when v_u.biological_sex = 'female' then -161 else 5 end;
    v_bmr := 10 * v_u.weight_kg + 6.25 * v_u.height_cm - 5 * v_u.age + v_offset;
    v_calories := (round(greatest(greatest(1400, round(v_bmr * 1.10)), v_bmr * 1.375 + v_delta) / 10.0) * 10)::integer;
  end if;

  if v_calories is null then
    raise exception '400 invalid_payload' using errcode = '22023';
  end if;

  -- Fill formula macros before hashing so a retry of formula_v1 (no
  -- client macros) matches the stored canonical payload (NDI-06c).
  if (v_protein is null or v_carbs is null or v_fat is null)
     and v_source = 'formula_v1' and v_u.weight_kg is not null then
    v_protein := least(260, round(v_u.weight_kg * 1.6)::integer, floor((0.40 * v_calories) / 4)::integer);
    v_fat := least(
      greatest(round(v_u.weight_kg * 0.6)::integer, round((v_calories * 0.25) / 9)::integer),
      floor((0.90 * v_calories - 4 * v_protein) / 9)::integer
    );
    v_carbs := greatest(0, round((v_calories - 4 * v_protein - 9 * v_fat) / 4.0)::integer);
  end if;

  -- NDI-06c replay BEFORE safety gates (floor / RD / infeasible).
  v_canon := jsonb_build_object(
    'calories', v_calories,
    'protein_g', v_protein,
    'carbs_g', v_carbs,
    'fat_g', v_fat,
    'target_source', v_source,
    'effective_local_date', v_local,
    'delta', v_delta
  );
  v_hash := public.nutrition_payload_hash(v_canon);

  select * into v_existing
    from public.nutrition_ledger_events
   where user_id = v_uid and idempotency_key = v_key;
  if found then
    if v_existing.payload_hash is distinct from v_hash then
      raise exception '409 idempotency_conflict' using errcode = 'P0409';
    end if;
    return jsonb_build_object(
      'event_id', v_existing.event_id,
      'recorded_at', v_existing.recorded_at,
      'seq', v_existing.seq,
      'idempotent_replay', true,
      'payload', v_existing.payload
    );
  end if;

  if v_source = 'user_custom' and v_calories < 1200 then
    raise exception '403 custom_kcal_floor' using errcode = 'P0001';
  end if;

  if v_u.age is null then
    raise exception '403 restrictive_target_blocked age_unknown' using errcode = 'P0001';
  end if;

  if (v_source = 'formula_v1' and v_delta < 0)
     or (v_source = 'user_custom' and (v_maint is null or v_calories < v_maint)) then
    if v_u.age < 18 or v_u.nutrition_restrictive_ineligible then
      raise exception '403 restrictive_target_blocked vulnerable_or_minor' using errcode = 'P0001';
    end if;
    if v_rd is not true then
      raise exception '403 restrictive_target_blocked rd_review_pending' using errcode = 'P0001';
    end if;
  end if;

  if v_protein is null or v_carbs is null or v_fat is null then
    raise exception '400 infeasible_macros' using errcode = '22023';
  end if;
  if v_protein < 0 or v_carbs < 0 or v_fat < 0 then
    raise exception '400 infeasible_macros' using errcode = '22023';
  end if;
  v_recon := 4 * v_protein + 4 * v_carbs + 9 * v_fat;
  if abs(v_recon - v_calories) > 5 then
    raise exception '400 infeasible_macros' using errcode = '22023';
  end if;
  if v_protein > 260 or (v_protein * 4) > (v_calories * 0.40 + 5) then
    raise exception '400 infeasible_macros' using errcode = '22023';
  end if;

  v_seq := public.nutrition_next_seq(v_uid);
  v_event_id := gen_random_uuid();
  insert into public.nutrition_ledger_events (
    event_id, user_id, event_type, recorded_at, seq, idempotency_key,
    local_date, timezone, source, nutrition_rule_set_version, payload, payload_hash
  ) values (
    v_event_id, v_uid, 'macro_target_set', v_now, v_seq, v_key,
    v_local, v_tz, 'player_confirmed', 'nutrition-rules-1.1.0', v_canon, v_hash
  );
  return jsonb_build_object(
    'event_id', v_event_id,
    'recorded_at', v_now,
    'seq', v_seq,
    'idempotent_replay', false,
    'payload', v_canon
  );
end;
$$;

create or replace function public.log_bodyweight(
  p_local_date date,
  p_timezone text,
  p_weight_kg numeric,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := public.nutrition_require_uid();
  v_hash text;
  v_existing public.nutrition_ledger_events%rowtype;
  v_now timestamptz := timezone('utc', now());
  v_seq bigint;
  v_event_id uuid;
  v_canon jsonb;
  v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('nutrition:' || v_uid::text));
  if p_weight_kg is null or p_weight_kg <= 0 or p_idempotency_key is null then
    raise exception '400 invalid_payload' using errcode = '22023';
  end if;
  perform public.nutrition_validate_local_date(p_local_date, coalesce(p_timezone, 'America/Bogota'));
  v_canon := jsonb_build_object('weight_kg', p_weight_kg, 'local_date', p_local_date);
  v_hash := public.nutrition_payload_hash(v_canon);
  select * into v_existing
    from public.nutrition_ledger_events
   where user_id = v_uid and idempotency_key = p_idempotency_key;
  if found then
    if v_existing.payload_hash is distinct from v_hash then
      raise exception '409 idempotency_conflict' using errcode = 'P0409';
    end if;
    return jsonb_build_object(
      'event_id', v_existing.event_id,
      'recorded_at', v_existing.recorded_at,
      'seq', v_existing.seq,
      'idempotent_replay', true
    );
  end if;
  v_seq := public.nutrition_next_seq(v_uid);
  v_event_id := gen_random_uuid();
  insert into public.nutrition_ledger_events (
    event_id, user_id, event_type, recorded_at, seq, idempotency_key,
    local_date, timezone, source, nutrition_rule_set_version, payload, payload_hash
  ) values (
    v_event_id, v_uid, 'weigh_in_logged', v_now, v_seq, p_idempotency_key,
    p_local_date, coalesce(p_timezone, 'America/Bogota'), 'player_confirmed',
    'nutrition-rules-1.1.0', v_canon, v_hash
  );
  v_id := gen_random_uuid();
  insert into public.bodyweight_logs (
    id, user_id, local_date, timezone, weight_kg, recorded_at, ledger_event_id
  ) values (
    v_id, v_uid, p_local_date, coalesce(p_timezone, 'America/Bogota'),
    p_weight_kg, v_now, v_event_id
  )
  on conflict (user_id, local_date) do update
    set weight_kg = excluded.weight_kg,
        timezone = excluded.timezone,
        recorded_at = excluded.recorded_at,
        ledger_event_id = excluded.ledger_event_id;
  return jsonb_build_object(
    'event_id', v_event_id,
    'recorded_at', v_now,
    'seq', v_seq,
    'idempotent_replay', false
  );
end;
$$;

create or replace function public.mark_day_nutrition_status(
  p_local_date date,
  p_status text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := public.nutrition_require_uid();
  v_hash text;
  v_existing public.nutrition_ledger_events%rowtype;
  v_now timestamptz := timezone('utc', now());
  v_seq bigint;
  v_event_id uuid;
  v_canon jsonb;
  v_tz text;
  v_conflict text := null;
begin
  perform pg_advisory_xact_lock(hashtext('nutrition:' || v_uid::text));
  if p_status not in ('complete_confirmed', 'incomplete_marked', 'fasted', 'status_cleared') then
    raise exception '400 invalid_day_status' using errcode = '22023';
  end if;
  if p_idempotency_key is null then
    raise exception '400 invalid_payload' using errcode = '22023';
  end if;
  select timezone into v_tz from public.users where id = v_uid;
  v_tz := coalesce(v_tz, 'America/Bogota');
  perform public.nutrition_validate_local_date(p_local_date, v_tz);

  -- NDI-06c: client-identity hash + replay BEFORE lifecycle/quality gates.
  v_canon := jsonb_build_object('status', p_status, 'local_date', p_local_date);
  v_hash := public.nutrition_payload_hash(v_canon);
  select * into v_existing
    from public.nutrition_ledger_events
   where user_id = v_uid and idempotency_key = p_idempotency_key;
  if found then
    if v_existing.payload_hash is distinct from v_hash then
      raise exception '409 idempotency_conflict' using errcode = 'P0409';
    end if;
    return jsonb_build_object(
      'event_id', v_existing.event_id,
      'recorded_at', v_existing.recorded_at,
      'seq', v_existing.seq,
      'idempotent_replay', true,
      'day_status_conflict', v_existing.payload->>'day_status_conflict'
    );
  end if;

  if p_status = 'complete_confirmed'
     and public.nutrition_day_has_blocking_quality(v_uid, p_local_date) then
    raise exception '409 day_not_affirmable' using errcode = 'P0409';
  end if;

  if p_status = 'fasted' and exists (
    select 1
    from (
      select distinct on (meal_id) event_type
      from public.nutrition_ledger_events
      where user_id = v_uid and local_date = p_local_date and meal_id is not null
      order by meal_id, recorded_at desc, seq desc
    ) s
    where s.event_type <> 'meal_voided'
  ) then
    v_conflict := 'fasted_overridden_by_logged_meals';
  end if;

  v_canon := v_canon || jsonb_build_object('day_status_conflict', v_conflict);
  v_seq := public.nutrition_next_seq(v_uid);
  v_event_id := gen_random_uuid();
  insert into public.nutrition_ledger_events (
    event_id, user_id, event_type, recorded_at, seq, idempotency_key,
    local_date, timezone, source, nutrition_rule_set_version, payload, payload_hash
  ) values (
    v_event_id, v_uid, 'day_status_marked', v_now, v_seq, p_idempotency_key,
    p_local_date, v_tz, 'player_confirmed', 'nutrition-rules-1.1.0', v_canon, v_hash
  );
  return jsonb_build_object(
    'event_id', v_event_id,
    'recorded_at', v_now,
    'seq', v_seq,
    'idempotent_replay', false,
    'day_status_conflict', v_conflict
  );
end;
$$;

create or replace function public.upsert_meal_memory(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := public.nutrition_require_uid();
  v_id uuid;
  v_items jsonb;
begin
  v_id := coalesce((p_payload->>'meal_memory_id')::uuid, gen_random_uuid());
  v_items := public.nutrition_derive_items(p_payload->'items', v_uid, null);
  insert into public.meal_memories (
    meal_memory_id, user_id, title, default_slot, items, updated_at
  ) values (
    v_id, v_uid, p_payload->>'title', p_payload->>'default_slot', v_items, now()
  )
  on conflict (meal_memory_id) do update
    set title = excluded.title,
        default_slot = excluded.default_slot,
        items = excluded.items,
        updated_at = now(),
        archived_at = null
    where public.meal_memories.user_id = v_uid;
  if not exists (select 1 from public.meal_memories where meal_memory_id = v_id and user_id = v_uid) then
    raise exception '403 forbidden' using errcode = '42501';
  end if;
  return jsonb_build_object('meal_memory_id', v_id);
end;
$$;

create or replace function public.archive_meal_memory(p_meal_memory_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := public.nutrition_require_uid();
begin
  update public.meal_memories
     set archived_at = now(), updated_at = now()
   where meal_memory_id = p_meal_memory_id and user_id = v_uid;
  if not found then
    raise exception '403 forbidden' using errcode = '42501';
  end if;
  return jsonb_build_object('meal_memory_id', p_meal_memory_id, 'archived', true);
end;
$$;

create or replace function public.upsert_insight_acknowledgement(
  p_insight_id text,
  p_evidence_fingerprint text,
  p_status text,
  p_snoozed_until timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := public.nutrition_require_uid();
begin
  if p_status not in ('acknowledged', 'dismissed') then
    raise exception '400 invalid_payload' using errcode = '22023';
  end if;
  insert into public.insight_acknowledgements (
    user_id, insight_id, evidence_fingerprint, status, snoozed_until, updated_at
  ) values (
    v_uid, p_insight_id, p_evidence_fingerprint, p_status, p_snoozed_until, now()
  )
  on conflict (user_id, insight_id) do update
    set evidence_fingerprint = excluded.evidence_fingerprint,
        status = excluded.status,
        snoozed_until = excluded.snoozed_until,
        updated_at = now();
  return jsonb_build_object('insight_id', p_insight_id, 'status', p_status, 'evidence_fingerprint', p_evidence_fingerprint);
end;
$$;

create or replace function public.set_nutrition_safety_attestation(
  p_ineligible boolean,
  p_attestation text default 'explicit'
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := public.nutrition_require_uid();
  v_flag boolean;
begin
  -- Fail-safe: skip / prefer-not-to-answer / any checked item => ineligible true.
  if p_attestation in ('prefer_not_to_answer', 'skipped', 'checked_item') then
    v_flag := true;
  else
    v_flag := coalesce(p_ineligible, true);
  end if;
  perform set_config('zync.allow_safety_attestation_write', 'true', true);
  update public.users
     set nutrition_restrictive_ineligible = v_flag,
         nutrition_safety_attested_at = timezone('utc', now())
   where id = v_uid;
  return jsonb_build_object(
    'nutrition_restrictive_ineligible', v_flag,
    'nutrition_safety_attested_at', timezone('utc', now())
  );
end;
$$;

-- Grants: no PUBLIC/anon EXECUTE; authenticated + service_role only.
revoke all on function public.log_meal_event(jsonb) from public, anon;
revoke all on function public.correct_meal_event(jsonb) from public, anon;
revoke all on function public.void_meal_event(uuid, integer, text, text) from public, anon;
revoke all on function public.restore_meal_event(uuid, integer, text, text) from public, anon;
revoke all on function public.set_nutrition_target(jsonb) from public, anon;
revoke all on function public.log_bodyweight(date, text, numeric, text) from public, anon;
revoke all on function public.mark_day_nutrition_status(date, text, text) from public, anon;
revoke all on function public.upsert_meal_memory(jsonb) from public, anon;
revoke all on function public.archive_meal_memory(uuid) from public, anon;
revoke all on function public.upsert_insight_acknowledgement(text, text, text, timestamptz) from public, anon;
revoke all on function public.set_nutrition_safety_attestation(boolean, text) from public, anon;

grant execute on function public.log_meal_event(jsonb) to authenticated, service_role;
grant execute on function public.correct_meal_event(jsonb) to authenticated, service_role;
grant execute on function public.void_meal_event(uuid, integer, text, text) to authenticated, service_role;
grant execute on function public.restore_meal_event(uuid, integer, text, text) to authenticated, service_role;
grant execute on function public.set_nutrition_target(jsonb) to authenticated, service_role;
grant execute on function public.log_bodyweight(date, text, numeric, text) to authenticated, service_role;
grant execute on function public.mark_day_nutrition_status(date, text, text) to authenticated, service_role;
grant execute on function public.upsert_meal_memory(jsonb) to authenticated, service_role;
grant execute on function public.archive_meal_memory(uuid) to authenticated, service_role;
grant execute on function public.upsert_insight_acknowledgement(text, text, text, timestamptz) to authenticated, service_role;
grant execute on function public.set_nutrition_safety_attestation(boolean, text) to authenticated, service_role;

comment on table public.nutrition_rule_sets is
  'Pinned Nutrition Intelligence rule-set registry. restrictive_targets_rd_approved MUST remain false until RD/CSSD sign-off.';

commit;

