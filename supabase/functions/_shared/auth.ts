import { createClient, type SupabaseClient, type User } from "jsr:@supabase/supabase-js@2";
import { COACH_UNAVAILABLE } from "./cors.ts";
import {
  SETUP_UNAVAILABLE_MESSAGE,
  classifyBackendError,
  decideAiAccess,
  denialMessage,
  denialStatus,
  parseAiStateRow,
  parseEntitlementRow,
  planEnforcedWrite,
  planPremiumGate,
  premiumEnforcementEnabled,
  isPremiumNow,
  type AiAction,
  type AiStateSnapshot,
  type EntitlementSnapshot,
  type PremiumLookup,
} from "./entitlement.ts";
import { type ScanDenial, freeScanGranted, scanDenialMessage, scanReleaseRpc } from "./mealScan.ts";

const DAILY_AI_LIMIT = Number(Deno.env.get("AI_DAILY_LIMIT") ?? "60");

export type AuthedRequest = { user: User; admin: SupabaseClient };

function deny(error: string, status: number): Response {
  return new Response(JSON.stringify({ error }), {
    status,
    // CORS headers are added by serveWithCors() in each function's entry point.
    headers: { "Content-Type": "application/json" },
  });
}

/** Resolve the signed-in user from the request's bearer token, or return a 401. */
export async function requireUser(req: Request): Promise<AuthedRequest | Response> {
  const token = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "").trim();
  if (!token) return deny("Sign in required", 401);

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) {
    console.error("[auth] SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY missing");
    return deny(COACH_UNAVAILABLE, 503);
  }
  // A real Supabase JWT is ~1 KB. Refuse absurd tokens before a network call.
  if (token.length > 4096) return deny("Sign in required", 401);

  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) return deny("Sign in required", 401);
  return { user: data.user, admin };
}

/**
 * Count one AI call for this user today; 429 once they pass the daily cap.
 * Premium tables are consulted only when PREMIUM_ENFORCEMENT=1. If that flag
 * is off, this is the live 60/day path. If it is on and setup is incomplete,
 * enforcePremiumAccess returns 503 and this function must not grant the call.
 */
export async function enforceAiQuota(
  admin: SupabaseClient,
  userId: string,
  action: AiAction = "trainer",
): Promise<Response | null> {
  const enforced = premiumEnforcementEnabled();
  if (enforced) {
    const gated = await enforcePremiumAccess(admin, userId, action);
    if (gated) return gated;
  }

  const { data, error } = await admin.rpc("bump_ai_usage", { p_user_id: userId });
  if (error) {
    console.error("ai quota check failed", error.message);
    return deny(COACH_UNAVAILABLE, 503);
  }
  if (typeof data === "number" && data > DAILY_AI_LIMIT) {
    return deny("Daily coach limit reached. Try again tomorrow.", 429);
  }
  return null;
}

export type MealScanGrant = { premium: boolean; remaining: number; free?: boolean };

/**
 * Meal-photo access, always enforced (independent of PREMIUM_ENFORCEMENT):
 * Premium, 3 scans per UTC day. Non-Premium users get ONE lifetime scan
 * (grantFreeScan); after that, 402 before anything else is counted.
 * Premium comes only from premium_entitlements (webhook-written), never from
 * the client. The scan also counts toward the shared daily AI cap.
 * Any setup or read failure is 503 and never grants a scan.
 */
export async function enforceMealScanQuota(
  admin: SupabaseClient,
  userId: string,
): Promise<MealScanGrant | Response> {
  const entitlement = await loadEntitlement(admin, userId);
  if (entitlement.status !== "ok" && entitlement.status !== "empty") {
    return deny(SETUP_UNAVAILABLE_MESSAGE, 503);
  }
  const premium = entitlement.status === "ok" && isPremiumNow(entitlement.value, Date.now());
  if (!premium) return await grantFreeScan(admin, userId);

  const { data: calls, error: usageError } = await admin.rpc("bump_ai_usage", { p_user_id: userId });
  if (usageError) {
    console.error("ai quota check failed", usageError.message);
    return deny(COACH_UNAVAILABLE, 503);
  }
  if (typeof calls === "number" && calls > DAILY_AI_LIMIT) {
    return deny("Daily coach limit reached. Try again tomorrow.", 429);
  }

  const { data, error } = await admin.rpc("consume_meal_scan", { p_user_id: userId });
  const write = planEnforcedWrite({ errorMessage: error?.message, data });
  if (write.outcome === "unavailable") {
    console.error("meal scan consume failed", error?.message ?? write.cause);
    return deny(write.error, write.status);
  }
  if (write.outcome === "exhausted") return scanDenied("scan-daily-limit", 429);
  return { premium: true, remaining: typeof write.data === "number" ? write.data : 0 };
}

/**
 * The one free scan for a non-Premium user. consume_free_meal_scan() inserts
 * a per-user row under its primary key, so concurrent requests can't both
 * take it. It's given back if the daily AI cap refuses the call here, or if
 * the model call fails later (releaseMealScan with free = true).
 */
async function grantFreeScan(admin: SupabaseClient, userId: string): Promise<MealScanGrant | Response> {
  const { data, error } = await admin.rpc("consume_free_meal_scan", { p_user_id: userId });
  if (error) console.error("free meal scan consume failed", error.message);
  if (!freeScanGranted({ errorMessage: error?.message, data })) return scanDenied("premium-required", 402);

  const { data: calls, error: usageError } = await admin.rpc("bump_ai_usage", { p_user_id: userId });
  if (usageError) {
    console.error("ai quota check failed", usageError.message);
    await releaseMealScan(admin, userId, true);
    return deny(COACH_UNAVAILABLE, 503);
  }
  if (typeof calls === "number" && calls > DAILY_AI_LIMIT) {
    await releaseMealScan(admin, userId, true);
    return deny("Daily coach limit reached. Try again tomorrow.", 429);
  }
  return { premium: false, remaining: 0, free: true };
}

function scanDenied(reason: ScanDenial, status: 402 | 429): Response {
  return new Response(JSON.stringify({ error: scanDenialMessage(reason), code: reason }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/** Best effort: give the scan back when the model call failed after counting it. */
export async function releaseMealScan(admin: SupabaseClient, userId: string, free = false): Promise<void> {
  const { error } = await admin.rpc(scanReleaseRpc(free), { p_user_id: userId });
  if (error) console.error("meal scan release failed", error.message);
}

/**
 * Prepared Premium gate. Runs only when PREMIUM_ENFORCEMENT=1.
 * Missing tables, missing RPCs, permission errors, read failures, and
 * undecidable rows are 503. They must not fall through to the 60/day cap.
 */
async function enforcePremiumAccess(
  admin: SupabaseClient,
  userId: string,
  action: AiAction,
): Promise<Response | null> {
  const flag = "1";
  const nowMs = Date.now();
  const entitlementGate = planPremiumGate<EntitlementSnapshot | null>({
    enforcementFlag: flag,
    lookup: await loadEntitlement(admin, userId),
    emptyValue: null,
  });
  if (entitlementGate.outcome !== "ready") {
    return deny(SETUP_UNAVAILABLE_MESSAGE, 503);
  }
  const aiStateGate = planPremiumGate({
    enforcementFlag: flag,
    lookup: await loadAiState(admin, userId),
    emptyValue: { firstProtocolAtMs: null, lifetimeCoachCalls: 0 },
  });
  if (aiStateGate.outcome !== "ready") {
    return deny(SETUP_UNAVAILABLE_MESSAGE, 503);
  }

  const decision = decideAiAccess({
    action,
    entitlement: entitlementGate.value,
    aiState: aiStateGate.value,
    nowMs,
    enforced: true,
  });
  if (!decision.allowed) {
    return deny(denialMessage(decision.reason), denialStatus(decision.reason));
  }

  if (decision.reason === "free-coach") {
    const { data, error } = await admin.rpc("consume_free_coach_call", {
      p_user_id: userId,
    });
    const write = planEnforcedWrite({
      errorMessage: error?.message,
      data,
    });
    if (write.outcome === "unavailable") {
      console.error("free coach consume failed", error?.message ?? write.cause);
      return deny(write.error, write.status);
    }
    if (write.outcome === "exhausted") {
      return deny(denialMessage("coach-exhausted"), denialStatus("coach-exhausted"));
    }
  }

  if (decision.reason === "first-protocol") {
    const { data, error } = await admin.rpc("mark_first_protocol", {
      p_user_id: userId,
    });
    const write = planEnforcedWrite({
      errorMessage: error?.message,
      data,
    });
    if (write.outcome === "unavailable") {
      console.error("first protocol mark failed", error?.message ?? write.cause);
      return deny(write.error, write.status);
    }
    if (write.outcome === "exhausted") {
      return deny(denialMessage("regen-locked"), denialStatus("regen-locked"));
    }
  }
  return null;
}

async function loadEntitlement(
  admin: SupabaseClient,
  userId: string,
): Promise<PremiumLookup<EntitlementSnapshot>> {
  const { data, error } = await admin
    .from("premium_entitlements")
    .select("is_premium, expires_at, last_event_id, last_event_at")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    console.error("entitlement read failed", error.message);
    return { status: classifyBackendError(error.message) };
  }
  return parseEntitlementRow(data);
}

async function loadAiState(
  admin: SupabaseClient,
  userId: string,
): Promise<PremiumLookup<AiStateSnapshot>> {
  const { data, error } = await admin
    .from("user_ai_state")
    .select("first_protocol_at, lifetime_coach_calls")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    console.error("ai state read failed", error.message);
    return { status: classifyBackendError(error.message) };
  }
  return parseAiStateRow(data);
}

/** Only "en" or "es" are accepted from the client; anything else falls back to English. */
export function normalizeLanguage(value: unknown): "en" | "es" {
  return value === "es" ? "es" : "en";
}

/** Appended to the system prompt so the model answers in the app's language. */
export function languageInstruction(language: "en" | "es"): string {
  return language === "es"
    ? "LANGUAGE\nWrite every user-facing string (message, quick_replies, exercise_name, and any other text the athlete reads) in natural Latin American Spanish, addressing the athlete as \"tú\". Keep JSON keys, enum values (e.g. \"Workout\", \"Active Recovery\"), and muscle ids exactly as specified in English."
    : "LANGUAGE\nWrite every user-facing string in English. Keep JSON keys, enum values, and muscle ids exactly as specified.";
}
