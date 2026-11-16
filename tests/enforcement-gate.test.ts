import assert from "node:assert/strict";
import { test } from "node:test";

import {
  SETUP_UNAVAILABLE_MESSAGE,
  SETUP_UNAVAILABLE_STATUS,
  classifyBackendError,
  parseAiStateRow,
  parseEntitlementRow,
  planEnforcedWrite,
  planPremiumGate,
  premiumEnforcementFlagEnabled,
  type EntitlementSnapshot,
} from "../src/lib/subscription/access.ts";

const missingTable = {
  status: "missing-table" as const,
};
const missingRpc = {
  status: "missing-rpc" as const,
};

test("PREMIUM_ENFORCEMENT is on only when the value trims to 1", () => {
  assert.equal(premiumEnforcementFlagEnabled("1"), true);
  assert.equal(premiumEnforcementFlagEnabled(" 1 "), true);
  assert.equal(premiumEnforcementFlagEnabled(undefined), false);
  assert.equal(premiumEnforcementFlagEnabled(null), false);
  assert.equal(premiumEnforcementFlagEnabled(""), false);
  assert.equal(premiumEnforcementFlagEnabled("0"), false);
  assert.equal(premiumEnforcementFlagEnabled("true"), false);
  assert.equal(premiumEnforcementFlagEnabled("yes"), false);
  assert.equal(premiumEnforcementFlagEnabled("ON"), false);
});

test("enforcement off skips premium setup even when tables or RPCs are missing", () => {
  for (const flag of [undefined, null, "", "0", "true"]) {
    const table = planPremiumGate({
      enforcementFlag: flag,
      lookup: missingTable,
      emptyValue: null,
    });
    assert.equal(table.outcome, "unenforced");

    const rpc = planPremiumGate({
      enforcementFlag: flag,
      lookup: missingRpc,
      emptyValue: null,
    });
    assert.equal(rpc.outcome, "unenforced");
  }
});

test("enforcement on + missing table is 503 and does not fall through to free AI", () => {
  const gate = planPremiumGate({
    enforcementFlag: "1",
    lookup: missingTable,
    emptyValue: null,
  });
  assert.equal(gate.outcome, "unavailable");
  if (gate.outcome !== "unavailable") return;
  assert.equal(gate.status, SETUP_UNAVAILABLE_STATUS);
  assert.equal(gate.error, SETUP_UNAVAILABLE_MESSAGE);
  assert.equal(gate.cause, "missing-table");
});

test("enforcement on + missing RPC is 503, not a free-coach grant", () => {
  const lookup = planPremiumGate({
    enforcementFlag: "1",
    lookup: missingRpc,
    emptyValue: { firstProtocolAtMs: null, lifetimeCoachCalls: 0 },
  });
  assert.equal(lookup.outcome, "unavailable");
  if (lookup.outcome !== "unavailable") return;
  assert.equal(lookup.cause, "missing-rpc");

  const write = planEnforcedWrite({
    errorMessage: "function public.consume_free_coach_call(uuid) does not exist",
    data: null,
  });
  assert.equal(write.outcome, "unavailable");
  if (write.outcome !== "unavailable") return;
  assert.equal(write.status, 503);
  assert.equal(write.cause, "missing-rpc");
});

test("enforcement on fails closed on permission, read errors, and undecidable rows", () => {
  for (const status of ["permission", "read-error", "undecidable"] as const) {
    const gate = planPremiumGate({
      enforcementFlag: "1",
      lookup: { status },
      emptyValue: null,
    });
    assert.equal(gate.outcome, "unavailable");
    if (gate.outcome === "unavailable") assert.equal(gate.cause, status);
  }
});

test("enforcement on + empty entitlement row is not premium, not a setup failure", () => {
  const gate = planPremiumGate<EntitlementSnapshot | null>({
    enforcementFlag: "1",
    lookup: { status: "empty" },
    emptyValue: null,
  });
  assert.equal(gate.outcome, "ready");
  if (gate.outcome === "ready") assert.equal(gate.value, null);
});

test("classifyBackendError maps missing schema, RPC, and permission distinctly", () => {
  assert.equal(
    classifyBackendError('relation "premium_entitlements" does not exist'),
    "missing-table",
  );
  assert.equal(
    classifyBackendError("Could not find the table 'public.user_ai_state' in the schema cache"),
    "missing-table",
  );
  assert.equal(
    classifyBackendError("function public.consume_free_coach_call(uuid) does not exist"),
    "missing-rpc",
  );
  assert.equal(classifyBackendError("42883 undefined function"), "missing-rpc");
  assert.equal(classifyBackendError("42501 permission denied for table premium_entitlements"), "permission");
  assert.equal(classifyBackendError("connection reset"), "read-error");
});

test("undecidable entitlement or AI-state rows do not coerce into a grant", () => {
  assert.equal(parseEntitlementRow({ is_premium: "true" }).status, "undecidable");
  assert.equal(
    parseEntitlementRow({ is_premium: true, expires_at: "not-a-date" }).status,
    "undecidable",
  );
  assert.equal(
    parseAiStateRow({ lifetime_coach_calls: "3", first_protocol_at: null }).status,
    "undecidable",
  );
  const parsed = parseEntitlementRow({
    is_premium: true,
    expires_at: "2026-12-01T00:00:00.000Z",
    last_event_id: "evt",
    last_event_at: "2026-11-09T00:00:00.000Z",
  });
  assert.equal(parsed.status, "ok");
  if (parsed.status === "ok") assert.equal(parsed.value.isPremium, true);
});

test("enforced RPC with no error and null data is exhausted, not unavailable", () => {
  const write = planEnforcedWrite({ errorMessage: null, data: null });
  assert.equal(write.outcome, "exhausted");
});
