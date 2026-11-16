/**
 * Zync delete-account Edge Function.
 *
 * Permanently deletes the signed-in user. Every app table references
 * auth.users / public.users with `on delete cascade`, so removing the auth
 * user removes their profile, workouts, messages, fuel, sleep, and AI usage.
 */

import { corsHeaders } from "../_shared/cors.ts";
import { requireUser } from "../_shared/auth.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  const auth = await requireUser(req);
  if (auth instanceof Response) return auth;

  const { error } = await auth.admin.auth.admin.deleteUser(auth.user.id);
  if (error) {
    console.error("delete-account failed", error.message);
    return json({ error: "Could not delete the account. Try again." }, 500);
  }
  return json({ ok: true }, 200);
});

function json(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
