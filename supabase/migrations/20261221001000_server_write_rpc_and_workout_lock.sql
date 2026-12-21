-- Server write phase (v1.0-rc5): confirmed workout_sets RPC, Muscle
-- Intelligence ledger append, RF-2 workout lock, K-2 resolution events.
--
-- NOT APPLIED LIVE. Local file only until someone pushes this migration.
-- Depends on:
--   20261220000500_rule_set_registry.sql
--   20261220001000_muscle_intelligence_ledger.sql
--   20261220003000_workout_sets_phase3_capture.sql
-- Authenticated clients may SELECT their own ledger rows. Confirmed
-- workout_sets inserts and ledger appends go through SECURITY DEFINER
-- RPCs with explicit auth.uid() ownership checks. recorded_at is
-- server now() only. Corrections are append-only (soft voids).
--
-- Client INSERT of confirmation_state = 'confirmed' is refused so the
-- write RPC is the confirm path once this file is applied. Direct
-- INSERT of unconfirmed / legacy rows stays allowed (read + fallback
-- compatibility). TypeScript still falls back to a table insert when
-- the RPC is not in the schema cache yet.

-- NOT APPLIED LIVE

-- ---------------------------------------------------------------------------
-- RF-2 workout lock
-- ---------------------------------------------------------------------------
alter table public.workouts
  add column if not exists locked_at timestamptz;

comment on column public.workouts.locked_at is
  'RF-2: set when the workout is saved/completed. Post-save set edits are AS-64.';

create or replace function public.touch_workout_lock()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.status = 'Completed' and (old.status is distinct from 'Completed') then
    new.locked_at := coalesce(new.locked_at, now());
  end if;
  if tg_op = 'INSERT' and new.status = 'Completed' then
    new.locked_at := coalesce(new.locked_at, now());
  end if;
  return new;
end;
$$;

drop trigger if exists workouts_touch_lock on public.workouts;
create trigger workouts_touch_lock
  before insert or update on public.workouts
  for each row execute function public.touch_workout_lock();

-- ---------------------------------------------------------------------------
-- K-2 event types on the append-only ledger
-- ---------------------------------------------------------------------------
alter table public.muscle_intelligence_events
  drop constraint if exists muscle_intelligence_events_event_type_check;

alter table public.muscle_intelligence_events
  add constraint muscle_intelligence_events_event_type_check
  check (
    event_type in (
      'set_logged',
      'set_voided',
      'workout_completed',
      'workout_voided',
      'identity_override',
      'pending_resolution',
      'resolution_applied',
      'resolution_not_applied',
      'pending_cleared_by_override'
    )
  );

-- ---------------------------------------------------------------------------
-- Client RLS: confirmed inserts must use the write RPC
-- ---------------------------------------------------------------------------
drop policy if exists "users insert own workout sets" on public.workout_sets;
drop policy if exists "users insert own unconfirmed workout sets" on public.workout_sets;

create policy "users insert own unconfirmed workout sets"
  on public.workout_sets for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.workouts w
      where w.id = workout_sets.workout_id
        and w.user_id = (select auth.uid())
    )
    and exists (
      select 1 from public.workout_exercises e
      where e.id = workout_sets.workout_exercise_id
        and e.workout_id = workout_sets.workout_id
    )
    and (
      confirmation_state is null
      or confirmation_state = 'unconfirmed'
    )
  );

comment on table public.workout_sets is
  'One working set. Clients may SELECT and INSERT unconfirmed/legacy rows. Confirmed inserts go through confirm_workout_sets(). UPDATE/DELETE of confirmed rows is refused (soft voids).';

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.next_muscle_intelligence_seq(p_user_id uuid)
returns bigint
language sql
stable
set search_path = public
as $$
  select coalesce(max(seq), 0) + 1
  from public.muscle_intelligence_events
  where user_id = p_user_id;
$$;

revoke all on function public.next_muscle_intelligence_seq(uuid) from public, anon, authenticated;
grant execute on function public.next_muscle_intelligence_seq(uuid) to postgres, service_role;

-- ---------------------------------------------------------------------------
-- confirm_workout_sets(jsonb)
-- Validates confirmation_state / confirmed_by / value_origin / set_type,
-- stamps server now() as recorded_at, upserts workout_sets, appends
-- set_logged with (recorded_at, seq) order and idempotency dedupe.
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
    on conflict (workout_exercise_id, set_index) do nothing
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
-- void_workout_set — append set_voided, never mutate/delete confirmed rows
-- ---------------------------------------------------------------------------
create or replace function public.void_workout_set(
  p_voided_event_id uuid,
  p_reason text,
  p_idempotency_key text,
  p_workout_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_now timestamptz := timezone('utc', now());
  v_workout public.workouts%rowtype;
  v_target public.muscle_intelligence_events%rowtype;
  v_existing public.muscle_intelligence_events%rowtype;
  v_event_id uuid := gen_random_uuid();
  v_seq bigint;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED: sign in required'
      using errcode = '28000';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_uid::text, 0));

  select * into v_workout
  from public.workouts w
  where w.id = p_workout_id;

  if not found or v_workout.user_id is distinct from v_uid then
    raise exception 'NOT_OWNER: workout does not belong to the signed-in user'
      using errcode = '42501';
  end if;

  if v_workout.locked_at is not null or v_workout.status = 'Completed' then
    raise exception 'AS-64: completed workouts cannot be edited'
      using errcode = 'P0001';
  end if;

  select * into v_existing
  from public.muscle_intelligence_events
  where user_id = v_uid and idempotency_key = p_idempotency_key;

  if found then
    return jsonb_build_object('kind', 'duplicate', 'event', to_jsonb(v_existing));
  end if;

  select * into v_target
  from public.muscle_intelligence_events
  where event_id = p_voided_event_id and user_id = v_uid;

  if not found then
    raise exception 'INVALID_CONFIRMATION: voided event not found'
      using errcode = '22023';
  end if;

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
    'set_voided',
    v_now,
    v_seq,
    p_idempotency_key,
    coalesce(v_target.local_date, v_workout.date),
    coalesce(v_target.timezone, 'America/Bogota'),
    'player_confirmed',
    v_target.rule_set_version,
    v_target.classification_version,
    jsonb_build_object(
      'workout_id', p_workout_id,
      'workout_exercise_id', coalesce(v_target.payload ->> 'workout_exercise_id', ''),
      'voided_event_id', p_voided_event_id,
      'reason', coalesce(p_reason, 'player_void')
    )
  )
  on conflict (user_id, idempotency_key) do nothing;

  select * into v_existing
  from public.muscle_intelligence_events
  where user_id = v_uid and idempotency_key = p_idempotency_key;

  return jsonb_build_object('kind', 'appended', 'event', to_jsonb(v_existing));
end;
$$;

revoke all on function public.void_workout_set(uuid, text, text, uuid) from public, anon;
grant execute on function public.void_workout_set(uuid, text, text, uuid) to authenticated, postgres, service_role;

-- ---------------------------------------------------------------------------
-- append_muscle_intelligence_event — K-2 resolution flow + identity pins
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
  v_workout_id uuid;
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
  if v_workout_id is not null then
    if not exists (
      select 1 from public.workouts w
      where w.id = v_workout_id and w.user_id = v_uid
    ) then
      raise exception 'NOT_OWNER: workout does not belong to the signed-in user'
        using errcode = '42501';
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
