/**
 * CORS + small HTTP helpers shared by every Zync Edge Function.
 *
 * Browsers: only https://zyncprotocol.com and https://www.zyncprotocol.com get
 * an Access-Control-Allow-Origin header. Any other browser Origin is refused
 * with 403 before the function does any work.
 *
 * Native iOS app / server-to-server callers (RevenueCat): React Native's fetch
 * and supabase-js on iOS send NO Origin header, so a request without an Origin
 * is allowed through untouched (no CORS header is needed for non-browsers).
 *
 * Extra origins (e.g. a staging site) can be added later without a code change
 * via the non-secret env var CORS_EXTRA_ORIGINS="https://a.example,https://b.example".
 */

export const ALLOWED_ORIGINS: readonly string[] = [
  "https://zyncprotocol.com",
  "https://www.zyncprotocol.com",
];

/** Static headers kept for callers that do not have the request handy. */
export const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-zync-action",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function extraOrigins(): string[] {
  let raw: string | undefined;
  try {
    raw = Deno.env.get("CORS_EXTRA_ORIGINS");
  } catch {
    raw = undefined;
  }
  return (raw ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter((value) => /^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(value));
}

/** null origin header = native app / server caller = allowed. */
export function isOriginAllowed(origin: string | null): boolean {
  if (origin == null || origin === "") return true;
  return ALLOWED_ORIGINS.includes(origin) || extraOrigins().includes(origin);
}

export function corsHeadersFor(req: Request): Record<string, string> {
  const origin = req.headers.get("Origin");
  const headers: Record<string, string> = { ...corsHeaders, Vary: "Origin" };
  if (origin && isOriginAllowed(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Max-Age"] = "600";
  }
  return headers;
}

/** Copy the response and stamp the per-request CORS + baseline security headers. */
export function withCors(req: Request, res: Response): Response {
  const headers = new Headers(res.headers);
  for (const [key, value] of Object.entries(corsHeadersFor(req))) {
    headers.set(key, value);
  }
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Cache-Control", "no-store");
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

export function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/**
 * Wrap a handler with: origin allow-list, OPTIONS preflight, method check,
 * CORS stamping, and a last-resort catch that never leaks error details.
 */
export function serveWithCors(
  name: string,
  handler: (req: Request) => Promise<Response>,
): (req: Request) => Promise<Response> {
  return async (req: Request) => {
    if (!isOriginAllowed(req.headers.get("Origin"))) {
      return withCors(req, json({ error: "Origin not allowed" }, 403));
    }
    if (req.method === "OPTIONS") {
      return withCors(req, new Response("ok", { status: 200 }));
    }
    if (req.method !== "POST") {
      return withCors(req, json({ error: "Method not allowed" }, 405));
    }
    try {
      return withCors(req, await handler(req));
    } catch (error) {
      logError(name, "unhandled", error);
      return withCors(req, json({ error: GENERIC_ERROR }, 500));
    }
  };
}

export const GENERIC_ERROR = "Something went wrong. Try again soon.";
export const COACH_UNAVAILABLE = "Coach is unavailable right now. Try again soon.";

/** Server-side log only. Never echo `error` back to the client. */
export function logError(fn: string, step: string, error: unknown): void {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`[${fn}] ${step}: ${message.slice(0, 500)}`);
}

export class BodyTooLarge extends Error {
  constructor() {
    super("Request body too large");
    this.name = "BodyTooLarge";
  }
}

/**
 * Read a JSON body with a hard byte cap. Checks Content-Length first, then
 * counts bytes while streaming so a missing/lying header cannot bypass it.
 * Returns a ready-to-send 400/413 Response on failure.
 */
export async function readJsonBody(
  req: Request,
  maxBytes: number,
): Promise<{ ok: true; value: unknown } | { ok: false; response: Response }> {
  const declared = Number(req.headers.get("Content-Length") ?? "");
  if (Number.isFinite(declared) && declared > maxBytes) {
    return { ok: false, response: json({ error: "Request too large" }, 413) };
  }
  let text: string;
  try {
    text = await readCapped(req, maxBytes);
  } catch (error) {
    if (error instanceof BodyTooLarge) {
      return { ok: false, response: json({ error: "Request too large" }, 413) };
    }
    return { ok: false, response: json({ error: "Invalid request" }, 400) };
  }
  if (!text.trim()) return { ok: true, value: {} };
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false, response: json({ error: "Invalid request" }, 400) };
  }
}

async function readCapped(req: Request, maxBytes: number): Promise<string> {
  if (!req.body) return "";
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      throw new BodyTooLarge();
    }
    chunks.push(value);
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(merged);
}

/** Trim + clip a client string. Non-strings become "". */
export function clip(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export function clipOrNull(value: unknown, max: number): string | null {
  const text = clip(value, max);
  return text ? text : null;
}

export function finiteOrNull(value: unknown, min = -1e6, max = 1e6): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.min(max, Math.max(min, value));
}

export function stringList(value: unknown, maxItems: number, maxChars: number): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim().slice(0, maxChars))
    .filter(Boolean)
    .slice(0, maxItems);
}
