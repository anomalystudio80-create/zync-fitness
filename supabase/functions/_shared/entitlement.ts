/**
 * Keep in lockstep with src/lib/subscription/access.ts.
 * Deno cannot import from /src.
 */

export const FREE_COACH_LIFETIME = 3;
export const PREMIUM_DAILY_LIMIT = 60;

export type AiAction = "trainer" | "generateProtocol" | "generateInsight";

export type EntitlementSnapshot = {
  isPremium: boolean;
  expiresAtMs: number | null;
  lastEventAtMs: number | null;
  lastEventId: string | null;
  /** Product on the current row (webhook ordering only; optional elsewhere). */
  productId?: string | null;
};

export type AiStateSnapshot = {
  firstProtocolAtMs: number | null;
  lifetimeCoachCalls: number;
};

export type AccessDecision =
  | { allowed: true; reason: "premium" | "free-coach" | "first-protocol" | "unenforced" }
  | {
      allowed: false;
      reason: "expired" | "coach-exhausted" | "regen-locked" | "insight-locked";
    };

export function premiumEnforcementFlagEnabled(
  flag: string | null | undefined,
): boolean {
  return (flag ?? "").trim() === "1";
}

export function premiumEnforcementEnabled(): boolean {
  return premiumEnforcementFlagEnabled(Deno.env.get("PREMIUM_ENFORCEMENT"));
}

export const SETUP_UNAVAILABLE_STATUS = 503;
export const SETUP_UNAVAILABLE_MESSAGE =
  "Premium setup is unavailable. Coach cannot run until it is configured.";

export type PremiumLookupFailure =
  | "missing-table"
  | "missing-rpc"
  | "permission"
  | "read-error"
  | "undecidable";

export type PremiumLookup<T> =
  | { status: "ok"; value: T }
  | { status: "empty" }
  | { status: PremiumLookupFailure };

export type PremiumGate<T> =
  | { outcome: "unenforced" }
  | {
      outcome: "unavailable";
      status: typeof SETUP_UNAVAILABLE_STATUS;
      error: string;
      cause: PremiumLookupFailure;
    }
  | { outcome: "ready"; value: T };

export type EnforcedWrite =
  | { outcome: "consumed"; data: unknown }
  | { outcome: "exhausted" }
  | {
      outcome: "unavailable";
      status: typeof SETUP_UNAVAILABLE_STATUS;
      error: string;
      cause: PremiumLookupFailure;
    };

export function planPremiumGate<T>(input: {
  enforcementFlag: string | null | undefined;
  lookup: PremiumLookup<T>;
  emptyValue: T;
}): PremiumGate<T> {
  if (!premiumEnforcementFlagEnabled(input.enforcementFlag)) {
    return { outcome: "unenforced" };
  }
  if (input.lookup.status === "ok") {
    return { outcome: "ready", value: input.lookup.value };
  }
  if (input.lookup.status === "empty") {
    return { outcome: "ready", value: input.emptyValue };
  }
  return {
    outcome: "unavailable",
    status: SETUP_UNAVAILABLE_STATUS,
    error: SETUP_UNAVAILABLE_MESSAGE,
    cause: input.lookup.status,
  };
}

export function planEnforcedWrite(input: {
  errorMessage: string | null | undefined;
  data: unknown;
}): EnforcedWrite {
  if (input.errorMessage) {
    return {
      outcome: "unavailable",
      status: SETUP_UNAVAILABLE_STATUS,
      error: SETUP_UNAVAILABLE_MESSAGE,
      cause: classifyBackendError(input.errorMessage),
    };
  }
  if (input.data == null) return { outcome: "exhausted" };
  return { outcome: "consumed", data: input.data };
}

export function classifyBackendError(message: string): PremiumLookupFailure {
  const text = message.trim();
  if (!text) return "read-error";
  if (/42883|undefined function|\bfunction\b|\brpc\b/i.test(text)) {
    return "missing-rpc";
  }
  if (/42501|permission denied|not authorized|insufficient privilege/i.test(text)) {
    return "permission";
  }
  if (/42P01|does not exist|schema cache|could not find the table/i.test(text)) {
    return "missing-table";
  }
  return "read-error";
}

export function parseEntitlementRow(
  row: {
    is_premium?: unknown;
    expires_at?: unknown;
    last_event_id?: unknown;
    last_event_at?: unknown;
  } | null,
): PremiumLookup<EntitlementSnapshot> {
  if (!row) return { status: "empty" };
  if (typeof row.is_premium !== "boolean") return { status: "undecidable" };
  let expiresAtMs: number | null = null;
  if (row.expires_at != null && row.expires_at !== "") {
    const ms =
      typeof row.expires_at === "number"
        ? row.expires_at
        : Date.parse(String(row.expires_at));
    if (!Number.isFinite(ms)) return { status: "undecidable" };
    expiresAtMs = ms;
  }
  const lastEventAtMs =
    row.last_event_at == null || row.last_event_at === ""
      ? null
      : Date.parse(String(row.last_event_at));
  if (lastEventAtMs != null && !Number.isFinite(lastEventAtMs)) {
    return { status: "undecidable" };
  }
  return {
    status: "ok",
    value: {
      isPremium: row.is_premium,
      expiresAtMs,
      lastEventId: typeof row.last_event_id === "string" ? row.last_event_id : null,
      lastEventAtMs,
    },
  };
}

export function parseAiStateRow(
  row: {
    first_protocol_at?: unknown;
    lifetime_coach_calls?: unknown;
  } | null,
): PremiumLookup<AiStateSnapshot> {
  if (!row) return { status: "empty" };
  const calls = row.lifetime_coach_calls;
  if (calls != null && (typeof calls !== "number" || !Number.isFinite(calls) || calls < 0)) {
    return { status: "undecidable" };
  }
  let firstProtocolAtMs: number | null = null;
  if (row.first_protocol_at != null && row.first_protocol_at !== "") {
    const ms = Date.parse(String(row.first_protocol_at));
    if (!Number.isFinite(ms)) return { status: "undecidable" };
    firstProtocolAtMs = ms;
  }
  return {
    status: "ok",
    value: {
      firstProtocolAtMs,
      lifetimeCoachCalls: typeof calls === "number" ? calls : 0,
    },
  };
}

export function isPremiumNow(
  entitlement: EntitlementSnapshot | null,
  nowMs: number,
): boolean {
  if (!entitlement?.isPremium) return false;
  if (entitlement.expiresAtMs == null) return true;
  return entitlement.expiresAtMs > nowMs;
}

export function decideAiAccess(input: {
  action: AiAction;
  entitlement: EntitlementSnapshot | null;
  aiState: AiStateSnapshot;
  nowMs: number;
  enforced: boolean;
}): AccessDecision {
  if (!input.enforced) return { allowed: true, reason: "unenforced" };

  if (isPremiumNow(input.entitlement, input.nowMs)) {
    return { allowed: true, reason: "premium" };
  }

  if (input.action === "generateProtocol") {
    if (input.aiState.firstProtocolAtMs == null) {
      return { allowed: true, reason: "first-protocol" };
    }
    return { allowed: false, reason: "regen-locked" };
  }

  if (input.action === "generateInsight") {
    return { allowed: false, reason: "insight-locked" };
  }

  if (input.aiState.lifetimeCoachCalls < FREE_COACH_LIFETIME) {
    return { allowed: true, reason: "free-coach" };
  }
  return { allowed: false, reason: "coach-exhausted" };
}

export function denialStatus(reason: AccessDecision["reason"]): number {
  if (
    reason === "coach-exhausted" ||
    reason === "regen-locked" ||
    reason === "insight-locked" ||
    reason === "expired"
  ) {
    return 402;
  }
  return 403;
}

export function denialMessage(reason: AccessDecision["reason"]): string {
  switch (reason) {
    case "coach-exhausted":
      return "Free Coach messages used. Upgrade to Premium to keep chatting.";
    case "regen-locked":
      return "Plan regeneration is a Premium feature. Your first plan stays available.";
    case "insight-locked":
      return "AI workout insights are a Premium feature.";
    case "expired":
      return "Premium has expired.";
    default:
      return "This action needs Zync Premium.";
  }
}

export function isBoundUserId(appUserId: string | null | undefined): boolean {
  if (!appUserId) return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    appUserId,
  );
}

export type CoachCallStore = Record<string, number>;
export type FirstProtocolStore = Record<string, number | null>;

export function consumeFreeCoachCall(
  store: CoachCallStore,
  userId: string,
  limit = FREE_COACH_LIFETIME,
): { ok: true; lifetimeCoachCalls: number } | { ok: false; lifetimeCoachCalls: number } {
  const current = store[userId] ?? 0;
  if (current >= limit) {
    return { ok: false, lifetimeCoachCalls: current };
  }
  const next = current + 1;
  store[userId] = next;
  return { ok: true, lifetimeCoachCalls: next };
}

export function markFirstProtocol(
  store: FirstProtocolStore,
  userId: string,
  nowMs: number,
): { ok: true; firstProtocolAtMs: number } | { ok: false; firstProtocolAtMs: number } {
  const existing = store[userId];
  if (existing != null) {
    return { ok: false, firstProtocolAtMs: existing };
  }
  store[userId] = nowMs;
  return { ok: true, firstProtocolAtMs: nowMs };
}
