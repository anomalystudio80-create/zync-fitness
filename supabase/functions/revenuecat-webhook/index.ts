/**
 * RevenueCat webhook (live).
 *
 * Auth: Authorization header must match REVENUECAT_WEBHOOK_SECRET.
 * JWT verification must stay off (config.toml verify_jwt = false) because
 * RevenueCat does not send a Supabase user JWT.
 *
 * Does not trust subscriber attributes or client is_premium flags.
 * Duplicate event ids are no-ops. Older timestamps are recorded as skipped.
 * Entitlement writes are compare-and-swap on last_event_id, so concurrent
 * deliveries re-plan instead of overwriting each other. PRODUCT_CHANGE is
 * logged but never changes access.
 *
 * Referral attribution: events that used an App Store offer code (RevenueCat
 * `offer_code`) are copied to public.referral_attributions. When the event has
 * no offer_code, `subscriber_attributes.creator_code.value` is the fallback so
 * an in-app creator code still attributes. Later renewals of the same
 * subscription inherit the code via original_transaction_id. Attribution never
 * changes entitlements, and a failed attribution write doesn't fail the webhook.
 */

import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { json, readJsonBody, serveWithCors } from "../_shared/cors.ts";
import {
  needsInheritedOfferCode,
  planEntitlementWrite,
  planReferralAttribution,
  parseRevenueCatEvent,
  verifyWebhookAuth,
  type ApplyResult,
  type ParsedRcEvent,
} from "../_shared/revenuecat.ts";
import { isBoundUserId, type EntitlementSnapshot } from "../_shared/entitlement.ts";

/** RevenueCat events are a few KB; anything bigger is not from RevenueCat. */
const MAX_BODY_BYTES = 64 * 1024;

Deno.serve(serveWithCors("revenuecat-webhook", async (req) => {
  const auth = verifyWebhookAuth(
    req.headers.get("Authorization"),
    Deno.env.get("REVENUECAT_WEBHOOK_SECRET"),
  );
  if (!auth.ok) {
    console.error(`[revenuecat-webhook] auth rejected: ${auth.error}`);
    return json({ error: auth.status === 503 ? "Unavailable" : "Unauthorized" }, auth.status);
  }

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) {
    console.error("[revenuecat-webhook] SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY missing");
    return json({ error: "Unavailable" }, 503);
  }

  const parsed = await readJsonBody(req, MAX_BODY_BYTES);
  if (!parsed.ok) return parsed.response;

  const event = parseRevenueCatEvent(parsed.value);
  if (!event) return json({ error: "Unrecognized event" }, 400);
  if (event.eventId.length > 200 || event.type.length > 64) {
    return json({ error: "Unrecognized event" }, 400);
  }

  // Zync binds RevenueCat to the Supabase user id (a UUID). Anything else
  // (anonymous $RCAnonymousID, typos, injection attempts) is acknowledged
  // with 200 so RevenueCat stops retrying, and NOTHING is read or written.
  // TRANSFER events carry their user ids in transferred_from/transferred_to,
  // which planEntitlementWrite validates as UUIDs separately.
  if (event.type !== "TRANSFER" && !isBoundUserId(event.appUserId)) {
    console.log(`[revenuecat-webhook] ignored non-uuid app_user_id for ${event.type}`);
    return json({ ok: true, result: { action: "ignore", reason: "unbound-app-user" } }, 200);
  }

  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    const result = await applyEvent(admin, event);
    return json({ ok: true, result: { action: result.action } }, 200);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("[revenuecat-webhook] failed", message);
    return json({ error: "Webhook failed" }, 500);
  }
}));

type Admin = SupabaseClient;

/** Concurrent deliveries for one user are retried on a lost compare-and-swap. */
const MAX_WRITE_ATTEMPTS = 4;

async function applyEvent(admin: Admin, event: ParsedRcEvent) {
  const { data: seenRow } = await admin
    .from("revenuecat_events")
    .select("event_id")
    .eq("event_id", event.eventId)
    .maybeSingle();

  const seenEventIds = new Set<string>(seenRow?.event_id ? [seenRow.event_id] : []);

  // RevenueCat can deliver several events for one purchase at the same time
  // (2026-11-29: RENEWAL and PRODUCT_CHANGE 0.2 s apart). Each attempt reads
  // the row, plans, and writes only if the row is still what it read
  // (compare-and-swap on last_event_id). On a lost race it re-reads and
  // re-plans, so the out-of-order check sees the other event's write.
  let plan: ApplyResult | null = null;
  for (let attempt = 1; attempt <= MAX_WRITE_ATTEMPTS; attempt += 1) {
    // Only UUIDs ever reach the PostgREST filter below (no filter injection).
    const loaded = isBoundUserId(event.appUserId)
      ? await loadEntitlement(admin, event.appUserId)
      : null;
    plan = planEntitlementWrite({
      event,
      seenEventIds,
      current: loaded?.snapshot ?? null,
      nowMs: Date.now(),
    });
    if (plan.action !== "upsert") break;
    const expected = loaded && loaded.userId === plan.userId ? { lastEventId: loaded.snapshot.lastEventId } : null;
    const written = await writeEntitlementGuarded(admin, {
      userId: plan.userId,
      isPremium: plan.isPremium,
      expiresAtMs: plan.expiresAtMs,
      productId: plan.productId,
      store: plan.store,
      appUserId: plan.appUserId,
      originalAppUserId: plan.originalAppUserId,
      eventId: plan.eventId,
      eventTimestampMs: plan.eventTimestampMs,
    }, expected);
    if (written) break;
    if (attempt === MAX_WRITE_ATTEMPTS) {
      throw new Error("entitlement row kept changing; RevenueCat will retry");
    }
  }
  if (!plan) throw new Error("no plan");

  if (plan.action === "duplicate") {
    return plan;
  }

  const skipped = plan.action === "ignore" || plan.action === "stale" || plan.action === "informational";
  const { error: logError } = await admin.from("revenuecat_events").insert({
    event_id: event.eventId,
    app_user_id: isBoundUserId(event.appUserId) ? event.appUserId : null,
    event_type: event.type,
    event_timestamp_ms: event.eventTimestampMs,
    skipped,
    skip_reason:
      plan.action === "ignore" || plan.action === "informational"
        ? plan.reason
        : plan.action === "stale"
          ? "out-of-order"
          : null,
  });
  // A concurrent delivery of the same event id already logged it.
  if (logError && (logError as { code?: string }).code !== "23505") throw logError;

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

  if (plan.action !== "ignore") {
    await recordReferralAttribution(admin, event);
  }

  return plan;
}

/** Best effort: attribution data must never block an entitlement update. */
async function recordReferralAttribution(admin: Admin, event: ParsedRcEvent) {
  try {
    let inherited: string | null = null;
    if (needsInheritedOfferCode(event) && event.originalTransactionId) {
      // originalTransactionId is validated to [A-Za-z0-9_.:-]{1,128} by the parser.
      const { data, error } = await admin
        .from("referral_attributions")
        .select("offer_code")
        .eq("original_transaction_id", event.originalTransactionId)
        .in("code_source", ["event", "attribute"])
        .order("event_at", { ascending: true })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      inherited = data?.offer_code ?? null;
    }
    const row = planReferralAttribution(event, inherited);
    if (!row) return;
    const { error } = await admin
      .from("referral_attributions")
      .upsert(row, { onConflict: "event_id", ignoreDuplicates: true });
    if (error) throw error;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error(`[revenuecat-webhook] referral attribution skipped for ${event.type}: ${message}`);
  }
}

async function loadEntitlement(
  admin: Admin,
  appUserId: string,
): Promise<{ userId: string; snapshot: EntitlementSnapshot } | null> {
  if (!isBoundUserId(appUserId)) return null;
  const { data, error } = await admin
    .from("premium_entitlements")
    .select("user_id, is_premium, expires_at, product_id, last_event_id, last_event_at")
    .or(`user_id.eq.${appUserId},app_user_id.eq.${appUserId}`)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return {
    userId: data.user_id,
    snapshot: {
      isPremium: Boolean(data.is_premium),
      expiresAtMs: data.expires_at ? Date.parse(data.expires_at) : null,
      lastEventId: data.last_event_id ?? null,
      lastEventAtMs: data.last_event_at ? Date.parse(data.last_event_at) : null,
      productId: data.product_id ?? null,
    },
  };
}

type EntitlementRow = {
  userId: string;
  isPremium: boolean;
  expiresAtMs: number | null;
  productId: string | null;
  store: string | null;
  appUserId: string;
  originalAppUserId: string | null;
  eventId: string;
  eventTimestampMs: number;
};

function toDbRow(row: EntitlementRow) {
  return {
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
  };
}

/**
 * Writes only if the row still holds what we planned against. `expected`
 * null = no row existed (insert; a concurrent insert loses with 23505).
 * Returns false on a lost race so the caller re-reads and re-plans.
 */
async function writeEntitlementGuarded(
  admin: Admin,
  row: EntitlementRow,
  expected: { lastEventId: string | null } | null,
): Promise<boolean> {
  if (!expected) {
    const { error } = await admin.from("premium_entitlements").insert(toDbRow(row));
    if (!error) return true;
    if ((error as { code?: string }).code === "23505") return false;
    throw error;
  }
  let query = admin.from("premium_entitlements").update(toDbRow(row)).eq("user_id", row.userId);
  query = expected.lastEventId == null
    ? query.is("last_event_id", null)
    : query.eq("last_event_id", expected.lastEventId);
  const { data, error } = await query.select("user_id");
  if (error) throw error;
  return Array.isArray(data) && data.length === 1;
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
