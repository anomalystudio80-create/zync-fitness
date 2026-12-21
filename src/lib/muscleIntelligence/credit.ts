import type { MuscleGroup } from "@/lib/muscles";
import { isCompletedVolumeSet } from "@/lib/muscleIntelligence/evidence";
import type { LiveSet } from "@/lib/muscleIntelligence/ledger";
import type { ResolvedIdentity } from "@/lib/muscleIntelligence/identity";
import type { SetSide } from "@/lib/muscleIntelligence/types";

export const PRIMARY_CREDIT = 1;
export const SECONDARY_CREDIT = 0.5;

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
  if (!identity.classified || identity.primary == null) return 0;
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

/**
 * Weighted completed-set units for one exercise instance after laterality
 * folding. V1 does not apply an effort-based discount (§2.5.4).
 */
export function weightedCompletedUnits(
  sets: readonly LiveSet[],
  identity: ResolvedIdentity,
): number {
  const countable = sets.filter(isCompletedVolumeSet);
  if (countable.length === 0) return 0;
  return exerciseCompletedSets(countable, identity);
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

export function unknownSideCount(sets: readonly LiveSet[]): number {
  return countSides(sets).unspecified;
}

/**
 * M-PROG-05: ALL credited working sets on BOTH left and right cleared
 * top-of-range at RIR >= target_rir. One qualifying set per side is not enough.
 */
export function bothSidesClearedTop(input: {
  sets: readonly LiveSet[];
  laterality: ResolvedIdentity["laterality"];
  rangeMax: number;
  targetRir: number;
}): boolean {
  if (input.laterality !== "unilateral") return true;
  const live = input.sets.filter(isCompletedVolumeSet);
  const left = live.filter((set) => set.payload.side === "left");
  const right = live.filter((set) => set.payload.side === "right");
  if (left.length === 0 || right.length === 0) return false;
  const clears = (set: LiveSet): boolean => {
    if (set.payload.reps == null) return false;
    const rir = rirOf(set);
    return set.payload.reps >= input.rangeMax && rir != null && rir >= input.targetRir;
  };
  return left.every(clears) && right.every(clears);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
