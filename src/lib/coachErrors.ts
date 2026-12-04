/**
 * Pure: classify a failed Coach (trainer / zync-ai) call so the chat can react
 * properly instead of showing raw "Edge Function returned a non-2xx status
 * code" text. No React Native imports so it runs under `npm test`.
 */
export type CoachFailureKind = "premium-required" | "rate-limited" | "signed-out" | "other";

export function coachFailureKind(status: number | null | undefined, code?: string | null): CoachFailureKind {
  if (code === "premium-required" || status === 402) return "premium-required";
  if (status === 429) return "rate-limited";
  if (status === 401) return "signed-out";
  return "other";
}

/** HTTP status from a supabase-js FunctionsHttpError (error.context is the Response). */
export function httpStatusOf(error: unknown): number | null {
  if (!error || typeof error !== "object") return null;
  const record = error as { status?: unknown; context?: unknown };
  if (typeof record.status === "number") return record.status;
  const context = record.context as { status?: unknown } | null | undefined;
  return context && typeof context === "object" && typeof context.status === "number" ? context.status : null;
}
