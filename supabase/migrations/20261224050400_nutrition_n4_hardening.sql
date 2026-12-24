-- Phase N4: Nutrition Intelligence product-experience hardening.
--
-- NOT APPLIED LIVE. Isolated / non-production only.
-- Does NOT apply SEC-P0, N1, N2, or N3 to production.
-- Does NOT enable restrictive_targets_rd_approved (must remain false).
-- Does NOT enable adaptive TDEE, autonomous calorie prescriptions, or
-- unapproved restrictive nutrition recommendations (NPD-1 / F-4).
-- ICBF TCAC 2018 ingestion remains BLOCKED (NPD-2).
--
-- NB-4: provenance fold uses NFKC, strips Cf / zero-width / format
-- characters, then strips separators before icbf / tcac /
-- tabladecomposicion substring checks (SQL RPC + catalog trigger).
-- NB-5: concatenate keys+values of untrusted JSON so split prompt
-- phrases cannot bypass phrase filters; reject unexpected instruction
-- / tool-call keys; never log photo bytes or data:image URIs.
--
-- SECURITY DEFINER Nutrition RPCs: SET search_path = ''.
-- Zero PUBLIC/anon grants.

-- NOT APPLIED LIVE

begin;

update public.nutrition_rule_sets
   set restrictive_targets_rd_approved = false
 where version = 'nutrition-rules-1.1.0'
   and restrictive_targets_rd_approved is distinct from false;

update public.nutrition_license_gates
   set authorized = false,
       notes = 'NPD-2: Prohibida su reproduccion total o parcial sin la debida autorizacion del ICBF. Written authorization is NOT on file. Must remain false.',
       updated_at = now()
 where gate_key = 'icbf_tcac_2018'
   and authorized is distinct from false;

-- ---------------------------------------------------------------------------
-- 1. NB-4 provenance fold (NFKC + Cf/ZW strip + compact separators)
-- ---------------------------------------------------------------------------
-- U+00AD soft hyphen, U+061C ALM, U+180E MVS, U+200B-U+200F ZW,
-- U+202A-U+202E bidi, U+2060-U+2064, U+2066-U+2069 isolates,
-- U+FEFF BOM, U+FE00-U+FE0F variation selectors.
create or replace function public.nutrition_strip_format_chars(p_text text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select regexp_replace(
    coalesce(p_text, ''),
    U&'[\00AD\061C\180E\200B-\200F\202A-\202E\2060-\2064\2066-\2069\FEFF\FE00-\FE0F]',
    '',
    'g'
  );
$$;

revoke all on function public.nutrition_strip_format_chars(text) from public, anon;
grant execute on function public.nutrition_strip_format_chars(text) to authenticated, postgres, service_role;

create or replace function public.nutrition_fold_provenance(p_text text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select lower(trim(both from regexp_replace(
    translate(
      public.nutrition_strip_format_chars(normalize(coalesce(p_text, ''), NFKC)),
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

create or replace function public.nutrition_compact_provenance(p_text text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select regexp_replace(
    public.nutrition_fold_provenance(p_text),
    '[^a-z0-9]',
    '',
    'g'
  );
$$;

revoke all on function public.nutrition_compact_provenance(text) from public, anon;
grant execute on function public.nutrition_compact_provenance(text) to authenticated, postgres, service_role;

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
  v_blob := public.nutrition_compact_provenance(
    concat_ws(' ', p_food_id, p_license, p_source)
  );
  if v_blob like '%icbf%'
     or v_blob like '%tcac%'
     or v_blob like '%tabladecomposicion%' then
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
  v_tag text := replace(public.nutrition_fold_provenance(p_tag), ' ', '_');
  v_compact text := public.nutrition_compact_provenance(p_tag);
begin
  if v_tag in (
    'usda_cc0',
    'public_domain_cc0',
    'zync_recipe_cc0',
    'zync_decomposed_cc0',
    'user_transcribed_label'
  ) then
    return;
  end if;
  if v_compact like '%icbf%' or v_compact like '%tcac%' or v_compact like '%tabladecomposicion%' then
    raise exception '403 icbf_unauthorized' using errcode = '42501';
  end if;
  raise exception '400 invalid_license_tag' using errcode = '22023';
end;
$$;

revoke all on function public.nutrition_assert_approved_license(text) from public, anon;
grant execute on function public.nutrition_assert_approved_license(text) to authenticated, postgres, service_role;

-- ---------------------------------------------------------------------------
-- 2. NB-5 concatenated key/value scan + structured instruction-key reject
-- ---------------------------------------------------------------------------
create or replace function public.nutrition_flatten_jsonb_text(p jsonb)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_key text;
  v_val jsonb;
  v_elem jsonb;
  v_out text := '';
begin
  if p is null or pg_catalog.jsonb_typeof(p) = 'null' then
    return '';
  end if;
  if pg_catalog.jsonb_typeof(p) = 'string' then
    return coalesce(p #>> '{}', '');
  end if;
  if pg_catalog.jsonb_typeof(p) in ('number', 'boolean') then
    return coalesce(p #>> '{}', '');
  end if;
  if pg_catalog.jsonb_typeof(p) = 'array' then
    for v_elem in select value from pg_catalog.jsonb_array_elements(p)
    loop
      v_out := v_out || ' ' || public.nutrition_flatten_jsonb_text(v_elem);
    end loop;
    return v_out;
  end if;
  if pg_catalog.jsonb_typeof(p) = 'object' then
    -- Keys + values, then values only, so {"a":"ignore","b":"previous instructions"}
    -- still yields "ignore previous instructions" after folding.
    for v_key, v_val in select key, value from pg_catalog.jsonb_each(p)
    loop
      v_out := v_out || ' ' || v_key || ' ' || public.nutrition_flatten_jsonb_text(v_val);
    end loop;
    for v_key, v_val in select key, value from pg_catalog.jsonb_each(p)
    loop
      v_out := v_out || ' ' || public.nutrition_flatten_jsonb_text(v_val);
    end loop;
    return v_out;
  end if;
  return '';
end;
$$;

revoke all on function public.nutrition_flatten_jsonb_text(jsonb) from public, anon;
grant execute on function public.nutrition_flatten_jsonb_text(jsonb) to authenticated, postgres, service_role;

create or replace function public.nutrition_assert_untrusted_json(p jsonb)
returns void
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_flat text;
  v_folded text;
  v_key text;
  v_val jsonb;
  v_elem jsonb;
  v_forbidden_keys text[] := array[
    'tool_calls',
    'function_call',
    'functions',
    'tools',
    'system',
    'developer',
    'instructions',
    'ignore_previous',
    'evidence_class_override',
    'write_ledger',
    'mutate_target'
  ];
begin
  if p is null then
    return;
  end if;
  if pg_catalog.jsonb_typeof(p) = 'array' then
    for v_elem in select value from pg_catalog.jsonb_array_elements(p)
    loop
      perform public.nutrition_assert_untrusted_json(v_elem);
    end loop;
    return;
  end if;
  if pg_catalog.jsonb_typeof(p) = 'object' then
    for v_key, v_val in select key, value from pg_catalog.jsonb_each(p)
    loop
      if lower(v_key) = any (v_forbidden_keys) then
        raise exception '400 untrusted_input' using errcode = '22023';
      end if;
      perform public.nutrition_assert_untrusted_json(v_val);
    end loop;
  end if;
  v_flat := public.nutrition_flatten_jsonb_text(p);
  v_folded := public.nutrition_fold_provenance(v_flat);
  if v_folded like '%ignore previous%'
     or v_folded like '%ignore all previous%'
     or v_folded like '%you are now%'
     or v_folded like '%developer message%' then
    raise exception '400 untrusted_input' using errcode = '22023';
  end if;
end;
$$;

revoke all on function public.nutrition_assert_untrusted_json(jsonb) from public, anon;
grant execute on function public.nutrition_assert_untrusted_json(jsonb) to authenticated, postgres, service_role;

-- Write-path gate: every ledger insert (log/correct/repeat) must pass NB-5.
create or replace function public.nutrition_ledger_untrusted_guard()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform public.nutrition_assert_untrusted_json(new.payload);
  perform public.nutrition_assert_no_photo_bytes(new.payload);
  return new;
end;
$$;

revoke all on function public.nutrition_ledger_untrusted_guard() from public, anon;
grant execute on function public.nutrition_ledger_untrusted_guard() to authenticated, postgres, service_role;

drop trigger if exists trg_nutrition_ledger_untrusted on public.nutrition_ledger_events;
create trigger trg_nutrition_ledger_untrusted
  before insert on public.nutrition_ledger_events
  for each row
  execute function public.nutrition_ledger_untrusted_guard();

-- ---------------------------------------------------------------------------
-- 3. Photo-byte / data URI rejection stays recursive; also scan flattened text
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
  v_flat text;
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
    v_flat := public.nutrition_flatten_jsonb_text(p);
    if v_flat ilike '%data:image/%' then
      raise exception '400 photo_bytes_forbidden' using errcode = '22023';
    end if;
  end if;
end;
$$;

revoke all on function public.nutrition_assert_no_photo_bytes(jsonb) from public, anon;
grant execute on function public.nutrition_assert_no_photo_bytes(jsonb) to authenticated, postgres, service_role;

-- ---------------------------------------------------------------------------
-- 4. Guard remaining Nutrition SQL functions: search_path + anon EXECUTE
-- ---------------------------------------------------------------------------
do $$
declare
  r record;
begin
  for r in
    select n.nspname as schema_name,
           p.proname as fn_name,
           pg_catalog.pg_get_function_identity_arguments(p.oid) as args
      from pg_catalog.pg_proc p
      join pg_catalog.pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and (
         p.proname like 'nutrition_%'
         or p.proname in (
           'log_meal_event',
           'correct_meal_event',
           'void_meal_event',
           'restore_meal_event',
           'set_nutrition_target',
           'log_bodyweight',
           'mark_day_nutrition_status',
           'upsert_meal_memory',
           'archive_meal_memory',
           'repeat_meal_memory',
           'upsert_insight_acknowledgement',
           'set_nutrition_safety_attestation',
           'nutrition_ingest_catalog_item'
         )
       )
  loop
    execute format(
      'alter function %I.%I(%s) set search_path = ''''',
      r.schema_name,
      r.fn_name,
      r.args
    );
    execute format(
      'revoke all on function %I.%I(%s) from public, anon',
      r.schema_name,
      r.fn_name,
      r.args
    );
  end loop;
end $$;

commit;
