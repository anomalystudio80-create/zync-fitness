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
