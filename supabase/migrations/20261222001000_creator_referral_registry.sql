-- Creator / influencer registry for referral payouts.
--
-- NOT APPLIED LIVE. Additive only: does not drop or rewrite
-- public.referral_attributions. public.referral_code_stats is replaced with
-- the same columns plus attribute-sourced signups. Onboard a new influencer
-- later by inserting one row into public.creators — no app code change.
--
-- Written only by operators (SQL editor / service_role). No client access:
-- RLS on, no policies, and no table/view privileges for anon or authenticated.

-- Allow in-app creator codes (subscriber_attributes.creator_code) as a
-- distinct attribution source without breaking existing event/subscription rows.
alter table public.referral_attributions
  drop constraint if exists referral_attributions_code_source_check;

alter table public.referral_attributions
  add constraint referral_attributions_code_source_check
  check (code_source in ('event', 'subscription', 'attribute'));

-- Plug-and-play registry. Empty by default — never seed a specific creator.
create table if not exists public.creators (
  id uuid primary key default gen_random_uuid(),
  code text not null unique
    check (
      code = upper(code)
      and char_length(code) between 3 and 24
      and code ~ '^[A-Z0-9_-]+$'
    ),
  name text not null,
  handle text,
  platform text,
  commission_pct numeric(5, 2) not null default 0
    check (commission_pct >= 0 and commission_pct <= 100),
  active boolean not null default true,
  notes text,
  created_at timestamptz not null default now()
);

create index if not exists creators_active_idx
  on public.creators (active, code);

alter table public.creators enable row level security;
-- No policies: anon/authenticated get nothing. service_role bypasses RLS.
revoke all on table public.creators from public, anon, authenticated;
grant all on table public.creators to postgres, service_role;

-- Same funnel as referral_code_stats, plus attribute-sourced first touches.
-- Column set is unchanged so existing queries keep working.
create or replace view public.referral_code_stats
with (security_invoker = true) as
select
  a.offer_code,
  coalesce(a.environment, 'UNKNOWN') as environment,
  count(distinct coalesce(a.original_transaction_id, a.user_id::text))
    filter (where a.code_source in ('event', 'attribute')) as signups,
  count(distinct coalesce(a.original_transaction_id, a.user_id::text))
    filter (where a.price_usd > 0
      and a.event_type in ('INITIAL_PURCHASE', 'RENEWAL', 'PRODUCT_CHANGE', 'UNCANCELLATION')) as payers,
  count(*) filter (where a.event_type = 'RENEWAL') as renewals,
  count(*) filter (where a.event_type = 'RENEWAL' and a.price_usd > 0) as paid_renewals,
  count(distinct coalesce(a.original_transaction_id, a.user_id::text))
    filter (where a.event_type = 'CANCELLATION') as cancellations,
  coalesce(sum(a.price_usd) filter (where a.price_usd > 0
      and a.event_type in ('INITIAL_PURCHASE', 'RENEWAL', 'PRODUCT_CHANGE', 'UNCANCELLATION')), 0) as gross_usd,
  coalesce(sum(a.price_usd) filter (where a.price_usd < 0), 0) as refunds_usd,
  min(a.event_at) as first_event_at,
  max(a.event_at) as last_event_at
from public.referral_attributions a
group by a.offer_code, coalesce(a.environment, 'UNKNOWN');

revoke all on table public.referral_code_stats from public, anon, authenticated;
grant select on table public.referral_code_stats to postgres, service_role;

-- One row per creator × environment. Join is on code = offer_code so adding
-- a creator is literally one insert; stats fill in as webhooks land.
create or replace view public.creator_payout_summary
with (security_invoker = true) as
select
  c.id as creator_id,
  c.code,
  c.name,
  c.handle,
  c.platform,
  c.commission_pct,
  c.active,
  coalesce(s.environment, 'UNKNOWN') as environment,
  coalesce(s.signups, 0) as signups,
  coalesce(s.payers, 0) as payers,
  coalesce(s.renewals, 0) as renewals,
  coalesce(s.paid_renewals, 0) as paid_renewals,
  coalesce(s.cancellations, 0) as cancellations,
  coalesce(s.gross_usd, 0) as gross_usd,
  coalesce(s.refunds_usd, 0) as refunds_usd,
  round(coalesce(s.gross_usd, 0) * c.commission_pct / 100.0, 4) as commission_usd,
  s.first_event_at,
  s.last_event_at
from public.creators c
left join public.referral_code_stats s on s.offer_code = c.code;

revoke all on table public.creator_payout_summary from public, anon, authenticated;
grant select on table public.creator_payout_summary to postgres, service_role;
