import assert from "node:assert/strict";
import { test } from "node:test";

import {
  parseRevenueCatEvent,
  planEntitlementWrite,
  verifyWebhookAuth,
} from "../src/lib/subscription/revenuecatWebhook.ts";

const USER = "11111111-1111-4111-8111-111111111111";
const now = 1_700_000_000_000;

test("missing or wrong webhook secret is rejected", () => {
  const missingSecret = verifyWebhookAuth("Bearer secret", "");
  assert.equal(missingSecret.ok, false);
  if (!missingSecret.ok) assert.equal(missingSecret.status, 503);
  assert.equal(verifyWebhookAuth("Bearer secret", "   ").ok, false);
  assert.equal(verifyWebhookAuth("Bearer secret", null).ok, false);
  assert.equal(verifyWebhookAuth("Bearer secret", undefined).ok, false);
  const missingHeader = verifyWebhookAuth(null, "secret");
  assert.equal(missingHeader.ok, false);
  if (!missingHeader.ok) assert.equal(missingHeader.status, 401);
  assert.equal(verifyWebhookAuth("Bearer nope", "secret").ok, false);
  assert.equal(verifyWebhookAuth("Bearer ", "secret").ok, false);
  assert.equal(verifyWebhookAuth("Bearer secret", "secret").ok, true);
  assert.equal(verifyWebhookAuth("secret", "secret").ok, true);
});

test("purchase grants premium; cancellation keeps access until expiry", () => {
  const purchase = parseRevenueCatEvent({
    event: {
      id: "evt_1",
      type: "INITIAL_PURCHASE",
      app_user_id: USER,
      event_timestamp_ms: now,
      expiration_at_ms: now + 1000,
      product_id: "zync_monthly",
      store: "APP_STORE",
    },
  });
  assert.ok(purchase);
  const granted = planEntitlementWrite({
    event: purchase,
    seenEventIds: new Set(),
    current: null,
    nowMs: now,
  });
  assert.equal(granted.action, "upsert");
  if (granted.action === "upsert") assert.equal(granted.isPremium, true);

  const cancel = parseRevenueCatEvent({
    event: {
      id: "evt_2",
      type: "CANCELLATION",
      app_user_id: USER,
      event_timestamp_ms: now + 10,
      expiration_at_ms: now + 1000,
    },
  });
  assert.ok(cancel);
  const kept = planEntitlementWrite({
    event: cancel,
    seenEventIds: new Set(),
    current: {
      isPremium: true,
      expiresAtMs: now + 1000,
      lastEventAtMs: now,
      lastEventId: "evt_1",
    },
    nowMs: now,
  });
  assert.equal(kept.action, "upsert");
  if (kept.action === "upsert") assert.equal(kept.isPremium, true);
});

test("expiration revokes; duplicates and out-of-order events are ignored writes", () => {
  const event = parseRevenueCatEvent({
    event: {
      id: "evt_exp",
      type: "EXPIRATION",
      app_user_id: USER,
      event_timestamp_ms: now + 50,
      expiration_at_ms: now,
    },
  });
  assert.ok(event);
  const revoked = planEntitlementWrite({
    event,
    seenEventIds: new Set(),
    current: {
      isPremium: true,
      expiresAtMs: now + 1000,
      lastEventAtMs: now,
      lastEventId: "evt_1",
    },
    nowMs: now + 50,
  });
  assert.equal(revoked.action, "upsert");
  if (revoked.action === "upsert") assert.equal(revoked.isPremium, false);

  const dup = planEntitlementWrite({
    event,
    seenEventIds: new Set(["evt_exp"]),
    current: null,
    nowMs: now,
  });
  assert.equal(dup.action, "duplicate");

  const stale = planEntitlementWrite({
    event: { ...event, eventId: "evt_old", eventTimestampMs: now - 100 },
    seenEventIds: new Set(),
    current: {
      isPremium: true,
      expiresAtMs: now + 1000,
      lastEventAtMs: now,
      lastEventId: "evt_1",
    },
    nowMs: now,
  });
  assert.equal(stale.action, "stale");
});

test("subscriber attributes and anonymous ids cannot grant premium", () => {
  const parsed = parseRevenueCatEvent({
    event: {
      id: "evt_anon",
      type: "INITIAL_PURCHASE",
      app_user_id: "$RCAnonymousID:abc",
      subscriber_attributes: { is_premium: { value: "true" } },
      event_timestamp_ms: now,
    },
  });
  assert.ok(parsed);
  const plan = planEntitlementWrite({
    event: parsed,
    seenEventIds: new Set(),
    current: null,
    nowMs: now,
  });
  assert.equal(plan.action, "ignore");
  if (plan.action === "ignore") assert.equal(plan.reason, "unbound-app-user");
});

test("TEST events are ignored after auth and never grant premium", () => {
  const parsed = parseRevenueCatEvent({
    event: {
      id: "evt_test",
      type: "TEST",
      app_user_id: USER,
      event_timestamp_ms: now,
      subscriber_attributes: { is_premium: { value: "true" } },
    },
  });
  assert.ok(parsed);
  const plan = planEntitlementWrite({
    event: parsed,
    seenEventIds: new Set(),
    current: null,
    nowMs: now,
  });
  assert.equal(plan.action, "ignore");
  if (plan.action === "ignore") assert.equal(plan.reason, "test-event");
});

test("transfer moves access from the old bound user to the new one", () => {
  const other = "22222222-2222-4222-8222-222222222222";
  const parsed = parseRevenueCatEvent({
    event: {
      id: "evt_tr",
      type: "TRANSFER",
      app_user_id: other,
      transferred_from: [USER],
      transferred_to: [other],
      event_timestamp_ms: now + 5,
      expiration_at_ms: now + 5000,
    },
  });
  assert.ok(parsed);
  const plan = planEntitlementWrite({
    event: parsed,
    seenEventIds: new Set(),
    current: null,
    nowMs: now,
  });
  assert.equal(plan.action, "transfer");
  if (plan.action === "transfer") {
    assert.equal(plan.fromUserId, USER);
    assert.equal(plan.toUserId, other);
    assert.equal(plan.isPremium, true);
  }
});

// 2026-11-29 sandbox incident: expired monthly → bought yearly. RevenueCat sent
// RENEWAL (yearly, new expiry) and PRODUCT_CHANGE (old monthly product + old
// expiry) 0.2 s apart; PRODUCT_CHANGE overwrote the fresh grant.
const OLD_MONTHLY_EXP = now - 16 * 86_400_000;
const YEARLY_EXP = now + 3_600_000;

function rcEvent(fields: Record<string, unknown>) {
  const parsed = parseRevenueCatEvent({ event: { app_user_id: USER, store: "APP_STORE", ...fields } });
  assert.ok(parsed);
  return parsed;
}

test("resubscribe to yearly: RENEWAL grants the new product and expiry", () => {
  const renewal = rcEvent({
    id: "evt_renew",
    type: "RENEWAL",
    event_timestamp_ms: now + 6,
    expiration_at_ms: YEARLY_EXP,
    product_id: "zync_premium_yearly",
  });
  const plan = planEntitlementWrite({
    event: renewal,
    seenEventIds: new Set(),
    current: { isPremium: false, expiresAtMs: OLD_MONTHLY_EXP, lastEventAtMs: now - 86_400_000, lastEventId: "evt_exp", productId: "zync_premium_monthly" },
    nowMs: now,
  });
  assert.equal(plan.action, "upsert");
  if (plan.action === "upsert") {
    assert.equal(plan.isPremium, true);
    assert.equal(plan.expiresAtMs, YEARLY_EXP);
    assert.equal(plan.productId, "zync_premium_yearly");
  }
});

test("PRODUCT_CHANGE never changes access, in either arrival order", () => {
  const afterRenewal = { isPremium: true, expiresAtMs: YEARLY_EXP, lastEventAtMs: now + 6, lastEventId: "evt_renew", productId: "zync_premium_yearly" };
  // Older timestamp than the RENEWAL (what actually happened): stale.
  const olderChange = rcEvent({
    id: "evt_change",
    type: "PRODUCT_CHANGE",
    event_timestamp_ms: now,
    expiration_at_ms: OLD_MONTHLY_EXP,
    product_id: "zync_premium_monthly",
    new_product_id: "zync_premium_yearly",
  });
  const stale = planEntitlementWrite({ event: olderChange, seenEventIds: new Set(), current: afterRenewal, nowMs: now + 10 });
  assert.notEqual(stale.action, "upsert");
  // Same event with a newer timestamp: logged as informational, no write.
  const newerChange = { ...olderChange, eventTimestampMs: now + 20 };
  const info = planEntitlementWrite({ event: newerChange, seenEventIds: new Set(), current: afterRenewal, nowMs: now + 30 });
  assert.equal(info.action, "informational");
  // Arriving first (no RENEWAL yet) still doesn't write the old monthly expiry.
  const first = planEntitlementWrite({
    event: olderChange,
    seenEventIds: new Set(),
    current: { isPremium: false, expiresAtMs: OLD_MONTHLY_EXP, lastEventAtMs: now - 86_400_000, lastEventId: "evt_exp", productId: "zync_premium_monthly" },
    nowMs: now,
  });
  assert.equal(first.action, "informational");
});

test("a grant with an older expiry never shortens a live grant", () => {
  const late = rcEvent({
    id: "evt_late_renew",
    type: "RENEWAL",
    event_timestamp_ms: now + 50,
    expiration_at_ms: now + 1_000,
    product_id: "zync_premium_monthly",
  });
  const plan = planEntitlementWrite({
    event: late,
    seenEventIds: new Set(),
    current: { isPremium: true, expiresAtMs: YEARLY_EXP, lastEventAtMs: now + 6, lastEventId: "evt_renew", productId: "zync_premium_yearly" },
    nowMs: now + 60,
  });
  assert.equal(plan.action, "upsert");
  if (plan.action === "upsert") {
    assert.equal(plan.expiresAtMs, YEARLY_EXP);
    assert.equal(plan.productId, "zync_premium_yearly");
    assert.equal(plan.isPremium, true);
  }
});

test("an expired row is replaced by a newer grant even with a shorter period", () => {
  const plan = planEntitlementWrite({
    event: rcEvent({ id: "evt_new", type: "INITIAL_PURCHASE", event_timestamp_ms: now, expiration_at_ms: now + 500, product_id: "zync_premium_monthly" }),
    seenEventIds: new Set(),
    current: { isPremium: false, expiresAtMs: now - 1, lastEventAtMs: now - 10, lastEventId: "evt_old", productId: "zync_premium_yearly" },
    nowMs: now,
  });
  assert.equal(plan.action, "upsert");
  if (plan.action === "upsert") {
    assert.equal(plan.expiresAtMs, now + 500);
    assert.equal(plan.productId, "zync_premium_monthly");
  }
});

test("an event already written to the row is a duplicate even if the log missed it", () => {
  const plan = planEntitlementWrite({
    event: rcEvent({ id: "evt_renew", type: "RENEWAL", event_timestamp_ms: now + 6, expiration_at_ms: YEARLY_EXP, product_id: "zync_premium_yearly" }),
    seenEventIds: new Set(),
    current: { isPremium: true, expiresAtMs: YEARLY_EXP, lastEventAtMs: now + 6, lastEventId: "evt_renew", productId: "zync_premium_yearly" },
    nowMs: now + 10,
  });
  assert.equal(plan.action, "duplicate");
});
