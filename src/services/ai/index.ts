import { completeWithEdge, trainerEndpoint } from "@/services/ai/edgeTrainer";
import { completeWithMock } from "@/services/ai/mockTrainer";
import { parseTrainerResponse } from "@/services/ai/schema";
import type { TrainerEngine, TrainerRequest, TrainerResponse } from "@/services/ai/types";
import { getSupabase, isSupabaseConfigured } from "@/services/supabase";
import { getLanguage } from "@/i18n";
import { coachFailureKind, httpStatusOf, type CoachFailureKind } from "@/lib/coachErrors";

export type { TrainerContext, TrainerRequest, TrainerResponse } from "@/services/ai/types";
export { buildTrainerContext } from "@/services/ai/context";
export { toWorkoutDraft } from "@/services/ai/types";

export class TrainerError extends Error {
  /** HTTP status from the Edge Function when there was one (402 = Premium required). */
  readonly status: number | null;
  readonly kind: CoachFailureKind;
  constructor(message: string, status: number | null = null) {
    super(message);
    this.name = "TrainerError";
    this.status = status;
    this.kind = coachFailureKind(status);
  }
}

export function currentTrainerEngine(): TrainerEngine {
  if (trainerEndpoint() || isSupabaseConfigured) return "edge";
  return "mock";
}

/**
 * Daily check-in. Live calls go through a Supabase Edge Function (never a
 * public OpenAI key). Offline / missing credentials use the mock trainer.
 * Network and parse failures throw — they must not become a fake recovery day.
 *
 * `request.messages` is the full Coach thread (persisted history plus the
 * in-flight user turn). The Edge Function rebuilds the system prompt from
 * `context` and appends that thread — never a single isolated bubble.
 */
export async function completeCheckIn(
  baseRequest: TrainerRequest,
): Promise<TrainerResponse> {
  const request: TrainerRequest = { ...baseRequest, language: getLanguage() };
  try {
    const endpoint = trainerEndpoint();
    if (endpoint) {
      return await completeWithEdge(endpoint, request);
    }
    if (isSupabaseConfigured) {
      const { data, error } = await getSupabase().functions.invoke("trainer", {
        body: request,
      });
      if (error) throw error;
      if (isFunctionError(data)) {
        throw new TrainerError(data.error);
      }
      return parseTrainerResponse(
        typeof data === "string" ? data : JSON.stringify(data ?? {}),
        request.context,
      );
    }
    return await completeWithMock(request);
  } catch (error) {
    const message =
      error instanceof Error && error.message.trim()
        ? error.message
        : "Couldn't reach trainer";
    throw error instanceof TrainerError ? error : new TrainerError(message, httpStatusOf(error));
  }
}

function isFunctionError(
  data: unknown,
): data is { error: string } {
  if (!data || typeof data !== "object") return false;
  const record = data as Record<string, unknown>;
  return typeof record.error === "string" && record.error.trim().length > 0 && record.message == null;
}
