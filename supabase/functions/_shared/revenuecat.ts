/** Keep in lockstep with src/lib/subscription/revenuecatWebhook.ts. */
import { isBoundUserId, type EntitlementSnapshot } from "./entitlement.ts";

/** RevenueCat event types that grant or keep an unexpired entitlement. */
export const GRANT_TYPES = new Set([
  "INITIAL_PURCHASE",
  "RENEWAL",
  "UNCANCELLATION",
  "PRODUCT_CHANGE",
  "NON_RENEWING_PURCHASE",
  "SUBSCRIPTION_EXTENDED",
  "TEMPORARY_ENTITLEMENT_GRANT",
]);

/** Event types that end paid access immediately (after applying expiry). */
export const REVOKE_TYPES = new Set(["EXPIRATION", "BILLING_ISSUE"]);

export type WebhookAuthResult =
  | { ok: true }
  | { ok: false; status: number; error: string };

export type ParsedRcEvent = {
  eventId: string;
  type: string;
  eventTimestampMs: number;
  appUserId: string;
  originalAppUserId: string | null;
  expirationAtMs: number | null;
  productId: string | null;
  store: string | null;
  transferredFrom: string[];
  transferredTo: string[];
};

export type ApplyResult =
  | { action: "ignore"; reason: string }
  | { action: "duplicate"; eventId: string }
  | { action: "stale"; eventId: string; lastEventAtMs: number }
  | {
      action: "upsert";
      userId: string;
      isPremium: boolean;
      expiresAtMs: number | null;
      productId: string | null;
      store: string | null;
      appUserId: string;
      originalAppUserId: string | null;
      eventId: string;
      eventTimestampMs: number;
    }
  | {
      action: "transfer";
      fromUserId: string | null;
      toUserId: string | null;
      isPremium: boolean;
      expiresAtMs: number | null;
      productId: string | null;
      store: string | null;
      eventId: string;
      eventTimestampMs: number;
    };

/**
 * Compare the configured webhook secret with the Authorization header.
 * Empty secret rejects every request — never skip auth because env is missing.
 */
export function verifyWebhookAuth(
  authorization: string | null,
  secret: string | null | undefined,
): WebhookAuthResult {
  if (!secret || secret.trim().length === 0) {
    return { ok: false, status: 503, error: "Webhook secret is not configured" };
  }
  if (!authorization) {
    return { ok: false, status: 401, error: "Missing Authorization" };
  }
  const provided = authorization.replace(/^Bearer\s+/i, "").trim();
  if (!timingSafeEqual(provided, secret.trim())) {
    return { ok: false, status: 401, error: "Invalid Authorization" };
  }
  return { ok: true };
}

export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i += 1) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return mismatch === 0;
}

export function parseRevenueCatEvent(body: unknown): ParsedRcEvent | null {
  if (!body || typeof body !== "object") return null;
  const root = body as Record<string, unknown>;
  const event =
    root.event && typeof root.event === "object"
      ? (root.event as Record<string, unknown>)
      : root;

  const eventId = asNonEmpty(event.id) ?? asNonEmpty(event.event_id);
  const type = asNonEmpty(event.type);
  const appUserId =
    asNonEmpty(event.app_user_id) ?? asNonEmpty(event.appUserId);
  if (!eventId || !type || !appUserId) return null;

  const eventTimestampMs =
    asMillis(event.event_timestamp_ms) ??
    asMillis(event.event_timestamp) ??
    Date.now();

  return {
    eventId,
    type,
    eventTimestampMs,
    appUserId,
    originalAppUserId: asNonEmpty(event.original_app_user_id),
    expirationAtMs: asMillis(event.expiration_at_ms),
    productId:
      asNonEmpty(event.product_id) ??
      asNonEmpty(event.new_product_id) ??
      null,
    store: asNonEmpty(event.store),
    transferredFrom: asIdList(event.transferred_from),
    transferredTo: asIdList(event.transferred_to),
  };
}

/**
 * Decide the DB write for one verified event. Does not trust subscriber
 * attributes or any client-supplied is_premium flag.
 */
export function planEntitlementWrite(input: {
  event: ParsedRcEvent;
  seenEventIds: Set<string>;
  current: EntitlementSnapshot | null;
  nowMs: number;
}): ApplyResult {
  const { event, seenEventIds, current, nowMs } = input;
  if (seenEventIds.has(event.eventId)) {
    return { action: "duplicate", eventId: event.eventId };
  }

  if (
    current?.lastEventAtMs != null &&
    event.eventTimestampMs < current.lastEventAtMs &&
    event.type !== "TRANSFER"
  ) {
    return {
      action: "stale",
      eventId: event.eventId,
      lastEventAtMs: current.lastEventAtMs,
    };
  }

  if (event.type === "TRANSFER") {
    const fromId = event.transferredFrom.map(trimId).find(isBoundUserId) ?? null;
    const toId = event.transferredTo.map(trimId).find(isBoundUserId) ?? null;
    if (!fromId && !toId) {
      return { action: "ignore", reason: "transfer-unbound" };
    }
    const expiresAtMs = event.expirationAtMs;
    const stillPaid = expiresAtMs == null || expiresAtMs > nowMs;
    return {
      action: "transfer",
      fromUserId: fromId,
      toUserId: toId,
      isPremium: stillPaid,
      expiresAtMs,
      productId: event.productId,
      store: event.store,
      eventId: event.eventId,
      eventTimestampMs: event.eventTimestampMs,
    };
  }

  if (!isBoundUserId(event.appUserId)) {
    return { action: "ignore", reason: "unbound-app-user" };
  }

  if (event.type === "TEST") {
    return { action: "ignore", reason: "test-event" };
  }

  if (event.type === "CANCELLATION") {
    // Still premium until expiration. Keep existing grant; record the event.
    const expiresAtMs = event.expirationAtMs ?? current?.expiresAtMs ?? null;
    return {
      action: "upsert",
      userId: event.appUserId,
      isPremium: expiresAtMs == null || expiresAtMs > nowMs,
      expiresAtMs,
      productId: event.productId,
      store: event.store,
      appUserId: event.appUserId,
      originalAppUserId: event.originalAppUserId,
      eventId: event.eventId,
      eventTimestampMs: event.eventTimestampMs,
    };
  }

  if (GRANT_TYPES.has(event.type)) {
    const expiresAtMs = event.expirationAtMs;
    return {
      action: "upsert",
      userId: event.appUserId,
      isPremium: expiresAtMs == null || expiresAtMs > nowMs,
      expiresAtMs,
      productId: event.productId,
      store: event.store,
      appUserId: event.appUserId,
      originalAppUserId: event.originalAppUserId,
      eventId: event.eventId,
      eventTimestampMs: event.eventTimestampMs,
    };
  }

  if (REVOKE_TYPES.has(event.type)) {
    return {
      action: "upsert",
      userId: event.appUserId,
      isPremium: false,
      expiresAtMs: event.expirationAtMs ?? nowMs,
      productId: event.productId,
      store: event.store,
      appUserId: event.appUserId,
      originalAppUserId: event.originalAppUserId,
      eventId: event.eventId,
      eventTimestampMs: event.eventTimestampMs,
    };
  }

  return { action: "ignore", reason: `unhandled-type:${event.type}` };
}

function asNonEmpty(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function asMillis(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return Math.round(value);
  }
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed) && parsed > 0) return Math.round(parsed);
  }
  return null;
}

function asIdList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
}

function trimId(value: string): string {
  return value.trim();
}
