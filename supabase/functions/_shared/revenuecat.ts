/** Keep in lockstep with src/lib/subscription/revenuecatWebhook.ts. */
import { isBoundUserId, type EntitlementSnapshot } from "./entitlement.ts";

/** RevenueCat event types that grant or keep an unexpired entitlement. */
export const GRANT_TYPES = new Set([
  "INITIAL_PURCHASE",
  "RENEWAL",
  "UNCANCELLATION",
  "NON_RENEWING_PURCHASE",
  "SUBSCRIPTION_EXTENDED",
  "TEMPORARY_ENTITLEMENT_GRANT",
]);

/**
 * Informational only. RevenueCat's PRODUCT_CHANGE carries the OLD product_id
 * and the OLD period's expiration_at_ms (new_product_id is the target). The
 * new product's access arrives as its own RENEWAL / INITIAL_PURCHASE, so this
 * event must never touch the entitlement (it regressed a fresh yearly grant
 * to an expired monthly on 2026-11-29).
 */
export const INFORMATIONAL_TYPES = new Set(["PRODUCT_CHANGE"]);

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
  /**
   * Offer the transaction used. For App Store offer codes this is the offer's
   * reference name in App Store Connect (Apple doesn't expose the typed code),
   * so each creator gets their own offer. Normalized to upper case.
   */
  offerCode: string | null;
  /**
   * In-app creator code from RevenueCat subscriber attributes
   * (`subscriber_attributes.creator_code.value`). Used as attribution fallback
   * when the event has no App Store `offer_code`.
   */
  creatorCode: string | null;
  periodType: string | null;
  environment: string | null;
  /** USD; 0 for free trials, negative for refunds, null when unknown. */
  priceUsd: number | null;
  priceInPurchasedCurrency: number | null;
  currency: string | null;
  countryCode: string | null;
  transactionId: string | null;
  originalTransactionId: string | null;
  renewalNumber: number | null;
  isTrialConversion: boolean | null;
};

export type ApplyResult =
  | { action: "ignore"; reason: string }
  | { action: "duplicate"; eventId: string }
  | { action: "informational"; reason: string }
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
    offerCode: normalizeOfferCode(event.offer_code),
    creatorCode: creatorCodeFromAttributes(event),
    periodType: asToken(event.period_type, 32),
    environment: asToken(event.environment, 32),
    priceUsd: asAmount(event.price),
    priceInPurchasedCurrency: asAmount(event.price_in_purchased_currency),
    currency: asCurrency(event.currency),
    countryCode: asCountry(event.country_code),
    transactionId: asTransactionId(event.transaction_id),
    originalTransactionId: asTransactionId(event.original_transaction_id),
    renewalNumber: asCount(event.renewal_number),
    isTrialConversion: typeof event.is_trial_conversion === "boolean" ? event.is_trial_conversion : null,
  };
}

/** Events worth attributing to a creator code (purchases, renewals, churn). */
export const REFERRAL_EVENT_TYPES = new Set([
  "INITIAL_PURCHASE",
  "RENEWAL",
  "PRODUCT_CHANGE",
  "UNCANCELLATION",
  "CANCELLATION",
  "EXPIRATION",
  "BILLING_ISSUE",
]);

export type ReferralAttributionRow = {
  event_id: string;
  user_id: string;
  offer_code: string;
  /** "event": RevenueCat sent offer_code; "attribute": subscriber_attributes.creator_code; "subscription": inherited. */
  code_source: "event" | "subscription" | "attribute";
  event_type: string;
  product_id: string | null;
  store: string | null;
  environment: string | null;
  period_type: string | null;
  price_usd: number | null;
  price_local: number | null;
  currency: string | null;
  country_code: string | null;
  transaction_id: string | null;
  original_transaction_id: string | null;
  renewal_number: number | null;
  is_trial_conversion: boolean | null;
  event_at: string;
};

/**
 * Should this event need an inherited code? Apple only tags the transaction
 * that used the offer; renewals after the discounted month carry no
 * offer_code, so they're linked through original_transaction_id.
 */
export function needsInheritedOfferCode(event: ParsedRcEvent): boolean {
  return (
    !event.offerCode &&
    !event.creatorCode &&
    event.originalTransactionId != null &&
    isBoundUserId(event.appUserId) &&
    REFERRAL_EVENT_TYPES.has(event.type)
  );
}

/** Row for public.referral_attributions, or null when the event has no code. */
export function planReferralAttribution(
  event: ParsedRcEvent,
  inheritedCode: string | null = null,
): ReferralAttributionRow | null {
  if (!isBoundUserId(event.appUserId) || !REFERRAL_EVENT_TYPES.has(event.type)) return null;
  const inherited = normalizeOfferCode(inheritedCode);
  const code = event.offerCode ?? event.creatorCode ?? inherited;
  if (!code) return null;
  return {
    event_id: event.eventId,
    user_id: event.appUserId,
    offer_code: code,
    code_source: event.offerCode ? "event" : event.creatorCode ? "attribute" : "subscription",
    event_type: event.type,
    product_id: event.productId,
    store: event.store,
    environment: event.environment,
    period_type: event.periodType,
    price_usd: event.priceUsd,
    price_local: event.priceInPurchasedCurrency,
    currency: event.currency,
    country_code: event.countryCode,
    transaction_id: event.transactionId,
    original_transaction_id: event.originalTransactionId,
    renewal_number: event.renewalNumber,
    is_trial_conversion: event.isTrialConversion,
    event_at: new Date(event.eventTimestampMs).toISOString(),
  };
}

/** Upper-case, single-spaced; letters, digits, space and _ - . % only; max 64. */
export function normalizeOfferCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const code = value.trim().replace(/\s+/g, " ").toUpperCase();
  if (code.length === 0 || code.length > 64) return null;
  return /^[A-Z0-9 _.%-]+$/.test(code) ? code : null;
}

/** `subscriber_attributes.creator_code` as RevenueCat sends it: `{ value, updated_at_ms }` or a raw string. */
function creatorCodeFromAttributes(event: Record<string, unknown>): string | null {
  const attrs = event.subscriber_attributes;
  if (!attrs || typeof attrs !== "object" || Array.isArray(attrs)) return null;
  const entry = (attrs as Record<string, unknown>).creator_code;
  if (typeof entry === "string") return normalizeOfferCode(entry);
  if (entry && typeof entry === "object" && !Array.isArray(entry)) {
    return normalizeOfferCode((entry as Record<string, unknown>).value);
  }
  return null;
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
  if (seenEventIds.has(event.eventId) || (current?.lastEventId != null && current.lastEventId === event.eventId)) {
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

  if (INFORMATIONAL_TYPES.has(event.type)) {
    return { action: "informational", reason: "product-change-informational" };
  }

  if (GRANT_TYPES.has(event.type)) {
    // Never shorten a live grant: a grant carrying an older expiry than the
    // current unexpired row (late or reordered delivery) keeps the later
    // expiry and its product.
    const currentLive =
      current?.isPremium === true && current.expiresAtMs != null && current.expiresAtMs > nowMs;
    const keepCurrent =
      currentLive &&
      event.expirationAtMs != null &&
      current!.expiresAtMs! > event.expirationAtMs;
    const expiresAtMs = keepCurrent ? current!.expiresAtMs : event.expirationAtMs;
    return {
      action: "upsert",
      userId: event.appUserId,
      isPremium: expiresAtMs == null || expiresAtMs > nowMs,
      expiresAtMs,
      productId: keepCurrent ? (current!.productId ?? event.productId) : event.productId,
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

function asToken(value: unknown, max: number): string | null {
  const text = asNonEmpty(value);
  return text && text.length <= max && /^[A-Za-z0-9_]+$/.test(text) ? text.toUpperCase() : null;
}

function asAmount(value: unknown): number | null {
  const n = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : Number.NaN;
  return Number.isFinite(n) && Math.abs(n) < 1_000_000 ? Math.round(n * 10_000) / 10_000 : null;
}

function asCount(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value < 100_000 ? value : null;
}

function asCurrency(value: unknown): string | null {
  const text = asNonEmpty(value)?.toUpperCase() ?? null;
  return text && /^[A-Z]{3}$/.test(text) ? text : null;
}

function asCountry(value: unknown): string | null {
  const text = asNonEmpty(value)?.toUpperCase() ?? null;
  return text && /^[A-Z]{2}$/.test(text) ? text : null;
}

/** Store transaction ids are digits (Apple) or GPA.… (Google); keep them filter-safe. */
function asTransactionId(value: unknown): string | null {
  const text = asNonEmpty(typeof value === "number" ? String(value) : value);
  return text && text.length <= 128 && /^[A-Za-z0-9_.:-]+$/.test(text) ? text : null;
}

function asIdList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
}

function trimId(value: string): string {
  return value.trim();
}
