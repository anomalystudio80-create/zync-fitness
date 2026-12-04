/**
 * Zync delete-account Edge Function.
 *
 * Permanently deletes the signed-in user. Every app table references
 * auth.users / public.users with `on delete cascade`, so removing the auth
 * user removes their profile, workouts, messages, fuel, sleep, and AI usage.
 *
 * Optional body: { apple_authorization_code?: string }
 * When the Apple revocation secrets are configured (see _shared/appleRevoke.ts)
 * and the user signed in with Apple, the code is used to revoke their Sign in
 * with Apple token first. Revocation is best effort and never blocks deletion.
 */

import { json, readJsonBody, serveWithCors } from "../_shared/cors.ts";
import { requireUser } from "../_shared/auth.ts";
import { revokeAppleWithCode, isAppleRevokeEnabled } from "../_shared/appleRevoke.ts";

const MAX_BODY_BYTES = 8 * 1024;

Deno.serve(serveWithCors("delete-account", async (req) => {
  const auth = await requireUser(req);
  if (auth instanceof Response) return auth;

  const parsed = await readJsonBody(req, MAX_BODY_BYTES);
  if (!parsed.ok) return parsed.response;
  const body =
    parsed.value && typeof parsed.value === "object" && !Array.isArray(parsed.value)
      ? (parsed.value as Record<string, unknown>)
      : {};

  const appleIdentity = auth.user.identities?.find((identity) => identity.provider === "apple");
  if (appleIdentity && isAppleRevokeEnabled()) {
    const rawCode = body.apple_authorization_code;
    const code =
      typeof rawCode === "string" && /^[A-Za-z0-9._-]{10,1024}$/.test(rawCode) ? rawCode : null;
    const expectedSub =
      (typeof appleIdentity.identity_data?.sub === "string" && appleIdentity.identity_data.sub) ||
      appleIdentity.id ||
      null;
    const outcome = await revokeAppleWithCode(code, expectedSub);
    console.log(`[delete-account] apple revoke: ${outcome}`);
  }

  const { error } = await auth.admin.auth.admin.deleteUser(auth.user.id);
  if (error) {
    console.error("[delete-account] deleteUser failed", error.message);
    return json({ error: "Could not delete the account. Try again." }, 500);
  }
  return json({ ok: true }, 200);
}));
