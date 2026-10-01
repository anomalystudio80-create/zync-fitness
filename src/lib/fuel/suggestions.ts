import { foodFromCatalog, type ParsedFood } from "@/lib/fuel/parseMealText";
import type { ReadinessKind } from "@/lib/readiness";

function portion(minutes: number): number {
  if (minutes >= 60) return 1.25;
  if (minutes <= 30) return 0.75;
  return 1;
}

function take(ids: string[], factor: number): ParsedFood[] {
  return ids
    .map((id) => foodFromCatalog(id, factor))
    .filter((food): food is ParsedFood => food !== null);
}

/** Carb + protein before a lift. Lighter when the day is a hold or a recovery. */
export function beforeSessionFoods(input: {
  verdict: ReadinessKind;
  sessionMinutes: number;
  recovery: boolean;
}): ParsedFood[] {
  const factor = portion(input.sessionMinutes);
  if (input.verdict === "hold" || input.recovery) {
    return take(["greek-yogurt", "cottage"], 1);
  }
  return take(["greek-yogurt", "banana", "rice"], factor);
}

/** Protein and a carb in the hour after Finish. Recovery stays lighter. */
export function afterSessionFoods(input: {
  sessionMinutes: number;
  recovery: boolean;
}): ParsedFood[] {
  const factor = portion(input.sessionMinutes);
  if (input.recovery) return take(["greek-yogurt", "berries"], 1);
  return take(["whey", "banana", "chicken"], factor);
}
