-- Muscle Intelligence snapshot ledger (v1.0-rc5). M2.
--
-- NOT APPLIED LIVE. Local file only until someone pushes this migration.
-- Depends on M3 rule-set registry (20261220000500_rule_set_registry.sql).
-- Server-only writes: authenticated clients may SELECT their own rows.
-- Inserts go through a security-definer function (not granted here as a
-- live deploy). No UPDATE or DELETE — corrections are `set_voided` /
-- `workout_voided` events. Replay order is (recorded_at, seq).
--
-- PR #9 delivers the deterministic pure-TS read projection + local schema.
-- The server write RPC, workout lock, and K-2 resolution flow are scoped
-- as the next server phase and are NOT granted here.
--
-- Does not rewrite public.workout_sets. Phase 3 capture fields (set_type,
-- completion evidence) live on this ledger, not as inferred columns.

-- NOT APPLIED LIVE

create table if not exists public.muscle_intelligence_events (
  event_id uuid primary key,
  user_id uuid not null references public.users (id) on delete cascade,
  event_type text not null check (
    event_type in (
      'set_logged',
      'set_voided',
      'workout_completed',
      'workout_voided',
      'identity_override'
    )
  ),
  recorded_at timestamptz not null,
  seq bigint not null check (seq > 0),
  idempotency_key text not null,
  local_date date not null,
  timezone text not null default 'America/Bogota',
  source text not null check (
    source in (
      'player_confirmed',
      'coach',
      'import',
      'legacy',
      'ai',
      'system'
    )
  ),
  rule_set_version text,
  classification_version text,
  payload jsonb not null default '{}'::jsonb,
  constraint muscle_intelligence_events_idempotency_key unique (user_id, idempotency_key),
  constraint muscle_intelligence_events_order_key unique (user_id, recorded_at, seq)
);

create index if not exists muscle_intelligence_events_user_recorded_idx
  on public.muscle_intelligence_events (user_id, recorded_at, seq);

comment on table public.muscle_intelligence_events is
  'Append-only Muscle Intelligence ledger. Soft voids only. Week buckets are never stored.';

comment on column public.muscle_intelligence_events.rule_set_version is
  'Pinned per workout (PD-3). Historical as-of queries must use this, not the latest code.';

comment on column public.muscle_intelligence_events.classification_version is
  'Pinned per exercise instance (PD-3).';

alter table public.muscle_intelligence_events enable row level security;

revoke all on table public.muscle_intelligence_events from public, anon, authenticated;
grant select on table public.muscle_intelligence_events to authenticated;

drop policy if exists "users read own muscle intelligence events" on public.muscle_intelligence_events;
create policy "users read own muscle intelligence events"
  on public.muscle_intelligence_events for select
  to authenticated
  using ((select auth.uid()) = user_id);

-- No insert/update/delete policies for authenticated. Service role (server)
-- writes only. Corrections are new void events, never hard deletes.
