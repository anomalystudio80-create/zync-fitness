import assert from "node:assert/strict";
import { test } from "node:test";

import {
  consumeFreeCoachCall,
  decideAiAccess,
  isBoundUserId,
  isPremiumNow,
  markFirstProtocol,
  type EntitlementSnapshot,
} from "../src/lib/subscription/access.ts";

const USER = "11111111-1111-4111-8111-111111111111";
const now = Date.parse("2026-11-09T12:00:00.000Z");
const emptyState = { firstProtocolAtMs: null, lifetimeCoachCalls: 0 };
const premium: EntitlementSnapshot = {
  isPremium: true,
  expiresAtMs: now + 86_400_000,
  lastEventAtMs: now,
  lastEventId: "evt_1",
};

test("unenforced access stays open for every action", () => {
  for (const action of ["trainer", "generateProtocol", "generateInsight"] as const) {
    const decision = decideAiAccess({
      action,
      entitlement: null,
      aiState: { firstProtocolAtMs: now, lifetimeCoachCalls: 99 },
      nowMs: now,
      enforced: false,
    });
    assert.equal(decision.allowed, true);
    assert.equal(decision.reason, "unenforced");
  }
});

test("free users keep the first protocol and later regen is locked", () => {
  const first = decideAiAccess({
    action: "generateProtocol",
    entitlement: null,
    aiState: emptyState,
    nowMs: now,
    enforced: true,
  });
  assert.deepEqual(first, { allowed: true, reason: "first-protocol" });

  const regen = decideAiAccess({
    action: "generateProtocol",
    entitlement: null,
    aiState: { firstProtocolAtMs: now, lifetimeCoachCalls: 0 },
    nowMs: now,
    enforced: true,
  });
  assert.deepEqual(regen, { allowed: false, reason: "regen-locked" });
});

test("free coach allowance is lifetime 3, insights stay locked", () => {
  const third = decideAiAccess({
    action: "trainer",
    entitlement: null,
    aiState: { firstProtocolAtMs: now, lifetimeCoachCalls: 2 },
    nowMs: now,
    enforced: true,
  });
  assert.deepEqual(third, { allowed: true, reason: "free-coach" });

  const fourth = decideAiAccess({
    action: "trainer",
    entitlement: null,
    aiState: { firstProtocolAtMs: now, lifetimeCoachCalls: 3 },
    nowMs: now,
    enforced: true,
  });
  assert.deepEqual(fourth, { allowed: false, reason: "coach-exhausted" });

  const insight = decideAiAccess({
    action: "generateInsight",
    entitlement: null,
    aiState: emptyState,
    nowMs: now,
    enforced: true,
  });
  assert.deepEqual(insight, { allowed: false, reason: "insight-locked" });
});

test("expired entitlement is treated as free, active expiry is premium", () => {
  assert.equal(isPremiumNow({ ...premium, expiresAtMs: now - 1 }, now), false);
  assert.equal(isPremiumNow(premium, now), true);

  const expired = decideAiAccess({
    action: "trainer",
    entitlement: { ...premium, isPremium: true, expiresAtMs: now - 1 },
    aiState: { firstProtocolAtMs: now, lifetimeCoachCalls: 3 },
    nowMs: now,
    enforced: true,
  });
  assert.equal(expired.allowed, false);

  const active = decideAiAccess({
    action: "generateInsight",
    entitlement: premium,
    aiState: emptyState,
    nowMs: now,
    enforced: true,
  });
  assert.deepEqual(active, { allowed: true, reason: "premium" });
});

test("client-looking metadata is not a user id and anonymous RC ids stay unbound", () => {
  assert.equal(isBoundUserId("premium"), false);
  assert.equal(isBoundUserId("$RCAnonymousID:abc"), false);
  assert.equal(isBoundUserId("11111111-1111-4111-8111-111111111111"), true);
});

test("free coach consume is race-safe at the cap: only one increment from 2 wins", () => {
  const store: Record<string, number> = { [USER]: 2 };
  const first = consumeFreeCoachCall(store, USER);
  const second = consumeFreeCoachCall(store, USER);
  assert.deepEqual(first, { ok: true, lifetimeCoachCalls: 3 });
  assert.deepEqual(second, { ok: false, lifetimeCoachCalls: 3 });
  assert.equal(store[USER], 3);
});

test("first protocol mark is first-writer-wins", () => {
  const store: Record<string, number | null> = {};
  const first = markFirstProtocol(store, USER, now);
  const second = markFirstProtocol(store, USER, now + 10);
  assert.equal(first.ok, true);
  assert.equal(second.ok, false);
  if (!second.ok) assert.equal(second.firstProtocolAtMs, now);
});
