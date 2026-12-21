import type { LiveSet } from "@/lib/muscleIntelligence/ledger";
import { SET_TYPES, type LedgerSource, type SetType } from "@/lib/muscleIntelligence/types";

/**
 * PD-2 / PRIN-11 / PD-5: completed volume is only player-confirmed working
 * sets with explicit `set_type` and completion evidence. Missing Phase 3
 * fields are not filled in. Coach, import, AI, and legacy rows never count.
 * Explicit 0-rep sets earn 0 credit.
 */
export function isCompletedVolumeSet(set: LiveSet): boolean {
  if (set.voided) return false;
  if (set.source !== "player_confirmed") return false;
  if (set.payload.set_type !== "working") return false;
  if (!set.payload.completion_evidence?.confirmed) return false;
  if (set.payload.reps === 0) return false;
  return true;
}

export function isWarmUpSet(set: LiveSet): boolean {
  return (
    !set.voided &&
    set.source === "player_confirmed" &&
    set.payload.set_type === "warmup"
  );
}

export function describeRejectedVolume(set: LiveSet): string | null {
  if (isCompletedVolumeSet(set)) return null;
  if (set.voided) return "voided";
  if (set.source !== "player_confirmed") return `source:${set.source}`;
  if (set.payload.set_type == null) return "missing_set_type";
  if (set.payload.set_type !== "working") return `set_type:${set.payload.set_type}`;
  if (!set.payload.completion_evidence?.confirmed) return "missing_completion_evidence";
  if (set.payload.reps === 0) return "zero_reps";
  return "not_evidence";
}

export function isPlayerSource(source: LedgerSource): boolean {
  return source === "player_confirmed";
}

export function isSetType(value: unknown): value is SetType {
  return typeof value === "string" && (SET_TYPES as readonly string[]).includes(value);
}
