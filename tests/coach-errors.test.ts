import assert from "node:assert/strict";
import { test } from "node:test";

import { coachFailureKind, httpStatusOf } from "../src/lib/coachErrors.ts";

test("402 from trainer/zync-ai means Premium required (opens coach-limit paywall)", () => {
  // supabase-js FunctionsHttpError keeps the Response on .context
  const err = Object.assign(new Error("Edge Function returned a non-2xx status code"), {
    context: { status: 402 },
  });
  assert.equal(httpStatusOf(err), 402);
  assert.equal(coachFailureKind(httpStatusOf(err)), "premium-required");
  assert.equal(coachFailureKind(null, "premium-required"), "premium-required");
});

test("other statuses are not treated as a paywall", () => {
  assert.equal(coachFailureKind(429), "rate-limited");
  assert.equal(coachFailureKind(401), "signed-out");
  assert.equal(coachFailureKind(500), "other");
  assert.equal(coachFailureKind(503), "other");
  assert.equal(coachFailureKind(null), "other");
  assert.equal(httpStatusOf(new Error("offline")), null);
  assert.equal(httpStatusOf(null), null);
  assert.equal(httpStatusOf({ status: 402 }), 402);
});
