import { parseTrainerResponse } from "@/services/ai/schema";
import type { TrainerRequest, TrainerResponse } from "@/services/ai/types";

export function trainerEndpoint(): string | null {
  return process.env.EXPO_PUBLIC_TRAINER_URL?.trim() || null;
}

/**
 * Production path: POST the same `TrainerRequest` to a Supabase Edge Function
 * when `EXPO_PUBLIC_TRAINER_URL` is set. Otherwise `completeCheckIn` invokes
 * the `trainer` function through the Supabase client.
 */
export async function completeWithEdge(
  url: string,
  request: TrainerRequest,
): Promise<TrainerResponse> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  const anon = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (anon) headers.Authorization = `Bearer ${anon}`;

  const response = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify(request),
  });

  if (!response.ok) {
    throw new Error(`Trainer endpoint ${response.status}: ${response.statusText}`);
  }

  return parseTrainerResponse(await response.text(), request.context);
}
