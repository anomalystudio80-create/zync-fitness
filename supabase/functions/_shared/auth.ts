import { createClient, type SupabaseClient, type User } from "jsr:@supabase/supabase-js@2";
import { corsHeaders } from "./cors.ts";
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
  type AiAction,
  type AiStateSnapshot,
  type EntitlementSnapshot,
  type PremiumLookup,
} from "./entitlement.ts";

const DAILY_AI_LIMIT = Number(Deno.env.get("AI_DAILY_LIMIT") ?? "60");

export type AuthedRequest = { user: User; admin: SupabaseClient };

function deny(error: string, status: number): Response {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

/** Resolve the signed-in user from the request's bearer token, or return a 401. */
export async function requireUser(req: Request): Promise<AuthedRequest | Response> {
  const token = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "").trim();
  if (!token) return deny("Sign in required", 401);

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) return deny("Server misconfigured", 500);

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
    return deny("Coach is unavailable right now. Try again soon.", 503);
  }
  if (typeof data === "number" && data > DAILY_AI_LIMIT) {
    return deny("Daily coach limit reached. Try again tomorrow.", 429);
  }
  return null;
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
