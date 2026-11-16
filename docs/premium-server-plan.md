# Premium server enforcement (PREPARED, not active)

Client paywall still uses RevenueCat entitlement `premium` plus a 3-message
free Coach counter in AsyncStorage. That is **not** authorization. The live
Edge Functions still allow every signed-in user 60 AI calls/day until the
steps below are done.

Do not claim paid access is enforced until this is configured, deployed, and
verified against a real App Store / RevenueCat purchase.

## What is prepared in source

- Migration `supabase/migrations/20261110030503_premium_entitlements.sql`
  (service-role-only tables: `premium_entitlements`, `revenuecat_events`,
  `user_ai_state`). **Not applied live.**
- Edge Function `revenuecat-webhook` (JWT verification off in `config.toml`).
  Verifies `Authorization` against `REVENUECAT_WEBHOOK_SECRET`. Ignores
  subscriber attributes and anonymous RC ids. Dedupes event ids, skips older
  timestamps, keeps access after `CANCELLATION` until expiry, revokes on
  `EXPIRATION` / `BILLING_ISSUE`, moves access on `TRANSFER`.
- `enforceAiQuota(..., action)` in `supabase/functions/_shared/auth.ts`.
  Inactive unless `PREMIUM_ENFORCEMENT` trims to `1`. Unset / `0` / any other
  value keeps the live 60/day cap and does not read premium tables.
  When the flag is on, missing tables, missing RPCs, permission errors, read
  failures, and undecidable rows are 503. They must not fall through to free AI.
- Free Coach increment uses `consume_free_coach_call` (`UPDATE … WHERE calls < 3`).
  First protocol uses `mark_first_protocol`. Both are service_role only.
  Client counts / `user_metadata` are not consulted.
- First `generateProtocol` stays allowed for free users (onboarding). Regen,
  insights, and Coach after 3 lifetime trainer calls are locked once
  enforcement is on. Premium (unexpired) keeps the 60/day cap.
- Client: no purchase CTA when no offering is loaded; mock demo stays
  unlocked; a live build without a RevenueCat key is free.

## Activate later (Pedro)

1. Apply `20261110030503_premium_entitlements.sql` to the live project.
2. Set function secrets: `REVENUECAT_WEBHOOK_SECRET`, `PREMIUM_ENFORCEMENT=1`.
   Do not put those in the app `.env`.
3. Deploy `revenuecat-webhook`, `trainer`, `zync-ai`.
4. RevenueCat dashboard: Products / entitlements (`premium`) / offering.
   Bind `app_user_id` to the Supabase user id (`Purchases.logIn(userId)`).
5. Webhook URL:
   `https://angzflgdzakdhjmvhqoo.supabase.co/functions/v1/revenuecat-webhook`
   Authorization header = the same secret. Send test event, then a sandbox
   purchase, restore, cancel, expire.
6. Confirm a free account can generate the first protocol, is blocked on
   regen, and hits 402 after 3 Coach calls.

## Security migration (separate)

`20261110030258_revoke_public_security_definer_execute.sql` preserves the
already-live EXECUTE revoke on `seed_muscle_states` / `handle_new_user`.
Do not run it on angzflgdzakdhjmvhqoo. Reconcile history with
`supabase migration repair --status applied 20261110030258` after confirming
CLI help.
