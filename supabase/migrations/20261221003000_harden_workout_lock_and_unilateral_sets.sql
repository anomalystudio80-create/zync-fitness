-- Hardening (v1.0-rc5): tamper-proof RF-2 / AS-64 workout lock, append
-- RPC ownership + post-lock event allow-list, and unilateral workout_sets
-- uniqueness that includes side.
--
-- NOT APPLIED LIVE. Local file only until someone pushes this migration.
-- Depends on:
--   20261221001000_server_write_rpc_and_workout_lock.sql
--   20261221002000_exercise_classification_registry.sql
-- Do NOT apply this against the live Supabase project from this PR.
--
-- Privilege sync (already applied live; recorded here so repo == DB):
--   REVOKE UPDATE, DELETE, TRUNCATE ON public.workout_sets
--     FROM anon, authenticated;
--   REVOKE EXECUTE ON FUNCTION public.touch_workout_lock()
--     FROM PUBLIC, anon, authenticated;

-- NOT APPLIED LIVE

-- ---------------------------------------------------------------------------
-- 1. Backfill locked_at on older Completed rows BEFORE attaching the
--    strict immutability check. public.workouts has created_at, not
--    updated_at (0001_init).
-- ---------------------------------------------------------------------------
update public.workouts
set locked_at = coalesce(locked_at, created_at, now())
where status = 'Completed'
  and locked_at is null;

-- ---------------------------------------------------------------------------
-- 2. Tamper-proof RF-2 lock (AS-64)
--    Once OLD.status = 'Completed' or OLD.locked_at is set:
--      - refuse changing status out of 'Completed'
--      - refuse clearing or modifying locked_at
--      - refuse DELETE
--    Pending → Completed still stamps locked_at.
-- ---------------------------------------------------------------------------
create or replace function public.touch_workout_lock()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    if old.status = 'Completed' or old.locked_at is not null then
      raise exception 'AS-64: completed workouts cannot be modified or deleted'
        using errcode = 'P0001';
    end if;
    return old;
  end if;

  if tg_op = 'INSERT' then
    if new.status = 'Completed' then
      new.locked_at := coalesce(new.locked_at, now());
    end if;
    return new;
  end if;

  -- UPDATE: stamp lock on the first transition into Completed.
  if new.status = 'Completed' and old.status is distinct from 'Completed' then
    new.locked_at := coalesce(new.locked_at, now());
  end if;

  if old.status = 'Completed' or old.locked_at is not null then
    if new.status is distinct from 'Completed' then
      raise exception 'AS-64: completed workouts cannot be modified or deleted'
        using errcode = 'P0001';
    end if;
    if new.locked_at is distinct from old.locked_at then
      raise exception 'AS-64: completed workouts cannot be modified or deleted'
        using errcode = 'P0001';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists workouts_touch_lock on public.workouts;
create trigger workouts_touch_lock
  before insert or update or delete on public.workouts
  for each row execute function public.touch_workout_lock();

revoke execute on function public.touch_workout_lock() from public, anon, authenticated;

comment on function public.touch_workout_lock() is
  'RF-2 / AS-64: stamp locked_at on Completed; refuse status unlock, locked_at edits, and DELETE of a Completed/locked workout.';

-- ---------------------------------------------------------------------------
-- 3. Unilateral uniqueness: (workout_exercise_id, set_index, side)
--    NULL side is coalesced to '' so bilateral retries still collide.
--    Left and right at the same set_index no longer collide.
-- ---------------------------------------------------------------------------
alter table public.workout_sets
  drop constraint if exists workout_sets_exercise_set_index_key;

drop index if exists public.workout_sets_exercise_set_index_key;

create unique index if not exists workout_sets_exercise_set_index_side_key
  on public.workout_sets (
    workout_exercise_id,
    set_index,
    (coalesce(side, ''))
  );

comment on index public.workout_sets_exercise_set_index_side_key is
  'One row per (exercise, set_index, side). COALESCE(side, '''') so NULL/bilateral retries dedupe; left and right at the same set_index do not collide.';

-- Privilege hygiene already live: clients may SELECT/INSERT unconfirmed
-- rows. Confirmed writes go through confirm_workout_sets(). Confirmed
-- rows are never updated or deleted (soft voids on the ledger).
revoke update, delete, truncate on public.workout_sets from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. confirm_workout_sets — same contract, ON CONFLICT includes side
-- ---------------------------------------------------------------------------
create or replace function public.confirm_workout_sets(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_item jsonb;
  v_now timestamptz := timezone('utc', now());
  v_workout public.workouts%rowtype;
  v_seq bigint;
  v_event_id uuid;
  v_idempotency text;
  v_existing public.muscle_intelligence_events%rowtype;
  v_set_id uuid;
  v_results jsonb := '[]'::jsonb;
  v_events jsonb := '[]'::jsonb;
  v_source text;
  v_confirmation text;
  v_confirmed_by text;
  v_value_origin text;
  v_set_type text;
  v_side text;
  v_workout_id uuid;
  v_exercise_id uuid;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED: sign in required'
      using errcode = '28000';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_uid::text, 0));

  for v_item in
    select value from jsonb_array_elements(coalesce(p_payload -> 'sets', '[]'::jsonb))
  loop
    v_workout_id := nullif(v_item ->> 'workout_id', '')::uuid;
    v_exercise_id := nullif(v_item ->> 'workout_exercise_id', '')::uuid;
    v_confirmation := v_item ->> 'confirmation_state';
    v_confirmed_by := v_item ->> 'confirmed_by';
    v_value_origin := v_item ->> 'value_origin';
    v_set_type := v_item ->> 'set_type';
    v_source := v_item ->> 'source';
    v_side := nullif(v_item ->> 'side', '');
    v_idempotency := coalesce(
      nullif(v_item ->> 'idempotency_key', ''),
      'set:' || v_exercise_id::text || ':' || (v_item ->> 'set_index') || ':' || coalesce(v_side, 'both') || ':1'
    );

    if v_confirmation is distinct from 'confirmed'
       or v_confirmed_by is distinct from 'player'
       or v_value_origin not in ('typed', 'edited', 'accepted_prefill')
       or v_set_type not in ('working', 'warmup', 'other', 'unclassified')
       or (v_source is not null and v_source not in ('player', 'player_confirmed'))
    then
      raise exception 'INVALID_CONFIRMATION: confirmation_state, confirmed_by, value_origin, and set_type are required'
        using errcode = '22023';
    end if;

    select * into v_workout
    from public.workouts w
    where w.id = v_workout_id;

    if not found or v_workout.user_id is distinct from v_uid then
      raise exception 'NOT_OWNER: workout does not belong to the signed-in user'
        using errcode = '42501';
    end if;

    if v_workout.locked_at is not null or v_workout.status = 'Completed' then
      raise exception 'AS-64: completed workouts cannot be edited'
        using errcode = 'P0001';
    end if;

    if not exists (
      select 1 from public.workout_exercises e
      where e.id = v_exercise_id and e.workout_id = v_workout_id
    ) then
      raise exception 'INVALID_CONFIRMATION: exercise does not belong to workout'
        using errcode = '22023';
    end if;

    select * into v_existing
    from public.muscle_intelligence_events
    where user_id = v_uid and idempotency_key = v_idempotency;

    if found then
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'kind', 'duplicate',
        'event_id', v_existing.event_id,
        'idempotency_key', v_existing.idempotency_key,
        'recorded_at', v_existing.recorded_at,
        'seq', v_existing.seq
      ));
      v_events := v_events || jsonb_build_array(to_jsonb(v_existing));
      continue;
    end if;

    v_event_id := coalesce(nullif(v_item ->> 'id', '')::uuid, gen_random_uuid());
    v_seq := public.next_muscle_intelligence_seq(v_uid);

    insert into public.workout_sets (
      id,
      user_id,
      workout_id,
      workout_exercise_id,
      set_index,
      reps,
      weight_kg,
      rir,
      side,
      set_type,
      source,
      confirmation_state,
      confirmed_at,
      confirmed_by,
      value_origin,
      load_convention,
      assistance_kg,
      created_at,
      updated_at
    )
    values (
      v_event_id,
      v_uid,
      v_workout_id,
      v_exercise_id,
      (v_item ->> 'set_index')::integer,
      nullif(v_item ->> 'reps', '')::integer,
      nullif(v_item ->> 'weight_kg', '')::double precision,
      nullif(v_item ->> 'rir', '')::integer,
      v_side,
      v_set_type,
      'player',
      'confirmed',
      coalesce(nullif(v_item ->> 'confirmed_at', '')::timestamptz, v_now),
      'player',
      v_value_origin,
      nullif(v_item ->> 'load_convention', ''),
      nullif(v_item ->> 'assistance_kg', '')::double precision,
      v_now,
      v_now
    )
    on conflict (workout_exercise_id, set_index, (coalesce(side, ''))) do nothing
    returning id into v_set_id;

    insert into public.muscle_intelligence_events (
      event_id,
      user_id,
      event_type,
      recorded_at,
      seq,
      idempotency_key,
      local_date,
      timezone,
      source,
      rule_set_version,
      classification_version,
      payload
    )
    values (
      v_event_id,
      v_uid,
      'set_logged',
      v_now,
      v_seq,
      v_idempotency,
      coalesce(nullif(v_item ->> 'local_date', '')::date, v_workout.date),
      coalesce(nullif(v_item ->> 'timezone', ''), 'America/Bogota'),
      'player_confirmed',
      coalesce(nullif(v_item ->> 'rule_set_version', ''), 'muscle-rules-1.0.0'),
      coalesce(nullif(v_item ->> 'classification_version', ''), 'muscle-class-1.0.0'),
      jsonb_build_object(
        'workout_id', v_workout_id,
        'workout_exercise_id', v_exercise_id,
        'exercise_instance_id', coalesce(nullif(v_item ->> 'exercise_instance_id', ''), v_exercise_id::text),
        'exercise_name', coalesce(v_item ->> 'exercise_name', ''),
        'set_index', (v_item ->> 'set_index')::integer,
        'set_type', v_set_type,
        'reps', nullif(v_item ->> 'reps', '')::integer,
        'weight_kg', nullif(v_item ->> 'weight_kg', '')::double precision,
        'time_seconds', null,
        'effort', case
          when nullif(v_item ->> 'rir', '') is not null
            then jsonb_build_object('kind', 'rir', 'value', (v_item ->> 'rir')::integer)
          else jsonb_build_object('kind', 'none')
        end,
        'side', v_side,
        'rule_set_version', coalesce(nullif(v_item ->> 'rule_set_version', ''), 'muscle-rules-1.0.0'),
        'classification_version', coalesce(nullif(v_item ->> 'classification_version', ''), 'muscle-class-1.0.0'),
        'completion_evidence', jsonb_build_object(
          'confirmed', true,
          'captured_at', coalesce(nullif(v_item ->> 'confirmed_at', ''), v_now::text)
        )
      )
    )
    on conflict (user_id, idempotency_key) do nothing;

    select * into v_existing
    from public.muscle_intelligence_events
    where user_id = v_uid and idempotency_key = v_idempotency;

    v_results := v_results || jsonb_build_array(jsonb_build_object(
      'kind', 'appended',
      'event_id', v_existing.event_id,
      'idempotency_key', v_existing.idempotency_key,
      'recorded_at', v_existing.recorded_at,
      'seq', v_existing.seq,
      'workout_set_id', coalesce(v_set_id, v_event_id)
    ));
    v_events := v_events || jsonb_build_array(to_jsonb(v_existing));
  end loop;

  return jsonb_build_object('sets', v_results, 'events', v_events);
end;
$$;

revoke all on function public.confirm_workout_sets(jsonb) from public, anon;
grant execute on function public.confirm_workout_sets(jsonb) to authenticated, postgres, service_role;

-- ---------------------------------------------------------------------------
-- 5. append_muscle_intelligence_event
--    Always verify auth.uid() ownership of any referenced workout_id.
--    Derive workout_id from workout_sets when set_id is supplied without
--    workout_id.
--
--    Writable event types (this RPC never accepts set_logged):
--      set_voided, workout_completed, workout_voided,
--      identity_override, pending_resolution, resolution_applied,
--      resolution_not_applied, pending_cleared_by_override
--
--    POST-LOCK allow-list (v1.0-rc5 K-2 resolution / identity pins).
--    These may append after status = 'Completed' or locked_at is set.
--    They never mutate workout_sets and never unlock the workout:
--      identity_override
--      pending_resolution
--      resolution_applied
--      resolution_not_applied
--      pending_cleared_by_override
--
--    Refused on a Completed / locked workout (AS-64):
--      set_logged / set_confirmed (not writable here; confirm_workout_sets
--        also refuses)
--      set_voided
--      workout_completed
--      workout_voided
--      any other event_type
-- ---------------------------------------------------------------------------
create or replace function public.append_muscle_intelligence_event(p_event jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_now timestamptz := timezone('utc', now());
  v_type text := p_event ->> 'event_type';
  v_key text := p_event ->> 'idempotency_key';
  v_existing public.muscle_intelligence_events%rowtype;
  v_event_id uuid;
  v_seq bigint;
  v_payload jsonb := coalesce(p_event -> 'payload', '{}'::jsonb);
  v_workout public.workouts%rowtype;
  v_workout_id uuid;
  v_set_id uuid;
  v_set_workout_id uuid;
  v_set_user_id uuid;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED: sign in required'
      using errcode = '28000';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_uid::text, 0));

  if v_type not in (
    'set_voided',
    'workout_completed',
    'workout_voided',
    'identity_override',
    'pending_resolution',
    'resolution_applied',
    'resolution_not_applied',
    'pending_cleared_by_override'
  ) then
    raise exception 'INVALID_CONFIRMATION: event_type % is not writable here', v_type
      using errcode = '22023';
  end if;

  if v_key is null or v_key = '' then
    raise exception 'INVALID_CONFIRMATION: idempotency_key is required'
      using errcode = '22023';
  end if;

  v_workout_id := nullif(v_payload ->> 'workout_id', '')::uuid;
  v_set_id := coalesce(
    nullif(v_payload ->> 'set_id', '')::uuid,
    nullif(v_payload ->> 'workout_set_id', '')::uuid,
    nullif(p_event ->> 'set_id', '')::uuid
  );

  if v_set_id is not null then
    select ws.workout_id, ws.user_id
      into v_set_workout_id, v_set_user_id
    from public.workout_sets ws
    where ws.id = v_set_id;

    if not found or v_set_user_id is distinct from v_uid then
      raise exception 'NOT_OWNER: set does not belong to the signed-in user'
        using errcode = '42501';
    end if;

    if v_workout_id is not null and v_workout_id is distinct from v_set_workout_id then
      raise exception 'INVALID_CONFIRMATION: workout_id does not match set'
        using errcode = '22023';
    end if;

    v_workout_id := coalesce(v_workout_id, v_set_workout_id);
  end if;

  if v_type in ('set_voided', 'workout_completed', 'workout_voided')
     and v_workout_id is null then
    raise exception 'INVALID_CONFIRMATION: workout_id is required'
      using errcode = '22023';
  end if;

  if v_workout_id is not null then
    select * into v_workout
    from public.workouts w
    where w.id = v_workout_id;

    if not found or v_workout.user_id is distinct from v_uid then
      raise exception 'NOT_OWNER: workout does not belong to the signed-in user'
        using errcode = '42501';
    end if;

    -- Post-lock allow-list: K-2 resolution / identity pins only.
    if v_workout.locked_at is not null or v_workout.status = 'Completed' then
      if v_type not in (
        'identity_override',
        'pending_resolution',
        'resolution_applied',
        'resolution_not_applied',
        'pending_cleared_by_override'
      ) then
        raise exception 'AS-64: completed workouts cannot be modified or deleted'
          using errcode = 'P0001';
      end if;
    end if;
  end if;

  select * into v_existing
  from public.muscle_intelligence_events
  where user_id = v_uid and idempotency_key = v_key;

  if found then
    return jsonb_build_object('kind', 'duplicate', 'event', to_jsonb(v_existing));
  end if;

  v_event_id := coalesce(nullif(p_event ->> 'event_id', '')::uuid, gen_random_uuid());
  v_seq := public.next_muscle_intelligence_seq(v_uid);

  insert into public.muscle_intelligence_events (
    event_id,
    user_id,
    event_type,
    recorded_at,
    seq,
    idempotency_key,
    local_date,
    timezone,
    source,
    rule_set_version,
    classification_version,
    payload
  )
  values (
    v_event_id,
    v_uid,
    v_type,
    v_now,
    v_seq,
    v_key,
    coalesce(nullif(p_event ->> 'local_date', '')::date, (timezone('utc', now()))::date),
    coalesce(nullif(p_event ->> 'timezone', ''), 'America/Bogota'),
    coalesce(nullif(p_event ->> 'source', ''), 'player_confirmed'),
    nullif(p_event ->> 'rule_set_version', ''),
    nullif(p_event ->> 'classification_version', ''),
    v_payload
  )
  on conflict (user_id, idempotency_key) do nothing;

  select * into v_existing
  from public.muscle_intelligence_events
  where user_id = v_uid and idempotency_key = v_key;

  return jsonb_build_object('kind', 'appended', 'event', to_jsonb(v_existing));
end;
$$;

revoke all on function public.append_muscle_intelligence_event(jsonb) from public, anon;
grant execute on function public.append_muscle_intelligence_event(jsonb) to authenticated, postgres, service_role;
