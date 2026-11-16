/**
 * RevenueCat webhook. PREPARED — not deployed.
 *
 * Auth: Authorization header must match REVENUECAT_WEBHOOK_SECRET.
 * JWT verification must stay off (config.toml verify_jwt = false) because
 * RevenueCat does not send a Supabase user JWT.
 *
 * Does not trust subscriber attributes or client is_premium flags.
 * Duplicate event ids are no-ops. Older timestamps are recorded as skipped.
 */

import { createClient } from "jsr:@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import {
  planEntitlementWrite,
  parseRevenueCatEvent,
  verifyWebhookAuth,
  type ParsedRcEvent,
} from "../_shared/revenuecat.ts";
import type { EntitlementSnapshot } from "../_shared/entitlement.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  const auth = verifyWebhookAuth(
    req.headers.get("Authorization"),
    Deno.env.get("REVENUECAT_WEBHOOK_SECRET"),
  );
  if (!auth.ok) return json({ error: auth.error }, auth.status);

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) return json({ error: "Server misconfigured" }, 500);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }

  const event = parseRevenueCatEvent(body);
  if (!event) return json({ error: "Unrecognized event" }, 400);

  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    const result = await applyEvent(admin, event);
    return json({ ok: true, result }, 200);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("revenuecat webhook failed", message);
    return json({ error: "Webhook failed" }, 500);
  }
});

type Admin = ReturnType<typeof createClient>;

async function applyEvent(admin: Admin, event: ParsedRcEvent) {
  const { data: seenRow } = await admin
    .from("revenuecat_events")
    .select("event_id")
    .eq("event_id", event.eventId)
    .maybeSingle();

  const seenEventIds = new Set<string>(seenRow?.event_id ? [seenRow.event_id] : []);
  const current = await loadEntitlement(admin, event.appUserId);
  const plan = planEntitlementWrite({
    event,
    seenEventIds,
    current,
    nowMs: Date.now(),
  });

  if (plan.action === "duplicate") {
    return plan;
  }

  const skipped = plan.action === "ignore" || plan.action === "stale";
  await admin.from("revenuecat_events").insert({
    event_id: event.eventId,
    app_user_id: event.appUserId,
    event_type: event.type,
    event_timestamp_ms: event.eventTimestampMs,
    skipped,
    skip_reason:
      plan.action === "ignore"
        ? plan.reason
        : plan.action === "stale"
          ? "out-of-order"
          : null,
  });

  if (plan.action === "upsert") {
    await upsertEntitlement(admin, {
      userId: plan.userId,
      isPremium: plan.isPremium,
      expiresAtMs: plan.expiresAtMs,
      productId: plan.productId,
      store: plan.store,
      appUserId: plan.appUserId,
      originalAppUserId: plan.originalAppUserId,
      eventId: plan.eventId,
      eventTimestampMs: plan.eventTimestampMs,
    });
  }

  if (plan.action === "transfer") {
    if (plan.fromUserId) {
      await upsertEntitlement(admin, {
        userId: plan.fromUserId,
        isPremium: false,
        expiresAtMs: Date.now(),
        productId: plan.productId,
        store: plan.store,
        appUserId: plan.fromUserId,
        originalAppUserId: null,
        eventId: plan.eventId,
        eventTimestampMs: plan.eventTimestampMs,
      });
    }
    if (plan.toUserId) {
      await upsertEntitlement(admin, {
        userId: plan.toUserId,
        isPremium: plan.isPremium,
        expiresAtMs: plan.expiresAtMs,
        productId: plan.productId,
        store: plan.store,
        appUserId: plan.toUserId,
        originalAppUserId: plan.fromUserId,
        eventId: plan.eventId,
        eventTimestampMs: plan.eventTimestampMs,
      });
    }
  }

  return plan;
}

async function loadEntitlement(
  admin: Admin,
  appUserId: string,
): Promise<EntitlementSnapshot | null> {
  const { data } = await admin
    .from("premium_entitlements")
    .select("is_premium, expires_at, last_event_id, last_event_at")
    .or(`user_id.eq.${appUserId},app_user_id.eq.${appUserId}`)
    .maybeSingle();
  if (!data) return null;
  return {
    isPremium: Boolean(data.is_premium),
    expiresAtMs: data.expires_at ? Date.parse(data.expires_at) : null,
    lastEventId: data.last_event_id ?? null,
    lastEventAtMs: data.last_event_at ? Date.parse(data.last_event_at) : null,
  };
}

async function upsertEntitlement(
  admin: Admin,
  row: {
    userId: string;
    isPremium: boolean;
    expiresAtMs: number | null;
    productId: string | null;
    store: string | null;
    appUserId: string;
    originalAppUserId: string | null;
    eventId: string;
    eventTimestampMs: number;
  },
) {
  const { error } = await admin.from("premium_entitlements").upsert({
    user_id: row.userId,
    is_premium: row.isPremium,
    expires_at: row.expiresAtMs ? new Date(row.expiresAtMs).toISOString() : null,
    product_id: row.productId,
    store: row.store,
    app_user_id: row.appUserId,
    original_app_user_id: row.originalAppUserId,
    last_event_id: row.eventId,
    last_event_at: new Date(row.eventTimestampMs).toISOString(),
    updated_at: new Date().toISOString(),
  });
  if (error) throw error;
}

function json(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
