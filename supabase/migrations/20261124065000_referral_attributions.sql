-- Prepared: creator referral attribution from App Store offer codes.
--
-- NOT APPLIED LIVE. Apply together with (after) 20261110030503_premium_entitlements.sql
-- and the revenuecat-webhook deploy. Written only by the revenuecat-webhook
-- Edge Function (service_role). No client access: RLS on, no policies, and no
-- table/view privileges for anon or authenticated.
--
-- offer_code is RevenueCat's `offer_code`: for Apple offer codes that is the
-- offer's reference name in App Store Connect (e.g. JULIAN), upper-cased by
-- the webhook. One offer per creator keeps codes distinguishable.

create table if not exists public.referral_attributions (
  event_id text primary key,
  -- Kept for stats when an account is deleted; the person link is dropped.
  user_id uuid references auth.users (id) on delete set null,
  offer_code text not null check (char_length(offer_code) between 1 and 64),
  code_source text not null check (code_source in ('event', 'subscription')),
  event_type text not null check (char_length(event_type) <= 64),
  product_id text,
  store text,
  environment text,
  period_type text,
  price_usd numeric(12, 4),
  price_local numeric(14, 4),
  currency text check (currency is null or currency ~ '^[A-Z]{3}$'),
  country_code text check (country_code is null or country_code ~ '^[A-Z]{2}$'),
  transaction_id text,
  original_transaction_id text,
  renewal_number integer check (renewal_number is null or renewal_number >= 0),
  is_trial_conversion boolean,
  event_at timestamptz not null,
  recorded_at timestamptz not null default now()
);

create index if not exists referral_attributions_code_idx
  on public.referral_attributions (offer_code, event_at);
create index if not exists referral_attributions_original_tx_idx
  on public.referral_attributions (original_transaction_id)
  where original_transaction_id is not null;
create index if not exists referral_attributions_user_idx
  on public.referral_attributions (user_id);

alter table public.referral_attributions enable row level security;
-- No policies: anon/authenticated get nothing. service_role bypasses RLS.
revoke all on table public.referral_attributions from public, anon, authenticated;
grant all on table public.referral_attributions to postgres, service_role;

-- Per-code funnel. One "subscription" = original_transaction_id (falls back to user).
--   signups   subscriptions that started with the code (code on the event itself)
--   payers    subscriptions with at least one paid charge (price_usd > 0)
--   renewals  RENEWAL events (paid_renewals: those with price_usd > 0)
-- security_invoker so it enforces the caller's rights (service_role / postgres only).
create or replace view public.referral_code_stats
with (security_invoker = true) as
select
  a.offer_code,
  coalesce(a.environment, 'UNKNOWN') as environment,
  count(distinct coalesce(a.original_transaction_id, a.user_id::text))
    filter (where a.code_source = 'event') as signups,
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

-- Example (SQL editor, production only):
--   select * from public.referral_code_stats
--   where environment = 'PRODUCTION'
--   order by payers desc, signups desc;
