-- Macro & Calorie Intelligence snapshot ledger.
--
-- NOT APPLIED LIVE. Local file only until someone pushes this migration.
-- Server-only writes: authenticated clients may SELECT their own rows.
-- Inserts go through a security-definer function (not granted here as a
-- live deploy). No UPDATE or DELETE — corrections are `meal_corrected`
-- (full items[] snapshot, RF-1) / `meal_voided` events. Replay order is
-- (recorded_at, seq). Muscle and Macro ledgers are independent tables
-- with independent pinned rule-set versions.
--
-- Week buckets are never stored. Daily totals, 7-day rolling averages,
-- and Sunday–Saturday weekly averages are computed on read.

-- NOT APPLIED LIVE

create table if not exists public.nutrition_ledger_events (
  event_id uuid primary key,
  user_id uuid not null references public.users (id) on delete cascade,
  event_type text not null check (
    event_type in (
      'meal_logged',
      'meal_corrected',
      'meal_voided',
      'macro_target_set',
      'weigh_in_logged'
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
  nutrition_rule_set_version text,
  payload jsonb not null default '{}'::jsonb,
  constraint nutrition_ledger_events_idempotency_key unique (user_id, idempotency_key),
  constraint nutrition_ledger_events_order_key unique (user_id, recorded_at, seq)
);

create index if not exists nutrition_ledger_events_user_recorded_idx
  on public.nutrition_ledger_events (user_id, recorded_at, seq);

comment on table public.nutrition_ledger_events is
  'Append-only Macro Intelligence ledger. Soft voids only. Week buckets are never stored.';

comment on column public.nutrition_ledger_events.nutrition_rule_set_version is
  'Pinned per event (nutrition-rules-1.0.0). Historical as-of queries must use this, not the latest code.';

alter table public.nutrition_ledger_events enable row level security;

revoke all on table public.nutrition_ledger_events from public, anon, authenticated;
grant select on table public.nutrition_ledger_events to authenticated;

drop policy if exists "users read own nutrition ledger events" on public.nutrition_ledger_events;
create policy "users read own nutrition ledger events"
  on public.nutrition_ledger_events for select
  to authenticated
  using ((select auth.uid()) = user_id);

-- No insert/update/delete policies for authenticated. Service role (server)
-- writes only. Corrections are new events, never hard deletes.

-- Weigh-in projection: latest logged weight per local_date. Server-write.
create table if not exists public.bodyweight_logs (
  id uuid primary key,
  user_id uuid not null references public.users (id) on delete cascade,
  local_date date not null,
  timezone text not null default 'America/Bogota',
  weight_kg numeric(5, 2) not null check (weight_kg > 0),
  recorded_at timestamptz not null,
  ledger_event_id uuid references public.nutrition_ledger_events (event_id) on delete set null,
  constraint bodyweight_logs_user_date_key unique (user_id, local_date)
);

create index if not exists bodyweight_logs_user_date_idx
  on public.bodyweight_logs (user_id, local_date);

comment on table public.bodyweight_logs is
  'Weigh-in projection of nutrition_ledger_events. One row per user local_date. Server-write.';

alter table public.bodyweight_logs enable row level security;

revoke all on table public.bodyweight_logs from public, anon, authenticated;
grant select on table public.bodyweight_logs to authenticated;

drop policy if exists "users read own bodyweight logs" on public.bodyweight_logs;
create policy "users read own bodyweight logs"
  on public.bodyweight_logs for select
  to authenticated
  using ((select auth.uid()) = user_id);

-- Allow photo meal scans on the existing fuel_entries source check.
-- NOT APPLIED LIVE. Existing values (text, template, manual) stay valid.
alter table public.fuel_entries drop constraint if exists fuel_entries_source_check;
alter table public.fuel_entries
  add constraint fuel_entries_source_check
  check (source in ('text', 'template', 'manual', 'photo'));
