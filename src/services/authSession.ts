import type { Session } from "@/services/backendTypes";
import { backend } from "@/services/database";
import { getSupabase, isSupabaseConfigured } from "@/services/supabase";

const RETRY_MS = 280;

/**
 * Auth context can lag behind a just-created sign-in. Prefer a live
 * `getUser()` round-trip, then retry the backend session before giving up.
 */
export async function resolveCurrentSession(
  hinted: Session | null = null,
): Promise<Session | null> {
  if (hinted?.userId) return hinted;

  const fromUser = await readSupabaseUser();
  if (fromUser) return fromUser;

  const first = await safeBackendSession();
  if (first) return first;

  await wait(RETRY_MS);

  const retriedUser = await readSupabaseUser();
  if (retriedUser) return retriedUser;

  return safeBackendSession();
}

async function readSupabaseUser(): Promise<Session | null> {
  if (!isSupabaseConfigured) return null;
  try {
    const { data, error } = await getSupabase().auth.getUser();
    if (error || !data.user) return null;
    return {
      userId: data.user.id,
      email: data.user.email ?? null,
      isMock: false,
    };
  } catch {
    return null;
  }
}

async function safeBackendSession(): Promise<Session | null> {
  try {
    return await backend.getSession();
  } catch {
    return null;
  }
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
