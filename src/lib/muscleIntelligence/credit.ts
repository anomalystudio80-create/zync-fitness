import type { MuscleGroup } from "@/lib/muscles";
import { isCompletedVolumeSet } from "@/lib/muscleIntelligence/evidence";
import type { LiveSet } from "@/lib/muscleIntelligence/ledger";
import type { ResolvedIdentity } from "@/lib/muscleIntelligence/identity";
import type { SetSide } from "@/lib/muscleIntelligence/types";

export const PRIMARY_CREDIT = 1;
export const SECONDARY_CREDIT = 0.5;
/** Very easy working sets (RIR ≥ 5) count half. Warm-ups count 0. */
export const EASY_SET_FACTOR = 0.5;

export type SideCounts = {
  left: number;
  right: number;
  unspecified: number;
};

/**
 * PD-1 / PD-4: no `pair_id` in V1. Unilateral completed-set credit is
 * `max(Lc, Rc, ceil((Lc+Rc+Uc)/2))`. Bilateral unspecified sets count 1:1.
 * K-3 (conflict marked unknown) earns 0.
 */
export function unilateralCompletedSets(counts: SideCounts): number {
  const { left, right, unspecified } = counts;
  const combined = Math.ceil((left + right + unspecified) / 2);
  return Math.max(left, right, combined);
}

export function countSides(sets: readonly LiveSet[]): SideCounts {
  const counts: SideCounts = { left: 0, right: 0, unspecified: 0 };
  for (const set of sets) {
    if (!isCompletedVolumeSet(set)) continue;
    const side: SetSide | null = set.payload.side;
    if (side === "left") counts.left += 1;
    else if (side === "right") counts.right += 1;
    else counts.unspecified += 1;
  }
  return counts;
}

export function exerciseCompletedSets(
  sets: readonly LiveSet[],
  identity: ResolvedIdentity,
): number {
  if (identity.conflict_unknown || identity.laterality === "unknown") return 0;
  const sides = countSides(sets);
  if (identity.laterality === "unilateral") return unilateralCompletedSets(sides);
  return sides.left + sides.right + sides.unspecified;
}

export function rirOf(set: LiveSet): number | null {
  const effort = set.payload.effort;
  if (effort.kind === "rir") return effort.value;
  if (effort.kind === "rpe") return clamp(10 - effort.value, 0, 10);
  return null;
}

function effortFactor(set: LiveSet): number {
  const rir = rirOf(set);
  if (rir != null && rir >= 5) return EASY_SET_FACTOR;
  return 1;
}

/**
 * Weighted completed-set units for one exercise instance after laterality
 * folding. Easy sets shrink the unit, not the side formula.
 */
export function weightedCompletedUnits(
  sets: readonly LiveSet[],
  identity: ResolvedIdentity,
): number {
  const countable = sets.filter(isCompletedVolumeSet);
  if (countable.length === 0) return 0;
  const raw = exerciseCompletedSets(countable, identity);
  if (raw === 0) return 0;
  const ease =
    countable.reduce((sum, set) => sum + effortFactor(set), 0) / countable.length;
  return raw * ease;
}

export type MuscleCredit = {
  muscle: MuscleGroup;
  role: "primary" | "secondary";
  units: number;
};

export function muscleCredits(
  units: number,
  identity: ResolvedIdentity,
): MuscleCredit[] {
  if (units <= 0 || identity.conflict_unknown || !identity.primary) return [];
  const credits: MuscleCredit[] = [
    { muscle: identity.primary, role: "primary", units: units * PRIMARY_CREDIT },
  ];
  for (const muscle of identity.secondary) {
    if (muscle === identity.primary) continue;
    credits.push({
      muscle,
      role: "secondary",
      units: units * SECONDARY_CREDIT,
    });
  }
  return credits;
}

export function bothSidesCleared(
  sets: readonly LiveSet[],
  laterality: ResolvedIdentity["laterality"],
): boolean {
  if (laterality !== "unilateral") return true;
  const sides = countSides(sets);
  return sides.left > 0 && sides.right > 0;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
