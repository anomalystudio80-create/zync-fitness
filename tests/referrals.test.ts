import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

import en from "../src/i18n/en.ts";
import es from "../src/i18n/es.ts";
import {
  canRedeemOfferCodes,
  offerCodeRedemptionUrl,
  REDEMPTION_REFRESH_DELAYS_MS,
  redemptionPending,
} from "../src/lib/subscription/redemption.ts";
import {
  needsInheritedOfferCode,
  normalizeOfferCode,
  parseRevenueCatEvent,
  planReferralAttribution,
} from "../src/lib/subscription/revenuecatWebhook.ts";

const root = path.resolve(import.meta.dirname, "..");
const read = (file: string) => readFileSync(path.join(root, file), "utf8");
const USER = "11111111-1111-4111-8111-111111111111";
const now = 1_700_000_000_000;

const purchase = (over: Record<string, unknown> = {}) =>
  parseRevenueCatEvent({
    api_version: "1.0",
    event: {
      id: "evt_ref_1",
      type: "INITIAL_PURCHASE",
      app_user_id: USER,
      event_timestamp_ms: now,
      expiration_at_ms: now + 30 * 86_400_000,
      product_id: "zync_premium_monthly",
      store: "APP_STORE",
      environment: "PRODUCTION",
      period_type: "PROMOTIONAL",
      offer_code: "julian",
      price: 6.49,
      price_in_purchased_currency: 26900,
      currency: "cop",
      country_code: "co",
      transaction_id: "2000000123456789",
      original_transaction_id: "2000000123456789",
      ...over,
    },
  });

test("webhook parses offer_code, amounts and transaction ids", () => {
  const event = purchase();
  assert.ok(event);
  assert.equal(event.offerCode, "JULIAN");
  assert.equal(event.priceUsd, 6.49);
  assert.equal(event.priceInPurchasedCurrency, 26900);
  assert.equal(event.currency, "COP");
  assert.equal(event.countryCode, "CO");
  assert.equal(event.environment, "PRODUCTION");
  assert.equal(event.periodType, "PROMOTIONAL");
  assert.equal(event.originalTransactionId, "2000000123456789");
});

test("missing or unsafe offer codes and ids are dropped, not stored", () => {
  for (const bad of [null, undefined, "", "   ", 42, "a".repeat(65), "JULIAN);drop table x;--", "x,user_id.eq.y"]) {
    assert.equal(normalizeOfferCode(bad), null, String(bad));
  }
  assert.equal(normalizeOfferCode("  Julian   50% "), "JULIAN 50%");
  const event = purchase({ original_transaction_id: "1,user_id.neq.0", currency: "dollars", price: "n/a", country_code: "COL" });
  assert.ok(event);
  assert.equal(event.originalTransactionId, null);
  assert.equal(event.currency, null);
  assert.equal(event.priceUsd, null);
  assert.equal(event.countryCode, null);
  assert.equal(purchase({ offer_code: null })?.offerCode, null);
});

test("an offer-code purchase becomes a referral attribution row", () => {
  const row = planReferralAttribution(purchase()!);
  assert.ok(row);
  assert.equal(row.offer_code, "JULIAN");
  assert.equal(row.code_source, "event");
  assert.equal(row.user_id, USER);
  assert.equal(row.event_type, "INITIAL_PURCHASE");
  assert.equal(row.product_id, "zync_premium_monthly");
  assert.equal(row.price_usd, 6.49);
  assert.equal(row.event_at, new Date(now).toISOString());
});

test("renewals without offer_code inherit the code from the same subscription", () => {
  const renewal = purchase({ id: "evt_ref_2", type: "RENEWAL", offer_code: null, price: 12.99, period_type: "NORMAL", transaction_id: "2000000999" })!;
  assert.equal(needsInheritedOfferCode(renewal), true);
  assert.equal(planReferralAttribution(renewal), null);
  const row = planReferralAttribution(renewal, "JULIAN");
  assert.equal(row?.offer_code, "JULIAN");
  assert.equal(row?.code_source, "subscription");
  assert.equal(row?.price_usd, 12.99);
  assert.equal(needsInheritedOfferCode(purchase()!), false);
});

test("subscriber_attributes.creator_code attributes when Apple offer_code is missing", () => {
  const event = purchase({
    offer_code: null,
    subscriber_attributes: { creator_code: { value: "fit-crew", updated_at_ms: now } },
  })!;
  assert.equal(event.offerCode, null);
  assert.equal(event.creatorCode, "FIT-CREW");
  const row = planReferralAttribution(event);
  assert.ok(row);
  assert.equal(row.offer_code, "FIT-CREW");
  assert.equal(row.code_source, "attribute");
  assert.equal(needsInheritedOfferCode(event), false);
});

test("Apple offer_code wins over an in-app creator_code attribute", () => {
  const event = purchase({
    offer_code: "store-offer",
    subscriber_attributes: { creator_code: { value: "in-app" } },
  })!;
  assert.equal(event.offerCode, "STORE-OFFER");
  assert.equal(event.creatorCode, "IN-APP");
  const row = planReferralAttribution(event)!;
  assert.equal(row.offer_code, "STORE-OFFER");
  assert.equal(row.code_source, "event");
});

test("no attribution for plain purchases, TEST events, or unbound users", () => {
  assert.equal(planReferralAttribution(purchase({ offer_code: null })!), null);
  assert.equal(planReferralAttribution(purchase({ type: "TEST" })!), null);
  assert.equal(planReferralAttribution(purchase({ app_user_id: "$RCAnonymousID:abc" })!), null);
  assert.equal(needsInheritedOfferCode(purchase({ offer_code: null, app_user_id: "$RCAnonymousID:abc" })!), false);
});

test("server and app copies of the RevenueCat parser stay in lockstep", () => {
  const body = (file: string, skip: number) => read(file).split("\n").slice(skip).join("\n");
  assert.equal(
    body("src/lib/subscription/revenuecatWebhook.ts", 1),
    body("supabase/functions/_shared/revenuecat.ts", 2),
  );
});

test("webhook keeps auth first and attribution best-effort", () => {
  const src = read("supabase/functions/revenuecat-webhook/index.ts");
  const auth = src.indexOf("verifyWebhookAuth(");
  assert.ok(auth > 0 && auth < src.indexOf("readJsonBody(req"), "auth runs before the body is read");
  assert.match(src, /REVENUECAT_WEBHOOK_SECRET/);
  assert.match(src, /MAX_BODY_BYTES/);
  assert.match(src, /isBoundUserId\(event\.appUserId\)/);
  assert.match(src, /async function recordReferralAttribution[\s\S]*?try \{[\s\S]*?\} catch/);
  assert.match(src, /onConflict: "event_id", ignoreDuplicates: true/);
});

test("referral migration is prepared, service-role only, with a stats view", () => {
  const sql = read("supabase/migrations/20261124065000_referral_attributions.sql");
  assert.match(sql, /NOT APPLIED LIVE/);
  assert.match(sql, /create table if not exists public\.referral_attributions/);
  assert.match(sql, /alter table public\.referral_attributions enable row level security/);
  assert.match(sql, /revoke all on table public\.referral_attributions from public, anon, authenticated/);
  assert.match(sql, /revoke all on table public\.referral_code_stats from public, anon, authenticated/);
  assert.match(sql, /security_invoker = true/);
  assert.doesNotMatch(sql, /create policy/i);
  assert.doesNotMatch(sql, /to (anon|authenticated)\b/i);
  for (const col of ["signups", "payers", "renewals"]) assert.match(sql, new RegExp(`as ${col}\\b`));
});

test("app code never writes referral attributions", () => {
  for (const file of ["src/services/supabaseBackend.ts", "src/services/mockBackend.ts", "src/lib/subscription/index.tsx"]) {
    assert.doesNotMatch(read(file), /referral_attributions/, file);
  }
});

test("offer-code redemption is iOS-only, configured, and not for Premium", () => {
  assert.equal(canRedeemOfferCodes({ platform: "ios", isEnabled: true, isPremium: false }), true);
  assert.equal(canRedeemOfferCodes({ platform: "android", isEnabled: true, isPremium: false }), false);
  assert.equal(canRedeemOfferCodes({ platform: "ios", isEnabled: false, isPremium: false }), false);
  assert.equal(canRedeemOfferCodes({ platform: "ios", isEnabled: true, isPremium: true }), false);
  assert.equal(redemptionPending(null, now), false);
  assert.equal(redemptionPending(now + 1, now), true);
  assert.equal(redemptionPending(now - 1, now), false);
  assert.ok(REDEMPTION_REFRESH_DELAYS_MS.length >= 3);
  assert.equal(
    offerCodeRedemptionUrl("6822527767", " julian "),
    "https://apps.apple.com/redeem?ctx=offercodes&id=6822527767&code=JULIAN",
  );
});

test("redeem-code copy exists in English and Spanish", () => {
  const p = (lang: typeof en) => (lang as unknown as { paywall: Record<string, string> }).paywall;
  assert.equal(p(en).redeemCode, "Have a code?");
  assert.equal(p(es).redeemCode, "¿Tienes un código?");
  for (const key of ["redeemHint", "redeemedTitle", "redeemedBody", "redeemedOk", "redeemErrorTitle", "redeemErrorBody"]) {
    assert.ok(p(en)[key]?.length, `en paywall.${key}`);
    assert.ok(p(es)[key]?.length, `es paywall.${key}`);
    assert.notEqual(p(es)[key], p(en)[key], `es paywall.${key} is translated`);
  }
});

test("paywall keeps Apple's required pieces next to the creator-code entry", () => {
  const src = read("src/screens/PaywallScreen.tsx");
  for (const key of ["CreatorCodeLink", "paywall.restore", "paywall.autoRenew", "legal.terms", "legal.privacy", "renewLine("]) {
    assert.ok(src.includes(key), key);
  }
  assert.match(src, /CreatorCodeSheet/);
});

test("creator registry migration is local-only, service-role, and empty of seed codes", () => {
  const sql = read("supabase/migrations/20261222001000_creator_referral_registry.sql");
  assert.match(sql, /NOT APPLIED LIVE/);
  assert.match(sql, /create table if not exists public\.creators/);
  assert.match(sql, /create or replace view public\.creator_payout_summary/);
  assert.match(sql, /left join public\.referral_code_stats/);
  assert.match(sql, /alter table public\.creators enable row level security/);
  assert.match(sql, /revoke all on table public\.creators from public, anon, authenticated/);
  assert.doesNotMatch(sql, /create policy/i);
  assert.doesNotMatch(sql, /insert into public\.creators/i);
});
