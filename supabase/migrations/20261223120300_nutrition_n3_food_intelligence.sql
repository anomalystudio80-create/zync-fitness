-- Phase N3: Food Intelligence (LatAm catalog, Meal Memory, scanner grounding).
--
-- NOT APPLIED LIVE. Isolated / non-production only.
-- Does NOT apply SEC-P0, N1, or N2 to production.
-- Does NOT enable restrictive_targets_rd_approved (must remain false).
-- Does NOT enable adaptive TDEE, autonomous calorie prescriptions, or
-- unapproved restrictive nutrition recommendations (NPD-1 / F-4).
-- ICBF TCAC 2018 ingestion/OCR/seeding remains BLOCKED (NPD-2).
--
-- SECURITY DEFINER Nutrition RPCs: SET search_path = ''.
-- Payload hashes use pg_catalog.sha256. Zero PUBLIC/anon grants.

-- NOT APPLIED LIVE

begin;

update public.nutrition_rule_sets
   set restrictive_targets_rd_approved = false
 where version = 'nutrition-rules-1.1.0'
   and restrictive_targets_rd_approved is distinct from false;

-- ---------------------------------------------------------------------------
-- 1. License gates (ICBF written authorization locked false)
-- ---------------------------------------------------------------------------
create table if not exists public.nutrition_license_gates (
  gate_key text primary key,
  authorized boolean not null default false,
  notes text,
  updated_at timestamptz not null default now()
);

alter table public.nutrition_license_gates enable row level security;
drop policy if exists "authenticated read nutrition license gates" on public.nutrition_license_gates;
create policy "authenticated read nutrition license gates"
  on public.nutrition_license_gates for select to authenticated using (true);
revoke all on table public.nutrition_license_gates from public, anon, authenticated;
grant select on table public.nutrition_license_gates to authenticated;
grant all on table public.nutrition_license_gates to postgres, service_role;

insert into public.nutrition_license_gates (gate_key, authorized, notes)
values (
  'icbf_tcac_2018',
  false,
  'NPD-2: Prohibida su reproduccion total o parcial sin la debida autorizacion del ICBF. Written authorization is NOT on file. Must remain false.'
)
on conflict (gate_key) do update
  set authorized = false,
      notes = excluded.notes,
      updated_at = now();

create or replace function public.nutrition_icbf_authorized()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select false
    and coalesce((
      select g.authorized
        from public.nutrition_license_gates g
       where g.gate_key = 'icbf_tcac_2018'
    ), false);
$$;

revoke all on function public.nutrition_icbf_authorized() from public, anon;
grant execute on function public.nutrition_icbf_authorized() to authenticated, postgres, service_role;

create or replace function public.nutrition_fold_provenance(p_text text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select lower(trim(both from regexp_replace(
    translate(
      coalesce(p_text, ''),
      E'ÁÉÍÓÚÜÑáéíóúüñÀÈÌÒÙàèìòùÄÖäöÂÊÎÔÛâêîôûÇç',
      E'AEIOUUNaeiouunAEIOUaeiouAOaoAEIOUaeiouCc'
    ),
    '[^a-zA-Z0-9]+',
    ' ',
    'g'
  )));
$$;

revoke all on function public.nutrition_fold_provenance(text) from public, anon;
grant execute on function public.nutrition_fold_provenance(text) to authenticated, postgres, service_role;

create or replace function public.nutrition_assert_icbf_blocked(p_food_id text, p_license text, p_source text)
returns void
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_blob text;
begin
  if public.nutrition_icbf_authorized() then
    return;
  end if;
  v_blob := public.nutrition_fold_provenance(
    concat_ws(' ', p_food_id, p_license, p_source)
  );
  if v_blob like '%icbf%'
     or v_blob like '%tcac%'
     or v_blob like '%tabla de composicion%' then
    raise exception '403 icbf_unauthorized' using errcode = '42501';
  end if;
end;
$$;

revoke all on function public.nutrition_assert_icbf_blocked(text, text, text) from public, anon;
grant execute on function public.nutrition_assert_icbf_blocked(text, text, text) to authenticated, postgres, service_role;

create or replace function public.nutrition_assert_approved_license(p_tag text)
returns void
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_tag text := public.nutrition_fold_provenance(p_tag);
begin
  v_tag := replace(v_tag, ' ', '_');
  if v_tag in (
    'usda_cc0',
    'public_domain_cc0',
    'zync_recipe_cc0',
    'zync_decomposed_cc0',
    'user_transcribed_label'
  ) then
    return;
  end if;
  if v_tag like '%icbf%' or v_tag like '%tcac%' then
    raise exception '403 icbf_unauthorized' using errcode = '42501';
  end if;
  raise exception '400 invalid_license_tag' using errcode = '22023';
end;
$$;

revoke all on function public.nutrition_assert_approved_license(text) from public, anon;
grant execute on function public.nutrition_assert_approved_license(text) to authenticated, postgres, service_role;

create or replace function public.nutrition_catalog_license_guard()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform public.nutrition_assert_icbf_blocked(
    new.food_id,
    new.license_tag,
    concat_ws(
      ' ',
      new.composition_source,
      pg_catalog.to_jsonb(new)->>'source_id',
      pg_catalog.to_jsonb(new)->>'source_version',
      pg_catalog.to_jsonb(new)->>'source_ref_code'
    )
  );
  perform public.nutrition_assert_approved_license(new.license_tag);
  return new;
end;
$$;

revoke all on function public.nutrition_catalog_license_guard() from public, anon;
grant execute on function public.nutrition_catalog_license_guard() to postgres, service_role;

drop trigger if exists trg_food_catalog_license_guard on public.food_catalog_items;
create trigger trg_food_catalog_license_guard
  before insert or update on public.food_catalog_items
  for each row execute function public.nutrition_catalog_license_guard();

-- ---------------------------------------------------------------------------
-- 2. Catalog provenance columns
-- ---------------------------------------------------------------------------
alter table public.food_catalog_items
  add column if not exists source_id text,
  add column if not exists source_version text,
  add column if not exists disambiguation_required boolean not null default false;

alter table public.meal_scan_sessions
  add column if not exists expires_at timestamptz,
  add column if not exists payload_kind text not null default 'ephemeral_metadata';

comment on table public.meal_scan_sessions is
  'Ephemeral scan metadata only. Raw meal-photo bytes MUST NOT be stored. TTL via expires_at; user-controlled deletion allowed.';

-- ---------------------------------------------------------------------------
-- 3. Seed USDA CC0 + zync_recipe_cc0 catalog (zero ICBF rows)
-- ---------------------------------------------------------------------------
insert into public.food_catalog_items (
  food_id, catalog_version, canonical_name_en, canonical_name_es,
  region_tags, aliases_es, preparation_method,
  kcal_per_100g, protein_g_per_100g, carbs_g_per_100g, fat_g_per_100g,
  household_units, composition_source, source_ref_code,
  source_id, source_version, license_tag, disambiguation_required, updated_at
)
select
  x.food_id,
  x.catalog_version,
  x.canonical_name_en,
  x.canonical_name_es,
  coalesce(array(select jsonb_array_elements_text(x.region_tags)), '{}'::text[]),
  coalesce(array(select jsonb_array_elements_text(x.aliases_es)), '{}'::text[]),
  x.preparation_method,
  x.kcal_per_100g,
  x.protein_g_per_100g,
  x.carbs_g_per_100g,
  x.fat_g_per_100g,
  x.household_units,
  x.composition_source,
  x.source_ref_code,
  x.source_id,
  x.source_version,
  x.license_tag,
  x.disambiguation_required,
  now()
from jsonb_to_recordset($n3cat$
[{"food_id":"usda:171077","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Chicken, broiler, breast, meat only, cooked, roasted","canonical_name_es":"Pechuga de pollo asada","region_tags":["LATAM","CO"],"aliases_es":["pechuga","pechuga de pollo","pollo a la plancha","pechuga a la plancha"],"preparation_method":"grilled","kcal_per_100g":165,"protein_g_per_100g":31,"carbs_g_per_100g":0,"fat_g_per_100g":3.6,"household_units":[{"unit":"unidad","label_es":"1 pechuga (120 g)","grams":120,"ml":null},{"unit":"porción","label_es":"porción palma (110 g)","grams":110,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"usda_fdc_sr_legacy","source_ref_code":"171077","source_id":"171077","source_version":"fdc-sr-legacy","license_tag":"usda_cc0","disambiguation_required":false},{"food_id":"zync:arepa-maiz-blanco-asada","catalog_version":"latam-cat-1.0.0","canonical_name_en":"White corn arepa, grilled","canonical_name_es":"Arepa de maíz blanco asada","region_tags":["CO","LATAM"],"aliases_es":["arepa","arepa blanca","arepa de maíz","arepa asada"],"preparation_method":"grilled","kcal_per_100g":218,"protein_g_per_100g":5.5,"carbs_g_per_100g":44,"fat_g_per_100g":2.2,"household_units":[{"unit":"unidad","label_es":"1 arepa (100 g)","grams":100,"ml":null},{"unit":"unidad","label_es":"1 arepa pequeña (70 g)","grams":70,"ml":null},{"unit":"unidad","label_es":"1 arepa mediana (100 g)","grams":100,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"zync_decomposed_cc0","source_ref_code":"arepa-maiz-blanco-asada","source_id":"arepa-maiz-blanco-asada","source_version":"latam-cat-1.0.0","license_tag":"zync_recipe_cc0","disambiguation_required":false},{"food_id":"usda:168878","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Rice, white, long-grain, regular, cooked","canonical_name_es":"Arroz blanco cocido","region_tags":["LATAM","CO"],"aliases_es":["arroz","arroz blanco","arroz cocido"],"preparation_method":"boiled","kcal_per_100g":130,"protein_g_per_100g":2.69,"carbs_g_per_100g":28.17,"fat_g_per_100g":0.28,"household_units":[{"unit":"taza","label_es":"1 taza cocida","grams":158,"ml":null},{"unit":"cucharada","label_es":"1 cucharada","grams":15,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"usda_fdc_sr_legacy","source_ref_code":"168878","source_id":"168878","source_version":"fdc-sr-legacy","license_tag":"usda_cc0","disambiguation_required":false},{"food_id":"usda:173735","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Beans, black, mature seeds, cooked, boiled, without salt","canonical_name_es":"Frijoles negros cocidos","region_tags":["LATAM","CO"],"aliases_es":["frijol","frijoles","caraota","caraotas","poroto","porotos","habichuela negra"],"preparation_method":"boiled","kcal_per_100g":132,"protein_g_per_100g":8.86,"carbs_g_per_100g":23.71,"fat_g_per_100g":0.54,"household_units":[{"unit":"taza","label_es":"1 taza cocida","grams":172,"ml":null},{"unit":"cucharada","label_es":"1 cucharada","grams":15,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"usda_fdc_sr_legacy","source_ref_code":"173735","source_id":"173735","source_version":"fdc-sr-legacy","license_tag":"usda_cc0","disambiguation_required":false},{"food_id":"usda:171705","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Avocados, raw, all commercial varieties","canonical_name_es":"Aguacate","region_tags":["LATAM","CO"],"aliases_es":["aguacate","palta","avocado"],"preparation_method":"raw","kcal_per_100g":160,"protein_g_per_100g":2,"carbs_g_per_100g":8.53,"fat_g_per_100g":14.66,"household_units":[{"unit":"unidad","label_es":"1 aguacate pequeño (150 g)","grams":150,"ml":null},{"unit":"tajada","label_es":"1 tajada","grams":30,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"usda_fdc_sr_legacy","source_ref_code":"171705","source_id":"171705","source_version":"fdc-sr-legacy","license_tag":"usda_cc0","disambiguation_required":false},{"food_id":"usda:169130","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Plantains, raw","canonical_name_es":"Plátano verde crudo","region_tags":["CO","LATAM"],"aliases_es":["plátano verde","platano verde","plátano","plantain"],"preparation_method":"raw","kcal_per_100g":122,"protein_g_per_100g":1.3,"carbs_g_per_100g":31.89,"fat_g_per_100g":0.37,"household_units":[{"unit":"unidad","label_es":"1 plátano (179 g)","grams":179,"ml":null},{"unit":"tajada","label_es":"1 tajada","grams":40,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"usda_fdc_sr_legacy","source_ref_code":"169130","source_id":"169130","source_version":"fdc-sr-legacy","license_tag":"usda_cc0","disambiguation_required":false},{"food_id":"usda:168135","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Plantains, cooked","canonical_name_es":"Plátano cocido","region_tags":["LATAM","CO"],"aliases_es":["plátano cocido","platano cocido"],"preparation_method":"boiled","kcal_per_100g":116,"protein_g_per_100g":0.79,"carbs_g_per_100g":31.15,"fat_g_per_100g":0.18,"household_units":[{"unit":"tajada","label_es":"1 tajada","grams":40,"ml":null},{"unit":"unidad","label_es":"1 plátano cocido","grams":179,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"usda_fdc_sr_legacy","source_ref_code":"168135","source_id":"168135","source_version":"fdc-sr-legacy","license_tag":"usda_cc0","disambiguation_required":false},{"food_id":"usda:173944","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Bananas, raw","canonical_name_es":"Banano","region_tags":["LATAM","CO"],"aliases_es":["banano","banana","guineo"],"preparation_method":"raw","kcal_per_100g":89,"protein_g_per_100g":1.09,"carbs_g_per_100g":22.84,"fat_g_per_100g":0.33,"household_units":[{"unit":"unidad","label_es":"1 banano mediano (118 g)","grams":118,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"usda_fdc_sr_legacy","source_ref_code":"173944","source_id":"173944","source_version":"fdc-sr-legacy","license_tag":"usda_cc0","disambiguation_required":false},{"food_id":"usda:169129","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Cassava, raw","canonical_name_es":"Yuca cruda","region_tags":["LATAM","CO"],"aliases_es":["yuca","mandioca","cassava","manioca"],"preparation_method":"raw","kcal_per_100g":160,"protein_g_per_100g":1.36,"carbs_g_per_100g":38.06,"fat_g_per_100g":0.28,"household_units":[{"unit":"porción","label_es":"1 porción (100 g)","grams":100,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"usda_fdc_sr_legacy","source_ref_code":"169129","source_id":"169129","source_version":"fdc-sr-legacy","license_tag":"usda_cc0","disambiguation_required":false},{"food_id":"usda:173424","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Egg, whole, cooked, hard-boiled","canonical_name_es":"Huevo duro","region_tags":["LATAM","CO"],"aliases_es":["huevo","huevos","huevo duro"],"preparation_method":"boiled","kcal_per_100g":155,"protein_g_per_100g":12.58,"carbs_g_per_100g":1.12,"fat_g_per_100g":10.61,"household_units":[{"unit":"unidad","label_es":"1 huevo (50 g)","grams":50,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"usda_fdc_sr_legacy","source_ref_code":"173424","source_id":"173424","source_version":"fdc-sr-legacy","license_tag":"usda_cc0","disambiguation_required":false},{"food_id":"usda:172421","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Lentils, mature seeds, cooked, boiled, without salt","canonical_name_es":"Lentejas cocidas","region_tags":["LATAM","CO"],"aliases_es":["lenteja","lentejas"],"preparation_method":"boiled","kcal_per_100g":116,"protein_g_per_100g":9.02,"carbs_g_per_100g":20.13,"fat_g_per_100g":0.38,"household_units":[{"unit":"taza","label_es":"1 taza cocida","grams":198,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"usda_fdc_sr_legacy","source_ref_code":"172421","source_id":"172421","source_version":"fdc-sr-legacy","license_tag":"usda_cc0","disambiguation_required":false},{"food_id":"usda:169999","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Corn, sweet, yellow, cooked, boiled, drained, without salt","canonical_name_es":"Mazorca / choclo / elote cocido","region_tags":["LATAM","CO"],"aliases_es":["mazorca","choclo","elote","maíz dulce","jojoto"],"preparation_method":"boiled","kcal_per_100g":96,"protein_g_per_100g":3.41,"carbs_g_per_100g":20.98,"fat_g_per_100g":1.5,"household_units":[{"unit":"unidad","label_es":"1 mazorca (90 g)","grams":90,"ml":null},{"unit":"taza","label_es":"1 taza granos","grams":164,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"usda_fdc_sr_legacy","source_ref_code":"169999","source_id":"169999","source_version":"fdc-sr-legacy","license_tag":"usda_cc0","disambiguation_required":false},{"food_id":"usda:170108","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Potatoes, boiled, cooked in skin, flesh, without salt","canonical_name_es":"Papa cocida","region_tags":["LATAM","CO"],"aliases_es":["papa","patata","papas"],"preparation_method":"boiled","kcal_per_100g":87,"protein_g_per_100g":1.87,"carbs_g_per_100g":20.13,"fat_g_per_100g":0.1,"household_units":[{"unit":"unidad","label_es":"1 papa mediana (173 g)","grams":173,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"usda_fdc_sr_legacy","source_ref_code":"170108","source_id":"170108","source_version":"fdc-sr-legacy","license_tag":"usda_cc0","disambiguation_required":false},{"food_id":"usda:171413","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Oil, olive, salad or cooking","canonical_name_es":"Aceite de oliva","region_tags":["LATAM","CO"],"aliases_es":["aceite","aceite de oliva"],"preparation_method":"unknown","kcal_per_100g":884,"protein_g_per_100g":0,"carbs_g_per_100g":0,"fat_g_per_100g":100,"household_units":[{"unit":"cucharada","label_es":"1 cucharada (15 ml)","grams":13.6,"ml":15},{"unit":"cucharadita","label_es":"1 cucharadita (5 ml)","grams":4.5,"ml":5},{"unit":"ml","label_es":"mililitros","grams":null,"ml":1}],"composition_source":"usda_fdc_sr_legacy","source_ref_code":"171413","source_id":"171413","source_version":"fdc-sr-legacy","license_tag":"usda_cc0","disambiguation_required":false},{"food_id":"usda:174032","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Beef, ground, 85% lean meat / 15% fat, patty, cooked, pan-broiled","canonical_name_es":"Carne molida de res magra","region_tags":["LATAM","CO"],"aliases_es":["carne molida","carne de res","res"],"preparation_method":"pan_fried","kcal_per_100g":250,"protein_g_per_100g":25.93,"carbs_g_per_100g":0,"fat_g_per_100g":15.54,"household_units":[{"unit":"porción","label_es":"porción palma (110 g)","grams":110,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"usda_fdc_sr_legacy","source_ref_code":"174032","source_id":"174032","source_version":"fdc-sr-legacy","license_tag":"usda_cc0","disambiguation_required":false},{"food_id":"usda:168462","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Spinach, raw","canonical_name_es":"Espinaca","region_tags":["LATAM","CO"],"aliases_es":["espinaca","espinacas"],"preparation_method":"raw","kcal_per_100g":23,"protein_g_per_100g":2.86,"carbs_g_per_100g":3.63,"fat_g_per_100g":0.39,"household_units":[{"unit":"taza","label_es":"1 taza","grams":30,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"usda_fdc_sr_legacy","source_ref_code":"168462","source_id":"168462","source_version":"fdc-sr-legacy","license_tag":"usda_cc0","disambiguation_required":false},{"food_id":"usda:170457","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Tomatoes, red, ripe, raw, year round average","canonical_name_es":"Tomate","region_tags":["LATAM","CO"],"aliases_es":["tomate","jitomate"],"preparation_method":"raw","kcal_per_100g":18,"protein_g_per_100g":0.88,"carbs_g_per_100g":3.89,"fat_g_per_100g":0.2,"household_units":[{"unit":"unidad","label_es":"1 tomate mediano (123 g)","grams":123,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"usda_fdc_sr_legacy","source_ref_code":"170457","source_id":"170457","source_version":"fdc-sr-legacy","license_tag":"usda_cc0","disambiguation_required":false},{"food_id":"usda:170000","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Onions, raw","canonical_name_es":"Cebolla","region_tags":["LATAM","CO"],"aliases_es":["cebolla"],"preparation_method":"raw","kcal_per_100g":40,"protein_g_per_100g":1.1,"carbs_g_per_100g":9.34,"fat_g_per_100g":0.1,"household_units":[{"unit":"unidad","label_es":"1 cebolla (110 g)","grams":110,"ml":null},{"unit":"cucharada","label_es":"1 cucharada picada","grams":10,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"usda_fdc_sr_legacy","source_ref_code":"170000","source_id":"170000","source_version":"fdc-sr-legacy","license_tag":"usda_cc0","disambiguation_required":false},{"food_id":"usda:171890","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Coffee, brewed from grounds, prepared with tap water","canonical_name_es":"Café tinto / café negro","region_tags":["LATAM","CO"],"aliases_es":["café","tinto","tintico","café tinto"],"preparation_method":"unknown","kcal_per_100g":1,"protein_g_per_100g":0.12,"carbs_g_per_100g":0,"fat_g_per_100g":0.02,"household_units":[{"unit":"taza","label_es":"1 taza (240 ml)","grams":240,"ml":240},{"unit":"pocillo","label_es":"1 pocillo tintero (120 ml)","grams":120,"ml":120},{"unit":"ml","label_es":"mililitros","grams":null,"ml":1}],"composition_source":"usda_fdc_sr_legacy","source_ref_code":"171890","source_id":"171890","source_version":"fdc-sr-legacy","license_tag":"usda_cc0","disambiguation_required":false},{"food_id":"usda:173185","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Water, bottled, generic","canonical_name_es":"Agua","region_tags":["LATAM","CO"],"aliases_es":["agua"],"preparation_method":"unknown","kcal_per_100g":0,"protein_g_per_100g":0,"carbs_g_per_100g":0,"fat_g_per_100g":0,"household_units":[{"unit":"taza","label_es":"1 taza (240 ml)","grams":240,"ml":240},{"unit":"ml","label_es":"mililitros","grams":null,"ml":1}],"composition_source":"usda_fdc_sr_legacy","source_ref_code":"173185","source_id":"173185","source_version":"fdc-sr-legacy","license_tag":"usda_cc0","disambiguation_required":false},{"food_id":"usda:171265","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Milk, whole, 3.25% milkfat, with added vitamin D","canonical_name_es":"Leche entera","region_tags":["LATAM","CO"],"aliases_es":["leche"],"preparation_method":"unknown","kcal_per_100g":61,"protein_g_per_100g":3.15,"carbs_g_per_100g":4.8,"fat_g_per_100g":3.25,"household_units":[{"unit":"taza","label_es":"1 taza (240 ml)","grams":244,"ml":240},{"unit":"pocillo","label_es":"1 pocillo (120 ml)","grams":122,"ml":120},{"unit":"ml","label_es":"mililitros","grams":null,"ml":1}],"composition_source":"usda_fdc_sr_legacy","source_ref_code":"171265","source_id":"171265","source_version":"fdc-sr-legacy","license_tag":"usda_cc0","disambiguation_required":false},{"food_id":"usda:170567","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Nuts, almonds","canonical_name_es":"Almendras","region_tags":["LATAM","CO"],"aliases_es":["almendra","almendras"],"preparation_method":"raw","kcal_per_100g":579,"protein_g_per_100g":21.15,"carbs_g_per_100g":21.55,"fat_g_per_100g":49.93,"household_units":[{"unit":"unidad","label_es":"1 oz (28.3 g)","grams":28.3,"ml":null},{"unit":"cucharada","label_es":"1 cucharada","grams":9,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"usda_fdc_sr_legacy","source_ref_code":"170567","source_id":"170567","source_version":"fdc-sr-legacy","license_tag":"usda_cc0","disambiguation_required":false},{"food_id":"usda:175167","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Fish, salmon, Atlantic, farmed, cooked, dry heat","canonical_name_es":"Salmón","region_tags":["LATAM","CO"],"aliases_es":["salmón","salmon"],"preparation_method":"grilled","kcal_per_100g":206,"protein_g_per_100g":22.1,"carbs_g_per_100g":0,"fat_g_per_100g":12.35,"household_units":[{"unit":"porción","label_es":"porción palma (110 g)","grams":110,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"usda_fdc_sr_legacy","source_ref_code":"175167","source_id":"175167","source_version":"fdc-sr-legacy","license_tag":"usda_cc0","disambiguation_required":false},{"food_id":"usda:171688","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Apples, raw, with skin","canonical_name_es":"Manzana","region_tags":["LATAM","CO"],"aliases_es":["manzana"],"preparation_method":"raw","kcal_per_100g":52,"protein_g_per_100g":0.26,"carbs_g_per_100g":13.81,"fat_g_per_100g":0.17,"household_units":[{"unit":"unidad","label_es":"1 manzana mediana (182 g)","grams":182,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"usda_fdc_sr_legacy","source_ref_code":"171688","source_id":"171688","source_version":"fdc-sr-legacy","license_tag":"usda_cc0","disambiguation_required":false},{"food_id":"usda:169097","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Oranges, raw, all commercial varieties","canonical_name_es":"Naranja","region_tags":["LATAM","CO"],"aliases_es":["naranja"],"preparation_method":"raw","kcal_per_100g":47,"protein_g_per_100g":0.94,"carbs_g_per_100g":11.75,"fat_g_per_100g":0.12,"household_units":[{"unit":"unidad","label_es":"1 naranja (131 g)","grams":131,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"usda_fdc_sr_legacy","source_ref_code":"169097","source_id":"169097","source_version":"fdc-sr-legacy","license_tag":"usda_cc0","disambiguation_required":false},{"food_id":"usda:170379","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Broccoli, raw","canonical_name_es":"Brócoli","region_tags":["LATAM","CO"],"aliases_es":["brócoli","brocoli"],"preparation_method":"raw","kcal_per_100g":34,"protein_g_per_100g":2.82,"carbs_g_per_100g":6.64,"fat_g_per_100g":0.37,"household_units":[{"unit":"taza","label_es":"1 taza","grams":91,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"usda_fdc_sr_legacy","source_ref_code":"170379","source_id":"170379","source_version":"fdc-sr-legacy","license_tag":"usda_cc0","disambiguation_required":false},{"food_id":"usda:173904","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Cereals, oats, regular and quick, not fortified, dry","canonical_name_es":"Avena en hojuelas","region_tags":["LATAM","CO"],"aliases_es":["avena","avena en hojuelas"],"preparation_method":"unknown","kcal_per_100g":389,"protein_g_per_100g":16.89,"carbs_g_per_100g":66.27,"fat_g_per_100g":6.9,"household_units":[{"unit":"taza","label_es":"1 taza seca (81 g)","grams":81,"ml":null},{"unit":"cucharada","label_es":"1 cucharada","grams":8,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"usda_fdc_sr_legacy","source_ref_code":"173904","source_id":"173904","source_version":"fdc-sr-legacy","license_tag":"usda_cc0","disambiguation_required":false},{"food_id":"usda:170393","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Carrots, raw","canonical_name_es":"Zanahoria","region_tags":["LATAM","CO"],"aliases_es":["zanahoria"],"preparation_method":"raw","kcal_per_100g":41,"protein_g_per_100g":0.93,"carbs_g_per_100g":9.58,"fat_g_per_100g":0.24,"household_units":[{"unit":"unidad","label_es":"1 zanahoria (61 g)","grams":61,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"usda_fdc_sr_legacy","source_ref_code":"170393","source_id":"170393","source_version":"fdc-sr-legacy","license_tag":"usda_cc0","disambiguation_required":false},{"food_id":"usda:169926","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Papayas, raw","canonical_name_es":"Papaya","region_tags":["LATAM","CO"],"aliases_es":["papaya"],"preparation_method":"raw","kcal_per_100g":43,"protein_g_per_100g":0.47,"carbs_g_per_100g":10.82,"fat_g_per_100g":0.26,"household_units":[{"unit":"taza","label_es":"1 taza","grams":145,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"usda_fdc_sr_legacy","source_ref_code":"169926","source_id":"169926","source_version":"fdc-sr-legacy","license_tag":"usda_cc0","disambiguation_required":false},{"food_id":"usda:169910","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Mangos, raw","canonical_name_es":"Mango","region_tags":["LATAM","CO"],"aliases_es":["mango"],"preparation_method":"raw","kcal_per_100g":60,"protein_g_per_100g":0.82,"carbs_g_per_100g":14.98,"fat_g_per_100g":0.38,"household_units":[{"unit":"unidad","label_es":"1 mango (207 g)","grams":207,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"usda_fdc_sr_legacy","source_ref_code":"169910","source_id":"169910","source_version":"fdc-sr-legacy","license_tag":"usda_cc0","disambiguation_required":false},{"food_id":"usda:168482","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Sweet potato, cooked, baked in skin, flesh, without salt","canonical_name_es":"Batata / camote asado","region_tags":["LATAM","CO"],"aliases_es":["batata","camote","boniato","papa dulce"],"preparation_method":"baked","kcal_per_100g":90,"protein_g_per_100g":2.01,"carbs_g_per_100g":20.71,"fat_g_per_100g":0.15,"household_units":[{"unit":"unidad","label_es":"1 batata mediana (114 g)","grams":114,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"usda_fdc_sr_legacy","source_ref_code":"168482","source_id":"168482","source_version":"fdc-sr-legacy","license_tag":"usda_cc0","disambiguation_required":false},{"food_id":"usda:169761","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Pasta, cooked, unenriched, without added salt","canonical_name_es":"Pasta cocida","region_tags":["LATAM","CO"],"aliases_es":["pasta","fideos","espagueti"],"preparation_method":"boiled","kcal_per_100g":157,"protein_g_per_100g":5.8,"carbs_g_per_100g":30.59,"fat_g_per_100g":0.93,"household_units":[{"unit":"taza","label_es":"1 taza","grams":140,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"usda_fdc_sr_legacy","source_ref_code":"169761","source_id":"169761","source_version":"fdc-sr-legacy","license_tag":"usda_cc0","disambiguation_required":false},{"food_id":"usda:168859","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Bread, white, commercially prepared","canonical_name_es":"Pan blanco","region_tags":["LATAM","CO"],"aliases_es":["pan","pan blanco","tostada"],"preparation_method":"baked","kcal_per_100g":265,"protein_g_per_100g":8.85,"carbs_g_per_100g":49.42,"fat_g_per_100g":3.26,"household_units":[{"unit":"rebanada","label_es":"1 rebanada (25 g)","grams":25,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"usda_fdc_sr_legacy","source_ref_code":"168859","source_id":"168859","source_version":"fdc-sr-legacy","license_tag":"usda_cc0","disambiguation_required":false},{"food_id":"usda:170903","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Yogurt, Greek, plain, nonfat","canonical_name_es":"Yogur griego","region_tags":["LATAM","CO"],"aliases_es":["yogur","yogurt","yogur griego"],"preparation_method":"unknown","kcal_per_100g":59,"protein_g_per_100g":10.19,"carbs_g_per_100g":3.6,"fat_g_per_100g":0.39,"household_units":[{"unit":"taza","label_es":"1 taza (170 g)","grams":170,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"usda_fdc_sr_legacy","source_ref_code":"170903","source_id":"170903","source_version":"fdc-sr-legacy","license_tag":"usda_cc0","disambiguation_required":false},{"food_id":"usda:173441","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Cheese, white, queso blanco","canonical_name_es":"Queso blanco","region_tags":["LATAM","CO"],"aliases_es":["queso blanco","queso campesino","cuajada"],"preparation_method":"unknown","kcal_per_100g":310,"protein_g_per_100g":20.38,"carbs_g_per_100g":2.53,"fat_g_per_100g":24.31,"household_units":[{"unit":"rebanada","label_es":"1 tajada (28 g)","grams":28,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"usda_fdc_sr_legacy","source_ref_code":"173441","source_id":"173441","source_version":"fdc-sr-legacy","license_tag":"usda_cc0","disambiguation_required":false},{"food_id":"usda:175160","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Fish, tuna, light, canned in water, drained solids","canonical_name_es":"Atún en agua","region_tags":["LATAM","CO"],"aliases_es":["atún","atun"],"preparation_method":"unknown","kcal_per_100g":86,"protein_g_per_100g":19.44,"carbs_g_per_100g":0,"fat_g_per_100g":0.96,"household_units":[{"unit":"porción","label_es":"1 lata drenada (85 g)","grams":85,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"usda_fdc_sr_legacy","source_ref_code":"175160","source_id":"175160","source_version":"fdc-sr-legacy","license_tag":"usda_cc0","disambiguation_required":false},{"food_id":"usda:175180","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Crustaceans, shrimp, mixed species, cooked, moist heat","canonical_name_es":"Camarones","region_tags":["LATAM","CO"],"aliases_es":["camarón","camaron","camarones"],"preparation_method":"boiled","kcal_per_100g":99,"protein_g_per_100g":23.98,"carbs_g_per_100g":0.2,"fat_g_per_100g":0.28,"household_units":[{"unit":"porción","label_es":"porción (85 g)","grams":85,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"usda_fdc_sr_legacy","source_ref_code":"175180","source_id":"175180","source_version":"fdc-sr-legacy","license_tag":"usda_cc0","disambiguation_required":false},{"food_id":"usda:171506","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Turkey, whole, meat only, cooked, roasted","canonical_name_es":"Pavo asado","region_tags":["LATAM","CO"],"aliases_es":["pavo"],"preparation_method":"grilled","kcal_per_100g":189,"protein_g_per_100g":28.81,"carbs_g_per_100g":0,"fat_g_per_100g":7.02,"household_units":[{"unit":"porción","label_es":"porción palma (110 g)","grams":110,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"usda_fdc_sr_legacy","source_ref_code":"171506","source_id":"171506","source_version":"fdc-sr-legacy","license_tag":"usda_cc0","disambiguation_required":false},{"food_id":"usda:174291","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Tofu, raw, regular, prepared with calcium sulfate","canonical_name_es":"Tofu","region_tags":["LATAM","CO"],"aliases_es":["tofu"],"preparation_method":"raw","kcal_per_100g":76,"protein_g_per_100g":8.08,"carbs_g_per_100g":1.87,"fat_g_per_100g":4.78,"household_units":[{"unit":"porción","label_es":"1 porción (124 g)","grams":124,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"usda_fdc_sr_legacy","source_ref_code":"174291","source_id":"174291","source_version":"fdc-sr-legacy","license_tag":"usda_cc0","disambiguation_required":false},{"food_id":"usda:168874","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Quinoa, cooked","canonical_name_es":"Quinua cocida","region_tags":["LATAM","CO"],"aliases_es":["quinua","quinoa"],"preparation_method":"boiled","kcal_per_100g":120,"protein_g_per_100g":4.4,"carbs_g_per_100g":21.3,"fat_g_per_100g":1.92,"household_units":[{"unit":"taza","label_es":"1 taza","grams":185,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"usda_fdc_sr_legacy","source_ref_code":"168874","source_id":"168874","source_version":"fdc-sr-legacy","license_tag":"usda_cc0","disambiguation_required":false},{"food_id":"usda:168409","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Cucumber, with peel, raw","canonical_name_es":"Pepino","region_tags":["LATAM","CO"],"aliases_es":["pepino"],"preparation_method":"raw","kcal_per_100g":15,"protein_g_per_100g":0.65,"carbs_g_per_100g":3.63,"fat_g_per_100g":0.11,"household_units":[{"unit":"unidad","label_es":"1 pepino (301 g)","grams":301,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"usda_fdc_sr_legacy","source_ref_code":"168409","source_id":"168409","source_version":"fdc-sr-legacy","license_tag":"usda_cc0","disambiguation_required":false},{"food_id":"usda:170427","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Peppers, sweet, red, raw","canonical_name_es":"Pimentón rojo","region_tags":["LATAM","CO"],"aliases_es":["pimentón","pimiento","ají dulce"],"preparation_method":"raw","kcal_per_100g":31,"protein_g_per_100g":0.99,"carbs_g_per_100g":6.03,"fat_g_per_100g":0.3,"household_units":[{"unit":"unidad","label_es":"1 pimentón (119 g)","grams":119,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"usda_fdc_sr_legacy","source_ref_code":"170427","source_id":"170427","source_version":"fdc-sr-legacy","license_tag":"usda_cc0","disambiguation_required":false},{"food_id":"usda:168155","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Limes, raw","canonical_name_es":"Limón / lima","region_tags":["LATAM","CO"],"aliases_es":["limón","limon","lima"],"preparation_method":"raw","kcal_per_100g":30,"protein_g_per_100g":0.7,"carbs_g_per_100g":10.54,"fat_g_per_100g":0.2,"household_units":[{"unit":"unidad","label_es":"1 limón (67 g)","grams":67,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"usda_fdc_sr_legacy","source_ref_code":"168155","source_id":"168155","source_version":"fdc-sr-legacy","license_tag":"usda_cc0","disambiguation_required":false},{"food_id":"usda:167762","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Strawberries, raw","canonical_name_es":"Fresa","region_tags":["LATAM","CO"],"aliases_es":["fresa","fresas"],"preparation_method":"raw","kcal_per_100g":32,"protein_g_per_100g":0.67,"carbs_g_per_100g":7.68,"fat_g_per_100g":0.3,"household_units":[{"unit":"taza","label_es":"1 taza","grams":152,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"usda_fdc_sr_legacy","source_ref_code":"167762","source_id":"167762","source_version":"fdc-sr-legacy","license_tag":"usda_cc0","disambiguation_required":false},{"food_id":"usda:171034","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Butter, without salt","canonical_name_es":"Mantequilla","region_tags":["LATAM","CO"],"aliases_es":["mantequilla"],"preparation_method":"unknown","kcal_per_100g":717,"protein_g_per_100g":0.85,"carbs_g_per_100g":0.06,"fat_g_per_100g":81.11,"household_units":[{"unit":"cucharada","label_es":"1 cucharada (14 g)","grams":14,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"usda_fdc_sr_legacy","source_ref_code":"171034","source_id":"171034","source_version":"fdc-sr-legacy","license_tag":"usda_cc0","disambiguation_required":false},{"food_id":"usda:168634","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Cabbage, raw","canonical_name_es":"Repollo","region_tags":["LATAM","CO"],"aliases_es":["repollo","col"],"preparation_method":"raw","kcal_per_100g":25,"protein_g_per_100g":1.28,"carbs_g_per_100g":5.8,"fat_g_per_100g":0.1,"household_units":[{"unit":"taza","label_es":"1 taza picado","grams":89,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"usda_fdc_sr_legacy","source_ref_code":"168634","source_id":"168634","source_version":"fdc-sr-legacy","license_tag":"usda_cc0","disambiguation_required":false},{"food_id":"usda:169124","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Pineapple, raw, all varieties","canonical_name_es":"Piña","region_tags":["LATAM","CO"],"aliases_es":["piña","pina"],"preparation_method":"raw","kcal_per_100g":50,"protein_g_per_100g":0.54,"carbs_g_per_100g":13.12,"fat_g_per_100g":0.12,"household_units":[{"unit":"taza","label_es":"1 taza","grams":165,"ml":null},{"unit":"tajada","label_es":"1 tajada","grams":90,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"usda_fdc_sr_legacy","source_ref_code":"169124","source_id":"169124","source_version":"fdc-sr-legacy","license_tag":"usda_cc0","disambiguation_required":false},{"food_id":"usda:160915","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Peanut butter, smooth style, with salt","canonical_name_es":"Mantequilla de maní","region_tags":["LATAM","CO"],"aliases_es":["mantequilla de maní","crema de cacahuate","maní","cacahuate"],"preparation_method":"unknown","kcal_per_100g":588,"protein_g_per_100g":25.09,"carbs_g_per_100g":19.56,"fat_g_per_100g":50.39,"household_units":[{"unit":"cucharada","label_es":"1 cucharada (32 g)","grams":32,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"usda_fdc_sr_legacy","source_ref_code":"160915","source_id":"160915","source_version":"fdc-sr-legacy","license_tag":"usda_cc0","disambiguation_required":false},{"food_id":"usda:170080","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Sugars, granulated","canonical_name_es":"Azúcar","region_tags":["LATAM","CO"],"aliases_es":["azúcar","azucar"],"preparation_method":"unknown","kcal_per_100g":387,"protein_g_per_100g":0,"carbs_g_per_100g":99.98,"fat_g_per_100g":0,"household_units":[{"unit":"cucharada","label_es":"1 cucharada (12.5 g)","grams":12.5,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"usda_fdc_sr_legacy","source_ref_code":"170080","source_id":"170080","source_version":"fdc-sr-legacy","license_tag":"usda_cc0","disambiguation_required":false},{"food_id":"usda:169230","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Garlic, raw","canonical_name_es":"Ajo","region_tags":["LATAM","CO"],"aliases_es":["ajo"],"preparation_method":"raw","kcal_per_100g":149,"protein_g_per_100g":6.36,"carbs_g_per_100g":33.06,"fat_g_per_100g":0.5,"household_units":[{"unit":"unidad","label_es":"1 diente (3 g)","grams":3,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"usda_fdc_sr_legacy","source_ref_code":"169230","source_id":"169230","source_version":"fdc-sr-legacy","license_tag":"usda_cc0","disambiguation_required":false},{"food_id":"usda:173410","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Egg, whole, raw, fresh","canonical_name_es":"Huevo crudo","region_tags":["LATAM","CO"],"aliases_es":["huevo crudo"],"preparation_method":"raw","kcal_per_100g":143,"protein_g_per_100g":12.56,"carbs_g_per_100g":0.72,"fat_g_per_100g":9.51,"household_units":[{"unit":"unidad","label_es":"1 huevo (50 g)","grams":50,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"usda_fdc_sr_legacy","source_ref_code":"173410","source_id":"173410","source_version":"fdc-sr-legacy","license_tag":"usda_cc0","disambiguation_required":false},{"food_id":"usda:168875","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Rice, brown, long-grain, cooked","canonical_name_es":"Arroz integral cocido","region_tags":["LATAM","CO"],"aliases_es":["arroz integral"],"preparation_method":"boiled","kcal_per_100g":123,"protein_g_per_100g":2.74,"carbs_g_per_100g":25.58,"fat_g_per_100g":0.97,"household_units":[{"unit":"taza","label_es":"1 taza cocida","grams":202,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"usda_fdc_sr_legacy","source_ref_code":"168875","source_id":"168875","source_version":"fdc-sr-legacy","license_tag":"usda_cc0","disambiguation_required":false},{"food_id":"zync:pechuga-plancha","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Chicken breast, grilled, no skin","canonical_name_es":"Pechuga a la plancha","region_tags":["CO","LATAM"],"aliases_es":["pechuga a la plancha","pollo a la plancha"],"preparation_method":"grilled","kcal_per_100g":165,"protein_g_per_100g":31,"carbs_g_per_100g":0,"fat_g_per_100g":3.6,"household_units":[{"unit":"unidad","label_es":"1 pechuga (120 g)","grams":120,"ml":null},{"unit":"porción","label_es":"porción palma (110 g)","grams":110,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"zync_decomposed_cc0","source_ref_code":"pechuga-plancha","source_id":"pechuga-plancha","source_version":"latam-cat-1.0.0","license_tag":"zync_recipe_cc0","disambiguation_required":false},{"food_id":"zync:patacon-frito","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Fried green plantain (patacón)","canonical_name_es":"Patacón frito","region_tags":["CO","LATAM","VE"],"aliases_es":["patacón","patacon","patacones","tostón","tostones"],"preparation_method":"deep_fried","kcal_per_100g":267,"protein_g_per_100g":1.5,"carbs_g_per_100g":35,"fat_g_per_100g":14,"household_units":[{"unit":"unidad","label_es":"1 patacón (60 g)","grams":60,"ml":null},{"unit":"tajada","label_es":"1 tajada","grams":30,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"zync_decomposed_cc0","source_ref_code":"patacon-frito","source_id":"patacon-frito","source_version":"latam-cat-1.0.0","license_tag":"zync_recipe_cc0","disambiguation_required":false},{"food_id":"zync:tajada-platano-maduro","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Ripe fried plantain slice","canonical_name_es":"Tajada de plátano maduro","region_tags":["CO","LATAM"],"aliases_es":["tajada madura","plátano maduro","maduro","tajadas"],"preparation_method":"deep_fried","kcal_per_100g":220,"protein_g_per_100g":1.1,"carbs_g_per_100g":32,"fat_g_per_100g":10.5,"household_units":[{"unit":"tajada","label_es":"1 tajada (40 g)","grams":40,"ml":null},{"unit":"unidad","label_es":"1 plátano en tajadas","grams":160,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"zync_decomposed_cc0","source_ref_code":"tajada-platano-maduro","source_id":"tajada-platano-maduro","source_version":"latam-cat-1.0.0","license_tag":"zync_recipe_cc0","disambiguation_required":false},{"food_id":"zync:yuca-cocida","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Boiled cassava","canonical_name_es":"Yuca cocida","region_tags":["CO","LATAM"],"aliases_es":["yuca cocida","mandioca cocida"],"preparation_method":"boiled","kcal_per_100g":125,"protein_g_per_100g":1,"carbs_g_per_100g":30,"fat_g_per_100g":0.2,"household_units":[{"unit":"porción","label_es":"1 porción (150 g)","grams":150,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"zync_decomposed_cc0","source_ref_code":"yuca-cocida","source_id":"yuca-cocida","source_version":"latam-cat-1.0.0","license_tag":"zync_recipe_cc0","disambiguation_required":false},{"food_id":"zync:yuca-frita","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Fried cassava","canonical_name_es":"Yuca frita","region_tags":["CO","LATAM"],"aliases_es":["yuca frita"],"preparation_method":"deep_fried","kcal_per_100g":250,"protein_g_per_100g":1.2,"carbs_g_per_100g":35,"fat_g_per_100g":12,"household_units":[{"unit":"porción","label_es":"1 porción (80 g)","grams":80,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"zync_decomposed_cc0","source_ref_code":"yuca-frita","source_id":"yuca-frita","source_version":"latam-cat-1.0.0","license_tag":"zync_recipe_cc0","disambiguation_required":false},{"food_id":"zync:frijoles-antioquenos","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Antioquian stewed beans (CC0-decomposed)","canonical_name_es":"Frijoles antioqueños","region_tags":["CO"],"aliases_es":["frijoles antioqueños","frijolada"],"preparation_method":"stewed","kcal_per_100g":128,"protein_g_per_100g":7.2,"carbs_g_per_100g":18.5,"fat_g_per_100g":3.1,"household_units":[{"unit":"taza","label_es":"1 taza (250 g)","grams":250,"ml":null},{"unit":"plato","label_es":"1 plato hondo","grams":250,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"zync_decomposed_cc0","source_ref_code":"frijoles-antioquenos","source_id":"frijoles-antioquenos","source_version":"latam-cat-1.0.0","license_tag":"zync_recipe_cc0","disambiguation_required":false},{"food_id":"zync:huevo-perico","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Scrambled eggs with tomato and onion (huevos pericos)","canonical_name_es":"Huevo perico","region_tags":["CO","VE"],"aliases_es":["huevo perico","huevos pericos","pericos"],"preparation_method":"pan_fried","kcal_per_100g":142,"protein_g_per_100g":9.4,"carbs_g_per_100g":3.2,"fat_g_per_100g":10.1,"household_units":[{"unit":"porción","label_es":"2 huevos pericos (150 g)","grams":150,"ml":null},{"unit":"unidad","label_es":"1 huevo perico (75 g)","grams":75,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"zync_decomposed_cc0","source_ref_code":"huevo-perico","source_id":"huevo-perico","source_version":"latam-cat-1.0.0","license_tag":"zync_recipe_cc0","disambiguation_required":false},{"food_id":"zync:arroz-con-pollo","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Arroz con pollo (CC0-decomposed)","canonical_name_es":"Arroz con pollo","region_tags":["CO","LATAM"],"aliases_es":["arroz con pollo"],"preparation_method":"stewed","kcal_per_100g":148,"protein_g_per_100g":8.2,"carbs_g_per_100g":18.5,"fat_g_per_100g":4.1,"household_units":[{"unit":"plato","label_es":"1 plato (350 g)","grams":350,"ml":null},{"unit":"taza","label_es":"1 taza (200 g)","grams":200,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"zync_decomposed_cc0","source_ref_code":"arroz-con-pollo","source_id":"arroz-con-pollo","source_version":"latam-cat-1.0.0","license_tag":"zync_recipe_cc0","disambiguation_required":false},{"food_id":"zync:sancocho","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Sancocho (CC0-decomposed stew)","canonical_name_es":"Sancocho","region_tags":["CO","LATAM"],"aliases_es":["sancocho","sancocho de gallina","sancocho de pollo"],"preparation_method":"stewed","kcal_per_100g":78,"protein_g_per_100g":5.2,"carbs_g_per_100g":9.4,"fat_g_per_100g":2.1,"household_units":[{"unit":"plato","label_es":"1 plato hondo (450 g)","grams":450,"ml":null},{"unit":"taza","label_es":"1 taza (240 g)","grams":240,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"zync_decomposed_cc0","source_ref_code":"sancocho","source_id":"sancocho","source_version":"latam-cat-1.0.0","license_tag":"zync_recipe_cc0","disambiguation_required":false},{"food_id":"zync:ajiaco","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Ajiaco santafereño (CC0-decomposed)","canonical_name_es":"Ajiaco santafereño","region_tags":["CO"],"aliases_es":["ajiaco","ajiaco santafereño"],"preparation_method":"stewed","kcal_per_100g":72,"protein_g_per_100g":5.1,"carbs_g_per_100g":8.8,"fat_g_per_100g":1.8,"household_units":[{"unit":"plato","label_es":"1 plato hondo (450 g)","grams":450,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"zync_decomposed_cc0","source_ref_code":"ajiaco","source_id":"ajiaco","source_version":"latam-cat-1.0.0","license_tag":"zync_recipe_cc0","disambiguation_required":false},{"food_id":"zync:lentejas-guisadas","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Stewed lentils","canonical_name_es":"Lentejas guisadas","region_tags":["CO","LATAM"],"aliases_es":["lentejas guisadas"],"preparation_method":"stewed","kcal_per_100g":118,"protein_g_per_100g":8.4,"carbs_g_per_100g":18.2,"fat_g_per_100g":1.6,"household_units":[{"unit":"taza","label_es":"1 taza (200 g)","grams":200,"ml":null},{"unit":"plato","label_es":"1 plato","grams":250,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"zync_decomposed_cc0","source_ref_code":"lentejas-guisadas","source_id":"lentejas-guisadas","source_version":"latam-cat-1.0.0","license_tag":"zync_recipe_cc0","disambiguation_required":false},{"food_id":"zync:arepa-queso","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Arepa stuffed with cheese","canonical_name_es":"Arepa de queso","region_tags":["CO"],"aliases_es":["arepa de queso","arepa con queso"],"preparation_method":"grilled","kcal_per_100g":255,"protein_g_per_100g":9.1,"carbs_g_per_100g":32,"fat_g_per_100g":9.8,"household_units":[{"unit":"unidad","label_es":"1 arepa (110 g)","grams":110,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"zync_decomposed_cc0","source_ref_code":"arepa-queso","source_id":"arepa-queso","source_version":"latam-cat-1.0.0","license_tag":"zync_recipe_cc0","disambiguation_required":false},{"food_id":"zync:arepa-choclo","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Sweet corn arepa","canonical_name_es":"Arepa de choclo","region_tags":["CO"],"aliases_es":["arepa de choclo","arepa de chocolo"],"preparation_method":"grilled","kcal_per_100g":248,"protein_g_per_100g":6.8,"carbs_g_per_100g":34,"fat_g_per_100g":9.5,"household_units":[{"unit":"unidad","label_es":"1 arepa (120 g)","grams":120,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"zync_decomposed_cc0","source_ref_code":"arepa-choclo","source_id":"arepa-choclo","source_version":"latam-cat-1.0.0","license_tag":"zync_recipe_cc0","disambiguation_required":false},{"food_id":"zync:empanada-horneada","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Baked meat empanada","canonical_name_es":"Empanada horneada","region_tags":["CO","LATAM"],"aliases_es":["empanada horneada"],"preparation_method":"baked","kcal_per_100g":215,"protein_g_per_100g":8,"carbs_g_per_100g":24,"fat_g_per_100g":9.5,"household_units":[{"unit":"unidad","label_es":"1 empanada (70 g)","grams":70,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"zync_decomposed_cc0","source_ref_code":"empanada-horneada","source_id":"empanada-horneada","source_version":"latam-cat-1.0.0","license_tag":"zync_recipe_cc0","disambiguation_required":false},{"food_id":"zync:empanada-frita","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Fried meat empanada","canonical_name_es":"Empanada frita","region_tags":["CO","LATAM"],"aliases_es":["empanada","empanada frita","empanadas"],"preparation_method":"deep_fried","kcal_per_100g":286,"protein_g_per_100g":7.2,"carbs_g_per_100g":26,"fat_g_per_100g":16,"household_units":[{"unit":"unidad","label_es":"1 empanada (70 g)","grams":70,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"zync_decomposed_cc0","source_ref_code":"empanada-frita","source_id":"empanada-frita","source_version":"latam-cat-1.0.0","license_tag":"zync_recipe_cc0","disambiguation_required":false},{"food_id":"zync:papa-criolla-cocida","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Papa criolla, boiled (Andean yellow potato)","canonical_name_es":"Papa criolla cocida","region_tags":["CO"],"aliases_es":["papa criolla","papas criollas"],"preparation_method":"boiled","kcal_per_100g":90,"protein_g_per_100g":2.2,"carbs_g_per_100g":20,"fat_g_per_100g":0.2,"household_units":[{"unit":"unidad","label_es":"1 papa criolla (25 g)","grams":25,"ml":null},{"unit":"porción","label_es":"porción (150 g)","grams":150,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"zync_decomposed_cc0","source_ref_code":"papa-criolla-cocida","source_id":"papa-criolla-cocida","source_version":"latam-cat-1.0.0","license_tag":"zync_recipe_cc0","disambiguation_required":false},{"food_id":"zync:chicharron","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Fried pork belly (chicharrón)","canonical_name_es":"Chicharrón","region_tags":["CO","LATAM"],"aliases_es":["chicharrón","chicharron"],"preparation_method":"deep_fried","kcal_per_100g":541,"protein_g_per_100g":17,"carbs_g_per_100g":0,"fat_g_per_100g":52,"household_units":[{"unit":"porción","label_es":"1 porción (60 g)","grams":60,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"zync_decomposed_cc0","source_ref_code":"chicharron","source_id":"chicharron","source_version":"latam-cat-1.0.0","license_tag":"zync_recipe_cc0","disambiguation_required":false},{"food_id":"zync:aguapanela","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Aguapanela (panela water)","canonical_name_es":"Aguapanela","region_tags":["CO"],"aliases_es":["aguapanela","agua de panela"],"preparation_method":"unknown","kcal_per_100g":38,"protein_g_per_100g":0,"carbs_g_per_100g":9.6,"fat_g_per_100g":0,"household_units":[{"unit":"taza","label_es":"1 taza (250 ml)","grams":250,"ml":250},{"unit":"pocillo","label_es":"1 pocillo (120 ml)","grams":120,"ml":120},{"unit":"ml","label_es":"mililitros","grams":null,"ml":1}],"composition_source":"zync_decomposed_cc0","source_ref_code":"aguapanela","source_id":"aguapanela","source_version":"latam-cat-1.0.0","license_tag":"zync_recipe_cc0","disambiguation_required":false},{"food_id":"zync:cafe-con-leche","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Coffee with milk","canonical_name_es":"Café con leche","region_tags":["CO","LATAM"],"aliases_es":["café con leche","cafe con leche"],"preparation_method":"unknown","kcal_per_100g":32,"protein_g_per_100g":1.6,"carbs_g_per_100g":2.5,"fat_g_per_100g":1.6,"household_units":[{"unit":"taza","label_es":"1 taza (240 ml)","grams":240,"ml":240},{"unit":"pocillo","label_es":"1 pocillo chocolatero (240 ml)","grams":240,"ml":240},{"unit":"ml","label_es":"mililitros","grams":null,"ml":1}],"composition_source":"zync_decomposed_cc0","source_ref_code":"cafe-con-leche","source_id":"cafe-con-leche","source_version":"latam-cat-1.0.0","license_tag":"zync_recipe_cc0","disambiguation_required":false},{"food_id":"zync:calentado","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Calentado paisa (leftover rice and beans)","canonical_name_es":"Calentado","region_tags":["CO"],"aliases_es":["calentado","calentado paisa"],"preparation_method":"pan_fried","kcal_per_100g":150,"protein_g_per_100g":5.1,"carbs_g_per_100g":20,"fat_g_per_100g":5.4,"household_units":[{"unit":"plato","label_es":"1 plato (300 g)","grams":300,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"zync_decomposed_cc0","source_ref_code":"calentado","source_id":"calentado","source_version":"latam-cat-1.0.0","license_tag":"zync_recipe_cc0","disambiguation_required":false},{"food_id":"zync:pandebono","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Pandebono (cassava cheese bread)","canonical_name_es":"Pandebono","region_tags":["CO"],"aliases_es":["pandebono","pan de bono","pan de yuca"],"preparation_method":"baked","kcal_per_100g":370,"protein_g_per_100g":12,"carbs_g_per_100g":40,"fat_g_per_100g":18,"household_units":[{"unit":"unidad","label_es":"1 pandebono (50 g)","grams":50,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"zync_decomposed_cc0","source_ref_code":"pandebono","source_id":"pandebono","source_version":"latam-cat-1.0.0","license_tag":"zync_recipe_cc0","disambiguation_required":false},{"food_id":"zync:bunuelo","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Buñuelo","canonical_name_es":"Buñuelo","region_tags":["CO"],"aliases_es":["buñuelo","bunuelo"],"preparation_method":"deep_fried","kcal_per_100g":378,"protein_g_per_100g":11,"carbs_g_per_100g":38,"fat_g_per_100g":20,"household_units":[{"unit":"unidad","label_es":"1 buñuelo (45 g)","grams":45,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"zync_decomposed_cc0","source_ref_code":"bunuelo","source_id":"bunuelo","source_version":"latam-cat-1.0.0","license_tag":"zync_recipe_cc0","disambiguation_required":false},{"food_id":"zync:almojabana","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Almojábana","canonical_name_es":"Almojábana","region_tags":["CO"],"aliases_es":["almojábana","almojabana"],"preparation_method":"baked","kcal_per_100g":340,"protein_g_per_100g":12,"carbs_g_per_100g":36,"fat_g_per_100g":16,"household_units":[{"unit":"unidad","label_es":"1 almojábana (50 g)","grams":50,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"zync_decomposed_cc0","source_ref_code":"almojabana","source_id":"almojabana","source_version":"latam-cat-1.0.0","license_tag":"zync_recipe_cc0","disambiguation_required":false},{"food_id":"zync:mazorca-asada","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Grilled corn on the cob","canonical_name_es":"Mazorca asada","region_tags":["CO","LATAM"],"aliases_es":["mazorca asada","choclo asado"],"preparation_method":"grilled","kcal_per_100g":110,"protein_g_per_100g":3.4,"carbs_g_per_100g":21,"fat_g_per_100g":2,"household_units":[{"unit":"unidad","label_es":"1 mazorca (90 g)","grams":90,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"zync_decomposed_cc0","source_ref_code":"mazorca-asada","source_id":"mazorca-asada","source_version":"latam-cat-1.0.0","license_tag":"zync_recipe_cc0","disambiguation_required":false},{"food_id":"zync:elote-asado","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Grilled elote (Mexico)","canonical_name_es":"Elote asado","region_tags":["MX","LATAM"],"aliases_es":["elote","elote asado"],"preparation_method":"grilled","kcal_per_100g":110,"protein_g_per_100g":3.4,"carbs_g_per_100g":21,"fat_g_per_100g":2,"household_units":[{"unit":"unidad","label_es":"1 elote (90 g)","grams":90,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"zync_decomposed_cc0","source_ref_code":"elote-asado","source_id":"elote-asado","source_version":"latam-cat-1.0.0","license_tag":"zync_recipe_cc0","disambiguation_required":false},{"food_id":"zync:torta-dulce-co","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Sweet cake (Colombia: torta)","canonical_name_es":"Torta dulce (Colombia)","region_tags":["CO"],"aliases_es":["torta","torta de chocolate","ponqué"],"preparation_method":"baked","kcal_per_100g":371,"protein_g_per_100g":5,"carbs_g_per_100g":53,"fat_g_per_100g":15,"household_units":[{"unit":"porción","label_es":"1 porción (80 g)","grams":80,"ml":null},{"unit":"tajada","label_es":"1 tajada","grams":80,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"zync_decomposed_cc0","source_ref_code":"torta-dulce-co","source_id":"torta-dulce-co","source_version":"latam-cat-1.0.0","license_tag":"zync_recipe_cc0","disambiguation_required":true},{"food_id":"zync:torta-sandwich-mx","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Torta sandwich (Mexico)","canonical_name_es":"Torta sándwich (México)","region_tags":["MX"],"aliases_es":["torta","torta de jamón","lonche"],"preparation_method":"unknown","kcal_per_100g":245,"protein_g_per_100g":12,"carbs_g_per_100g":26,"fat_g_per_100g":10,"household_units":[{"unit":"unidad","label_es":"1 torta (220 g)","grams":220,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"zync_decomposed_cc0","source_ref_code":"torta-sandwich-mx","source_id":"torta-sandwich-mx","source_version":"latam-cat-1.0.0","license_tag":"zync_recipe_cc0","disambiguation_required":true},{"food_id":"zync:jugo-naranja-agua","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Orange juice in water, no sugar added","canonical_name_es":"Jugo de naranja en agua","region_tags":["CO","LATAM"],"aliases_es":["jugo de naranja","jugo natural"],"preparation_method":"unknown","kcal_per_100g":28,"protein_g_per_100g":0.4,"carbs_g_per_100g":6.5,"fat_g_per_100g":0.05,"household_units":[{"unit":"taza","label_es":"1 taza (250 ml)","grams":250,"ml":250},{"unit":"vaso","label_es":"1 vaso (300 ml)","grams":300,"ml":300},{"unit":"ml","label_es":"mililitros","grams":null,"ml":1}],"composition_source":"zync_decomposed_cc0","source_ref_code":"jugo-naranja-agua","source_id":"jugo-naranja-agua","source_version":"latam-cat-1.0.0","license_tag":"zync_recipe_cc0","disambiguation_required":false},{"food_id":"zync:queso-costeno","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Queso costeño (salty fresh cheese, CC0 analog)","canonical_name_es":"Queso costeño","region_tags":["CO"],"aliases_es":["queso costeño","queso costeño"],"preparation_method":"unknown","kcal_per_100g":330,"protein_g_per_100g":22,"carbs_g_per_100g":2.2,"fat_g_per_100g":26,"household_units":[{"unit":"tajada","label_es":"1 tajada (30 g)","grams":30,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"zync_decomposed_cc0","source_ref_code":"queso-costeno","source_id":"queso-costeno","source_version":"latam-cat-1.0.0","license_tag":"zync_recipe_cc0","disambiguation_required":false},{"food_id":"zync:carne-asada","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Grilled lean beef","canonical_name_es":"Carne asada","region_tags":["CO","LATAM"],"aliases_es":["carne asada","churrasco","punta de anca"],"preparation_method":"grilled","kcal_per_100g":198,"protein_g_per_100g":27,"carbs_g_per_100g":0,"fat_g_per_100g":9.5,"household_units":[{"unit":"porción","label_es":"porción palma (110 g)","grams":110,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"zync_decomposed_cc0","source_ref_code":"carne-asada","source_id":"carne-asada","source_version":"latam-cat-1.0.0","license_tag":"zync_recipe_cc0","disambiguation_required":false},{"food_id":"zync:bandeja-paisa-base","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Bandeja paisa assembled plate (sum of CC0 components / 850 g)","canonical_name_es":"Bandeja paisa (plato compuesto)","region_tags":["CO"],"aliases_es":["bandeja paisa","bandeja"],"preparation_method":"unknown","kcal_per_100g":159,"protein_g_per_100g":7.1,"carbs_g_per_100g":14.1,"fat_g_per_100g":8.2,"household_units":[{"unit":"plato","label_es":"1 bandeja (~850 g)","grams":850,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"zync_decomposed_cc0","source_ref_code":"bandeja-paisa-base","source_id":"bandeja-paisa-base","source_version":"latam-cat-1.0.0","license_tag":"zync_recipe_cc0","disambiguation_required":false},{"food_id":"zync:sopa-del-dia-unknown","catalog_version":"latam-cat-1.0.0","canonical_name_en":"Homemade soup of the day (energy known, macros unknown)","canonical_name_es":"Sopa del día (macros desconocidos)","region_tags":["CO","LATAM"],"aliases_es":["sopa del día","sopa casera","sopa"],"preparation_method":"stewed","kcal_per_100g":45,"protein_g_per_100g":null,"carbs_g_per_100g":null,"fat_g_per_100g":null,"household_units":[{"unit":"plato","label_es":"1 plato hondo (350 g)","grams":350,"ml":null},{"unit":"taza","label_es":"1 taza","grams":240,"ml":null},{"unit":"g","label_es":"gramos","grams":1,"ml":null}],"composition_source":"zync_decomposed_cc0","source_ref_code":"sopa-del-dia-unknown","source_id":"sopa-del-dia-unknown","source_version":"latam-cat-1.0.0","license_tag":"zync_recipe_cc0","disambiguation_required":false}]
$n3cat$::jsonb) as x(
  food_id text,
  catalog_version text,
  canonical_name_en text,
  canonical_name_es text,
  region_tags jsonb,
  aliases_es jsonb,
  preparation_method text,
  kcal_per_100g numeric,
  protein_g_per_100g numeric,
  carbs_g_per_100g numeric,
  fat_g_per_100g numeric,
  household_units jsonb,
  composition_source text,
  source_ref_code text,
  source_id text,
  source_version text,
  license_tag text,
  disambiguation_required boolean
)
on conflict (food_id) do update set
  catalog_version = excluded.catalog_version,
  canonical_name_en = excluded.canonical_name_en,
  canonical_name_es = excluded.canonical_name_es,
  region_tags = excluded.region_tags,
  aliases_es = excluded.aliases_es,
  preparation_method = excluded.preparation_method,
  kcal_per_100g = excluded.kcal_per_100g,
  protein_g_per_100g = excluded.protein_g_per_100g,
  carbs_g_per_100g = excluded.carbs_g_per_100g,
  fat_g_per_100g = excluded.fat_g_per_100g,
  household_units = excluded.household_units,
  composition_source = excluded.composition_source,
  source_ref_code = excluded.source_ref_code,
  source_id = excluded.source_id,
  source_version = excluded.source_version,
  license_tag = excluded.license_tag,
  disambiguation_required = excluded.disambiguation_required,
  updated_at = now();

-- ---------------------------------------------------------------------------
-- 4. Harden nutrition_derive_item: ICBF block + preserve null macros
-- ---------------------------------------------------------------------------
create or replace function public.nutrition_derive_item(p_item jsonb, p_user_id uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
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
  v_tol_p boolean;
  v_tol_c boolean;
  v_tol_f boolean;
begin
  perform public.nutrition_assert_icbf_blocked(
    v_food,
    coalesce(p_item->>'license_tag', ''),
    concat_ws(
      ' ',
      coalesce(p_item->>'composition_source', ''),
      coalesce(p_item->>'source_id', ''),
      coalesce(p_item->>'source_version', ''),
      coalesce(p_item->>'source_ref_code', '')
    )
  );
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
    v_source := 'user_manual';
    v_class := 'E3_ai_confirmed';
  elsif v_food is not null and (
      v_food like 'usda:%' or v_food like 'zync:%' or v_food like 'icbf:%'
    ) then
    perform public.nutrition_assert_icbf_blocked(v_food, '', '');
    select * into v_cat from public.food_catalog_items where food_id = v_food;
    if not found then
      raise exception '400 invalid_catalog_reference' using errcode = '22023';
    end if;
    perform public.nutrition_assert_icbf_blocked(
      v_cat.food_id,
      v_cat.license_tag,
      concat_ws(' ', v_cat.composition_source, v_cat.source_id, v_cat.source_version, v_cat.source_ref_code)
    );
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
    if v_g is not null and v_g > 0 then
      v_scale := v_g / 100.0;
      v_tol_p := case
        when v_cat.protein_g_per_100g is null then v_p is null
        when v_p is null then false
        else abs(v_p - v_cat.protein_g_per_100g * v_scale)
             <= greatest(1, 0.10 * v_cat.protein_g_per_100g * v_scale)
      end;
      v_tol_c := case
        when v_cat.carbs_g_per_100g is null then v_c is null
        when v_c is null then false
        else abs(v_c - v_cat.carbs_g_per_100g * v_scale)
             <= greatest(1, 0.10 * v_cat.carbs_g_per_100g * v_scale)
      end;
      v_tol_f := case
        when v_cat.fat_g_per_100g is null then v_f is null
        when v_f is null then false
        else abs(v_f - v_cat.fat_g_per_100g * v_scale)
             <= greatest(1, 0.10 * v_cat.fat_g_per_100g * v_scale)
      end;
      v_tol := abs(v_kcal - v_cat.kcal_per_100g * v_scale)
               <= greatest(15, 0.10 * v_cat.kcal_per_100g * v_scale)
           and v_tol_p and v_tol_c and v_tol_f;
      if v_p is not null and v_c is not null and v_f is not null then
        v_atw := abs(v_kcal - (4 * v_p + 4 * v_c + 9 * v_f)) <= greatest(50, 0.25 * v_kcal);
      else
        v_atw := true;
      end if;
    end if;
    if not (v_tol and v_atw and v_complete = 'full_macros') then
      v_source := 'user_manual';
      v_class := 'E3_ai_confirmed';
    else
      v_source := case when v_food like 'zync:%' then 'zync_recipe' else 'nutrition_db' end;
      if v_prec in ('ai_visual_estimate', 'visual_estimate', 'unknown') then
        v_class := 'E3_ai_confirmed';
      elsif v_prec = 'weighed_gram_ml' then
        v_class := 'E1_reference_weighed';
      elsif v_prec = 'household_unit' then
        v_class := 'E2_reference_household';
      else
        v_class := 'E3_ai_confirmed';
      end if;
    end if;
  elsif v_claim = 'packaged_label_user' then
    v_source := 'packaged_label_user';
    if v_complete = 'full_macros' and v_prec in ('weighed_gram_ml', 'household_unit') then
      v_class := 'E2_reference_household';
    else
      v_class := 'E3_ai_confirmed';
    end if;
  elsif coalesce(v_food, '') like 'custom:%' then
    v_source := 'user_manual';
    v_class := 'E3_ai_confirmed';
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

-- ---------------------------------------------------------------------------
-- 5. Reject photo bytes / data URIs in ledger payloads (recursive, case-insensitive)
-- ---------------------------------------------------------------------------
create or replace function public.nutrition_assert_no_photo_bytes(p jsonb)
returns void
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_key text;
  v_val jsonb;
  v_elem jsonb;
  v_forbidden text[] := array[
    'raw_photo_bytes',
    'photo_bytes',
    'photo_base64',
    'image_base64',
    'image_bytes',
    'raw_jpeg'
  ];
begin
  if p is null then
    return;
  end if;
  if pg_catalog.jsonb_typeof(p) = 'null' then
    return;
  end if;
  if pg_catalog.jsonb_typeof(p) = 'string' then
    if (p #>> '{}') ilike '%data:image/%' then
      raise exception '400 photo_bytes_forbidden' using errcode = '22023';
    end if;
    return;
  end if;
  if pg_catalog.jsonb_typeof(p) = 'array' then
    for v_elem in select value from pg_catalog.jsonb_array_elements(p)
    loop
      perform public.nutrition_assert_no_photo_bytes(v_elem);
    end loop;
    return;
  end if;
  if pg_catalog.jsonb_typeof(p) = 'object' then
    for v_key, v_val in select key, value from pg_catalog.jsonb_each(p)
    loop
      if lower(v_key) = any (v_forbidden)
         and pg_catalog.jsonb_typeof(v_val) is distinct from 'null' then
        raise exception '400 photo_bytes_forbidden' using errcode = '22023';
      end if;
      perform public.nutrition_assert_no_photo_bytes(v_val);
    end loop;
  end if;
end;
$$;

revoke all on function public.nutrition_assert_no_photo_bytes(jsonb) from public, anon;
grant execute on function public.nutrition_assert_no_photo_bytes(jsonb) to authenticated, postgres, service_role;

-- ---------------------------------------------------------------------------
-- 6. log_meal_event: increment Meal Memory use_count without mutating items
-- ---------------------------------------------------------------------------
create or replace function public.log_meal_event(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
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
  v_mem uuid;
begin
  perform pg_advisory_xact_lock(hashtext('nutrition:' || v_uid::text));
  perform public.nutrition_assert_no_photo_bytes(p_payload);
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

  v_mem := nullif(p_payload->>'meal_memory_id', '')::uuid;
  if v_mem is not null then
    update public.meal_memories
       set use_count = use_count + 1,
           last_used_at = v_now
     where meal_memory_id = v_mem
       and user_id = v_uid
       and archived_at is null;
  end if;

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

-- ---------------------------------------------------------------------------
-- 7. correct_meal_event: same photo-byte rejection as log_meal_event
-- ---------------------------------------------------------------------------
create or replace function public.correct_meal_event(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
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
  perform public.nutrition_assert_no_photo_bytes(p_payload);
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

-- ---------------------------------------------------------------------------
-- 8. repeat_meal_memory: independent meal_id, never mutates template items
-- ---------------------------------------------------------------------------
create or replace function public.repeat_meal_memory(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.nutrition_require_uid();
  v_mem uuid;
  v_row public.meal_memories%rowtype;
  v_scale numeric;
  v_items jsonb := '[]'::jsonb;
  v_item jsonb;
  v_omit jsonb;
  v_log jsonb;
  v_qty numeric;
begin
  v_mem := (p_payload->>'meal_memory_id')::uuid;
  if v_mem is null then
    raise exception '400 invalid_payload' using errcode = '22023';
  end if;
  select * into v_row
    from public.meal_memories
   where meal_memory_id = v_mem and user_id = v_uid;
  if not found then
    raise exception '403 forbidden' using errcode = '42501';
  end if;
  if v_row.archived_at is not null then
    raise exception '404 meal_memory_archived' using errcode = 'P0002';
  end if;
  v_scale := coalesce((p_payload->>'scale')::numeric, 1);
  if v_scale not in (0.5, 0.75, 1, 1.25, 1.5) then
    raise exception '400 invalid_payload' using errcode = '22023';
  end if;
  v_omit := coalesce(p_payload->'omitted_item_ids', '[]'::jsonb);
  for v_item in select value from jsonb_array_elements(coalesce(v_row.items, '[]'::jsonb))
  loop
    if v_omit @> jsonb_build_array(v_item->>'item_id') then
      continue;
    end if;
    v_item := v_item - 'evidence_class';
    v_qty := nullif(v_item->>'grams', '')::numeric;
    if v_qty is not null then
      v_item := v_item || jsonb_build_object('grams', round(v_qty * v_scale, 1));
    end if;
    v_qty := nullif(v_item->>'ml', '')::numeric;
    if v_qty is not null then
      v_item := v_item || jsonb_build_object('ml', round(v_qty * v_scale, 1));
    end if;
    v_qty := nullif(v_item->>'display_qty', '')::numeric;
    if v_qty is not null then
      v_item := v_item || jsonb_build_object('display_qty', round(v_qty * v_scale, 1));
    end if;
    v_item := v_item || jsonb_build_object(
      'calories', round((v_item->>'calories')::numeric * v_scale, 1),
      'protein_g', case when v_item->>'protein_g' is null then null else round((v_item->>'protein_g')::numeric * v_scale, 1) end,
      'carbs_g', case when v_item->>'carbs_g' is null then null else round((v_item->>'carbs_g')::numeric * v_scale, 1) end,
      'fat_g', case when v_item->>'fat_g' is null then null else round((v_item->>'fat_g')::numeric * v_scale, 1) end
    );
    v_items := v_items || jsonb_build_array(v_item);
  end loop;

  v_log := jsonb_build_object(
    'meal_id', p_payload->>'meal_id',
    'local_date', p_payload->>'local_date',
    'recorded_timezone', coalesce(p_payload->>'recorded_timezone', 'America/Bogota'),
    'eaten_at', p_payload->'eaten_at',
    'slot', coalesce(p_payload->>'slot', v_row.default_slot, 'lunch'),
    'items', v_items,
    'meal_memory_id', v_mem,
    'idempotency_key', p_payload->>'idempotency_key'
  );
  return public.log_meal_event(v_log);
end;
$$;

create or replace function public.nutrition_ingest_catalog_item(p_row jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id text := p_row->>'food_id';
begin
  perform public.nutrition_assert_icbf_blocked(
    v_id,
    p_row->>'license_tag',
    concat_ws(
      ' ',
      p_row->>'composition_source',
      p_row->>'source_id',
      p_row->>'source_version',
      p_row->>'source_ref_code'
    )
  );
  perform public.nutrition_assert_approved_license(p_row->>'license_tag');
  if pg_catalog.current_setting('role', true) in ('authenticated', 'anon')
     or session_user in ('authenticated', 'anon') then
    raise exception '403 forbidden' using errcode = '42501';
  end if;
  insert into public.food_catalog_items (
    food_id, catalog_version, canonical_name_en, canonical_name_es,
    region_tags, aliases_es, preparation_method,
    kcal_per_100g, protein_g_per_100g, carbs_g_per_100g, fat_g_per_100g,
    household_units, composition_source, source_ref_code,
    source_id, source_version, license_tag, disambiguation_required, updated_at
  ) values (
    v_id,
    coalesce(p_row->>'catalog_version', 'latam-cat-1.0.0'),
    p_row->>'canonical_name_en',
    p_row->>'canonical_name_es',
    coalesce(array(select jsonb_array_elements_text(p_row->'region_tags')), '{}'),
    coalesce(array(select jsonb_array_elements_text(p_row->'aliases_es')), '{}'),
    coalesce(p_row->>'preparation_method', 'unknown'),
    (p_row->>'kcal_per_100g')::numeric,
    nullif(p_row->>'protein_g_per_100g','')::numeric,
    nullif(p_row->>'carbs_g_per_100g','')::numeric,
    nullif(p_row->>'fat_g_per_100g','')::numeric,
    coalesce(p_row->'household_units', '[]'::jsonb),
    p_row->>'composition_source',
    p_row->>'source_ref_code',
    p_row->>'source_id',
    p_row->>'source_version',
    p_row->>'license_tag',
    coalesce((p_row->>'disambiguation_required')::boolean, false),
    now()
  )
  on conflict (food_id) do update set
    canonical_name_en = excluded.canonical_name_en,
    canonical_name_es = excluded.canonical_name_es,
    updated_at = now();
  return jsonb_build_object('food_id', v_id);
end;
$$;

revoke all on function public.repeat_meal_memory(jsonb) from public, anon;
revoke all on function public.nutrition_ingest_catalog_item(jsonb) from public, anon, authenticated;
grant execute on function public.repeat_meal_memory(jsonb) to authenticated, service_role;
grant execute on function public.nutrition_ingest_catalog_item(jsonb) to postgres, service_role;

revoke all on function public.log_meal_event(jsonb) from public, anon;
grant execute on function public.log_meal_event(jsonb) to authenticated, service_role;
revoke all on function public.correct_meal_event(jsonb) from public, anon;
grant execute on function public.correct_meal_event(jsonb) to authenticated, service_role;
revoke all on function public.nutrition_derive_item(jsonb, uuid) from public, anon;
grant execute on function public.nutrition_derive_item(jsonb, uuid) to postgres, service_role;

comment on table public.food_catalog_items is
  'USDA FDC CC0 + Zync-decomposed CC0 LatAm catalog. ICBF TCAC 2018 rows are forbidden until written authorization unlocks nutrition_license_gates.icbf_tcac_2018.';

commit;
