import {
  DEFAULT_TARGET_RIR,
  RULE_SET_VERSION,
} from "@/lib/muscleIntelligence/versions";
import {
  bothSidesClearedTop,
  countSides,
  rirOf,
  unknownSideCount,
} from "@/lib/muscleIntelligence/credit";
import { isCompletedVolumeSet } from "@/lib/muscleIntelligence/evidence";
import type { ResolvedIdentity } from "@/lib/muscleIntelligence/identity";
import type { LiveSet } from "@/lib/muscleIntelligence/ledger";
import type {
  NextTarget,
  ProgressionAction,
  ProgressionBlockedReason,
  ProgressionExplain,
  RepRange,
  WorkingSetView,
} from "@/lib/muscleIntelligence/types";

export type Exposure = {
  workoutId: string;
  localDate: string;
  identity: ResolvedIdentity;
  sets: LiveSet[];
  plannedSets?: number | null;
  plannedReps?: number | null;
  plannedRange?: RepRange | null;
  /** Relative RIR gate. Missing RIR blocks instead of guessing. */
  targetRir?: number | null;
};

function roundStep(value: number): number {
  return Math.round(value * 4) / 4;
}

export function parseRepRange(
  value: string | number | null | undefined,
): RepRange | null {
  if (value == null) return null;
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    const n = Math.round(value);
    return { min: n, max: n + 2 };
  }
  const match = String(value).match(/(\d+)\s*[-–]\s*(\d+)/);
  if (match) {
    const min = Number.parseInt(match[1]!, 10);
    const max = Number.parseInt(match[2]!, 10);
    if (min > 0 && max >= min) return { min, max };
  }
  const single = String(value).match(/(\d+)/);
  if (single) {
    const n = Number.parseInt(single[1]!, 10);
    if (n > 0) return { min: n, max: n + 2 };
  }
  return null;
}

export function loadIncrement(
  identity: ResolvedIdentity,
  currentLoad: number,
): { step: number; large_relative_step: boolean } {
  const cls = identity.exercise_class;
  if (cls === "timed") return { step: 0, large_relative_step: false };
  if (cls === "bodyweight") return { step: 0, large_relative_step: false };

  let step =
    cls === "compound_lower" ? 5 : cls === "compound_upper" ? 2.5 : 2.5;
  if (cls === "isolation") {
    step = currentLoad < 10 ? 1 : 2.5;
  }
  const large = currentLoad > 0 && step / currentLoad > 0.1;
  if (large && cls === "isolation" && step > 1) {
    const smaller = currentLoad < 10 ? 1 : 1.25;
    if (smaller / currentLoad <= 0.1) {
      return { step: smaller, large_relative_step: false };
    }
    return { step, large_relative_step: true };
  }
  return { step, large_relative_step: large };
}

function workingViews(sets: readonly LiveSet[]): WorkingSetView[] {
  return sets.filter(isCompletedVolumeSet).map((set) => ({
    set_index: set.payload.set_index,
    side: set.payload.side,
    reps: set.payload.reps,
    weight_kg: set.payload.weight_kg,
    rir: rirOf(set),
  }));
}

function hardestRir(sets: readonly LiveSet[]): number | null {
  let hardest: number | null = null;
  for (const set of sets) {
    if (!isCompletedVolumeSet(set)) continue;
    const rir = rirOf(set);
    if (rir == null) continue;
    hardest = hardest == null ? rir : Math.min(hardest, rir);
  }
  return hardest;
}

function sameLoad(sets: readonly WorkingSetView[]): number | null {
  const loads = sets
    .map((set) => set.weight_kg)
    .filter((kg): kg is number => kg != null && kg > 0);
  if (loads.length === 0) return 0;
  const first = loads[0]!;
  if (loads.some((kg) => Math.abs(kg - first) > 1e-6)) return null;
  return first;
}

const ABSENT_RANGE: RepRange = { min: 0, max: 0 };

function blocked(
  reason: ProgressionBlockedReason,
  range: RepRange,
  sets: number,
  sourceWorkoutIds: string[],
  extra?: Partial<ProgressionExplain>,
): NextTarget {
  const explain: ProgressionExplain = {
    rule_set_version: RULE_SET_VERSION,
    source_workout_ids: sourceWorkoutIds,
    trigger_metric: extra?.trigger_metric ?? reason,
    recommended_delta: extra?.recommended_delta ?? null,
    rationale_code: extra?.rationale_code ?? reason,
  };
  return {
    sets,
    reps: range.min,
    weight_kg: null,
    action: "blocked",
    rule_ids: ["M-BLOCK-01"],
    confidence: "low",
    blocked_reason: reason,
    explain,
  };
}

function target(
  action: ProgressionAction,
  range: RepRange,
  sets: number,
  weight: number | null,
  reps: number,
  ruleIds: string[],
  sourceWorkoutIds: string[],
  confidence: NextTarget["confidence"],
  explain: Omit<ProgressionExplain, "rule_set_version" | "source_workout_ids">,
): NextTarget {
  return {
    sets,
    reps,
    weight_kg: weight,
    action,
    rule_ids: ruleIds,
    confidence,
    blocked_reason: null,
    explain: {
      rule_set_version: RULE_SET_VERSION,
      source_workout_ids: sourceWorkoutIds,
      ...explain,
    },
  };
}

function effortRuleId(rir: number, targetRir: number): string {
  if (rir >= targetRir + 1) return "M-EFF-01";
  if (rir >= targetRir) return "M-EFF-02";
  if (rir >= targetRir - 1) return "M-EFF-03";
  return "M-EFF-04";
}

/**
 * Deterministic next-session target. Coach may only present this object —
 * it never writes the completion ledger.
 */
export function nextTarget(input: {
  current: Exposure;
  previous?: Exposure | null;
  defaultSets?: number;
}): NextTarget {
  const { current } = input;
  const identity = current.identity;
  const range = current.plannedRange ?? parseRepRange(current.plannedReps);
  const views = workingViews(current.sets);
  const setCount = Math.max(
    views.length,
    current.plannedSets ?? input.defaultSets ?? 3,
  );
  const source = [current.workoutId];
  const targetRir = current.targetRir ?? DEFAULT_TARGET_RIR;

  if (identity.pending_resolution) {
    return blocked("pending_resolution", range ?? ABSENT_RANGE, setCount, source, {
      rationale_code: "K-2",
      trigger_metric: "pending_resolution",
    });
  }
  if (identity.conflict_unknown) {
    return blocked("conflict_unknown", range ?? ABSENT_RANGE, setCount, source, {
      rationale_code: "K-3",
      trigger_metric: "conflict_unknown",
    });
  }
  if (identity.laterality === "unknown") {
    // K-3 / conflict_unknown: laterality is unknown. Do not emit K-2
    // `pending_resolution` (that code is reserved for a true pending
    // identity resolution, not an unknown/conflict classification).
    return blocked("conflict_unknown", range ?? ABSENT_RANGE, setCount, source, {
      rationale_code: "K-3",
      trigger_metric: "laterality_unknown",
    });
  }
  if (identity.load_convention === "unknown") {
    return blocked("unknown_load_convention", range ?? ABSENT_RANGE, setCount, source, {
      trigger_metric: "load_convention",
    });
  }
  if (range == null) {
    return blocked("missing_planned_range", ABSENT_RANGE, setCount, source, {
      trigger_metric: "planned_range",
      rationale_code: "M-BLOCK-RANGE",
    });
  }
  if (views.length === 0) {
    return blocked("insufficient_working_sets", range, setCount, source, {
      trigger_metric: "working_set_count",
      recommended_delta: null,
    });
  }

  const timed = identity.exercise_class === "timed";
  if (!timed && views.some((set) => set.reps == null)) {
    return blocked("insufficient_working_sets", range, setCount, source, {
      trigger_metric: "missing_reps",
      rationale_code: "missing_reps",
    });
  }

  const rir = hardestRir(current.sets);
  if (!timed && rir == null) {
    return blocked("insufficient_working_sets", range, setCount, source, {
      trigger_metric: "missing_rir",
      rationale_code: "M-EFF-06",
    });
  }

  const reps = views.map((set) => set.reps).filter((n): n is number => n != null);
  const allMax = reps.length > 0 && reps.every((n) => n >= range.max);
  const allMin = reps.length > 0 && reps.every((n) => n >= range.min);
  const anyBelow = reps.some((n) => n < range.min);
  const best = reps.length > 0 ? Math.max(...reps) : 0;
  const effortRule = rir == null ? "M-EFF-06" : effortRuleId(rir, targetRir);
  const confidence: NextTarget["confidence"] = "high";
  const canAccelerate = rir != null && rir >= targetRir + 1;
  const holdHard = rir != null && rir < targetRir - 1;
  const smallStep = rir != null && rir >= targetRir - 1 && rir < targetRir;

  const prevBelow =
    input.previous != null &&
    workingViews(input.previous.sets).some((set) => set.reps != null && set.reps < range.min);
  const prevHard =
    input.previous != null &&
    (hardestRir(input.previous.sets) ?? 99) < targetRir - 1 &&
    workingViews(input.previous.sets).every(
      (set) => set.reps != null && set.reps >= range.max,
    );

  const load = sameLoad(views);
  const uc = unknownSideCount(current.sets);
  const blockUnilateralProgression =
    identity.laterality === "unilateral" && uc > 0;
  // M-PROG-05a: Uc > 0 blocks every unilateral branch, including hold.
  if (blockUnilateralProgression) {
    return blocked("unequal_exposure", range, setCount, source, {
      trigger_metric: `sides:${JSON.stringify(countSides(current.sets))}`,
      rationale_code: "M-PROG-05a",
    });
  }

  if (anyBelow) {
    const flags = prevBelow ? ["stall"] : [];
    return target(
      "hold",
      range,
      setCount,
      load,
      range.min,
      prevBelow ? ["M-PROG-03", "M-STALL-01"] : ["M-PROG-03"],
      source,
      confidence,
      {
        trigger_metric: `reps_below_min:${Math.min(...reps)}`,
        recommended_delta: flags.includes("stall") ? "sets-1" : "hold",
        rationale_code: flags.includes("stall") ? "M-STALL-01" : "M-PROG-03",
      },
    );
  }

  if (allMax && load != null) {
    if (holdHard) {
      return target(
        "hold",
        range,
        setCount,
        load,
        range.max,
        ["M-PROG-01", "M-EFF-04", ...(prevHard ? ["M-STALL-01"] : [])],
        source,
        confidence,
        {
          trigger_metric: `rir:${rir}`,
          recommended_delta: prevHard ? "fatigue_flag" : "hold",
          rationale_code: "M-EFF-04",
        },
      );
    }
    if (
      identity.laterality === "unilateral" &&
      !bothSidesClearedTop({
        sets: current.sets,
        laterality: identity.laterality,
        rangeMax: range.max,
        targetRir,
      })
    ) {
      return blocked("unequal_exposure", range, setCount, source, {
        trigger_metric: `sides:${JSON.stringify(countSides(current.sets))}`,
        rationale_code: "M-PROG-05",
      });
    }
    if (identity.exercise_class === "bodyweight" || identity.exercise_class === "timed") {
      const nextReps = Math.min(range.max + 3, best + (canAccelerate ? 2 : 1));
      return target(
        "build_reps",
        range,
        setCount,
        load,
        nextReps,
        ["M-PROG-01", effortRule],
        source,
        confidence,
        {
          trigger_metric: `reps:${best}`,
          recommended_delta: `reps+${nextReps - best}`,
          rationale_code: "M-PROG-01",
        },
      );
    }
    const { step, large_relative_step } = loadIncrement(identity, load);
    let delta = step;
    if (smallStep) {
      delta = identity.exercise_class === "compound_lower" ? Math.max(step / 2, 2.5) : 0;
    }
    if (delta <= 0) {
      return target(
        "hold",
        range,
        setCount,
        load,
        range.max,
        ["M-PROG-01", "M-EFF-03"],
        source,
        confidence,
        {
          trigger_metric: `rir:${rir}`,
          recommended_delta: "hold",
          rationale_code: "M-EFF-03",
        },
      );
    }
    const nextLoad = roundStep(load + delta);
    return target(
      "increase_load",
      range,
      setCount,
      nextLoad,
      range.min,
      ["M-PROG-01", effortRule],
      source,
      confidence,
      {
        trigger_metric: `top_out:${range.max}@${load}`,
        recommended_delta: `load+${roundStep(delta)}${large_relative_step ? "(large_relative_step)" : ""}`,
        rationale_code: "M-PROG-01",
      },
    );
  }

  if (allMin) {
    const bump = canAccelerate ? 2 : 1;
    const nextReps = Math.min(range.max, best + bump);
    return target(
      "build_reps",
      range,
      setCount,
      load,
      nextReps,
      ["M-PROG-02", effortRule],
      source,
      confidence,
      {
        trigger_metric: `best_reps:${best}`,
        recommended_delta: `reps+${nextReps - best}`,
        rationale_code: "M-PROG-02",
      },
    );
  }

  return target(
    "hold",
    range,
    setCount,
    load,
    range.min,
    ["M-PROG-02", effortRule],
    source,
    confidence,
    {
      trigger_metric: "mixed_reps",
      recommended_delta: "hold",
      rationale_code: "M-PROG-02",
    },
  );
}

export function lastExposures(
  exposures: readonly Exposure[],
): { current: Exposure; previous: Exposure | null } | null {
  if (exposures.length === 0) return null;
  const sorted = [...exposures].sort((a, b) =>
    a.localDate === b.localDate
      ? a.workoutId.localeCompare(b.workoutId)
      : a.localDate.localeCompare(b.localDate),
  );
  const current = sorted[sorted.length - 1]!;
  const previous = sorted.length > 1 ? sorted[sorted.length - 2]! : null;
  return { current, previous };
}
