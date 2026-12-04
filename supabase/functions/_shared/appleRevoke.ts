/**
 * Sign in with Apple token revocation (App Store Review Guideline 5.1.1(v)).
 *
 * FEATURE FLAG: active only when ALL of these Edge Function secrets exist:
 *   APPLE_TEAM_ID              10-char Apple Developer Team ID
 *   APPLE_KEY_ID               Key ID of a .p8 key with "Sign in with Apple" enabled
 *   APPLE_SIGNIN_PRIVATE_KEY   full .p8 file contents (PEM, PKCS#8)
 * Optional:
 *   APPLE_CLIENT_ID            defaults to the app bundle id com.zyncprotocol.app
 * Missing any required secret = flag off = delete-account behaves exactly as before.
 *
 * Flow (Apple's documented approach for native apps that do not store tokens):
 *   1. The app re-runs Sign in with Apple right before deletion and sends the
 *      fresh one-time authorizationCode.
 *   2. We exchange it at https://appleid.apple.com/auth/token for a refresh token.
 *   3. We revoke that token at https://appleid.apple.com/auth/revoke.
 * Best effort: any failure is logged and account deletion still proceeds.
 */

const APPLE_AUD = "https://appleid.apple.com";
const DEFAULT_CLIENT_ID = "com.zyncprotocol.app";

type AppleConfig = { teamId: string; keyId: string; privateKey: string; clientId: string };

export function appleRevokeConfig(): AppleConfig | null {
  const teamId = Deno.env.get("APPLE_TEAM_ID")?.trim();
  const keyId = Deno.env.get("APPLE_KEY_ID")?.trim();
  const privateKey = Deno.env.get("APPLE_SIGNIN_PRIVATE_KEY")?.trim();
  const clientId = Deno.env.get("APPLE_CLIENT_ID")?.trim() || DEFAULT_CLIENT_ID;
  if (!teamId || !keyId || !privateKey) return null;
  return { teamId, keyId, privateKey, clientId };
}

export function isAppleRevokeEnabled(): boolean {
  return appleRevokeConfig() !== null;
}

function base64url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64urlJson(value: unknown): string {
  return base64url(new TextEncoder().encode(JSON.stringify(value)));
}

function pemToPkcs8(pem: string): ArrayBuffer {
  const body = pem
    .replace(/\\n/g, "\n")
    .replace(/-----BEGIN [A-Z ]+-----/, "")
    .replace(/-----END [A-Z ]+-----/, "")
    .replace(/\s+/g, "");
  const binary = atob(body);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

/** ES256 client_secret JWT, valid for 5 minutes. */
export async function buildClientSecret(config: AppleConfig, nowSec = Math.floor(Date.now() / 1000)): Promise<string> {
  const header = base64urlJson({ alg: "ES256", kid: config.keyId, typ: "JWT" });
  const payload = base64urlJson({
    iss: config.teamId,
    iat: nowSec,
    exp: nowSec + 300,
    aud: APPLE_AUD,
    sub: config.clientId,
  });
  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemToPkcs8(config.privateKey),
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    key,
    new TextEncoder().encode(`${header}.${payload}`),
  );
  return `${header}.${payload}.${base64url(new Uint8Array(signature))}`;
}

function decodeJwtSub(idToken: unknown): string | null {
  if (typeof idToken !== "string") return null;
  const part = idToken.split(".")[1];
  if (!part) return null;
  try {
    const padded = part.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(part.length / 4) * 4, "=");
    const claims = JSON.parse(atob(padded)) as { sub?: unknown };
    return typeof claims.sub === "string" ? claims.sub : null;
  } catch {
    return null;
  }
}

export type AppleRevokeOutcome =
  | "revoked"
  | "disabled"
  | "no-code"
  | "not-apple-user"
  | "subject-mismatch"
  | "failed";

/**
 * Exchange the one-time code and revoke the resulting token.
 * `expectedSub` is the user's Apple identity id from Supabase; when present the
 * code must belong to that same Apple account.
 */
export async function revokeAppleWithCode(
  authorizationCode: string | null,
  expectedSub: string | null,
): Promise<AppleRevokeOutcome> {
  const config = appleRevokeConfig();
  if (!config) return "disabled";
  if (!authorizationCode) return "no-code";
  try {
    const clientSecret = await buildClientSecret(config);
    const tokenRes = await fetch(`${APPLE_AUD}/auth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: config.clientId,
        client_secret: clientSecret,
        code: authorizationCode,
        grant_type: "authorization_code",
      }),
    });
    if (!tokenRes.ok) {
      console.error(`[delete-account] apple token exchange ${tokenRes.status}`);
      return "failed";
    }
    const tokens = (await tokenRes.json()) as {
      refresh_token?: string;
      access_token?: string;
      id_token?: string;
    };
    const sub = decodeJwtSub(tokens.id_token);
    if (expectedSub && sub && sub !== expectedSub) {
      console.error("[delete-account] apple code belongs to a different Apple account");
      return "subject-mismatch";
    }
    const token = tokens.refresh_token ?? tokens.access_token;
    if (!token) {
      console.error("[delete-account] apple token exchange returned no token");
      return "failed";
    }
    const revokeRes = await fetch(`${APPLE_AUD}/auth/revoke`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: config.clientId,
        client_secret: clientSecret,
        token,
        token_type_hint: tokens.refresh_token ? "refresh_token" : "access_token",
      }),
    });
    if (!revokeRes.ok) {
      console.error(`[delete-account] apple revoke ${revokeRes.status}`);
      return "failed";
    }
    return "revoked";
  } catch (error) {
    console.error(
      "[delete-account] apple revoke error",
      error instanceof Error ? error.message.slice(0, 200) : "unknown",
    );
    return "failed";
  }
}
