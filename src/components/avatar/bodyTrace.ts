import type { AnatomyTrace, TraceGradient, TraceKind } from "@/components/avatar/traces/types";
import { graphiteFor } from "@/lib/heat";
import { MUSCLE_GROUPS, type MuscleGroup } from "@/lib/muscles";

export type FacePath = { d: string; fill: string; kind: TraceKind; muscle?: MuscleGroup };

export type MuscleLayer = { muscle: MuscleGroup; paths: FacePath[] };

export type PreparedFace = {
  viewBox: string;
  box: { x: number; y: number; width: number; height: number };
  /** Every traced path in draw order, re-tinted to graphite. */
  base: FacePath[];
  /** The muscle bodies grouped per id (12 groups max, not ~150 paths). */
  muscles: MuscleLayer[];
};

export type PreparedTrace = {
  gradients: TraceGradient[];
  front: PreparedFace;
  back: PreparedFace;
};

const cache = new WeakMap<AnatomyTrace, PreparedTrace>();

/** Re-tints and groups a sex-specific trace once; cached per trace object. */
export function prepareTrace(trace: AnatomyTrace): PreparedTrace {
  const hit = cache.get(trace);
  if (hit) return hit;
  const prepared: PreparedTrace = {
    gradients: trace.gradients.map((gradient) => ({
      ...gradient,
      stops: gradient.stops.map((stop) => ({ ...stop, color: graphiteFor(stop.color) })),
    })),
    front: prepareFace(trace.front, trace.viewBoxFront),
    back: prepareFace(trace.back, trace.viewBoxBack),
  };
  cache.set(trace, prepared);
  return prepared;
}

function prepareFace(paths: AnatomyTrace["front"], viewBox: string): PreparedFace {
  const base = paths.map((path) => ({
    d: path.d,
    kind: path.kind,
    muscle: path.muscle,
    fill: path.fill.startsWith("url(") ? path.fill : graphiteFor(path.fill),
  }));
  return { ...paddedViewBox(viewBox), base, muscles: groupMuscles(base) };
}

export function groupMuscles(paths: readonly FacePath[]): MuscleLayer[] {
  const byMuscle = new Map<MuscleGroup, FacePath[]>();
  for (const path of paths) {
    if (path.kind !== "body" || !path.muscle) continue;
    const list = byMuscle.get(path.muscle) ?? [];
    list.push(path);
    byMuscle.set(path.muscle, list);
  }
  return MUSCLE_GROUPS.filter((muscle) => byMuscle.has(muscle)).map((muscle) => ({
    muscle,
    paths: byMuscle.get(muscle) ?? [],
  }));
}

/** Room around the figure for the selection glow and the floor shadow. */
export function paddedViewBox(viewBox: string): Pick<PreparedFace, "viewBox" | "box"> {
  const [x = 0, y = 0, width = 100, height = 100] = viewBox.trim().split(/\s+/).map(Number);
  const padX = width * 0.06;
  const padTop = height * 0.02;
  const padBottom = height * 0.05;
  const box = {
    x: x - padX,
    y: y - padTop,
    width: width + padX * 2,
    height: height + padTop + padBottom,
  };
  return {
    box,
    viewBox: [box.x, box.y, box.width, box.height].map((n) => Number(n.toFixed(2))).join(" "),
  };
}

/** Prefixes trace gradient ids so several body maps can share one document (web). */
export function resolveFill(fill: string, prefix: string): string {
  if (fill.startsWith("url(#") && fill.endsWith(")")) {
    return `url(#${prefix}${fill.slice(5, -1)})`;
  }
  return fill;
}
