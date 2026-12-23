/**
 * Small vector toolkit for the hand-authored body art: outlines are written as
 * a handful of anchor points and smoothed here, so the rig stays readable and
 * left/right halves are exact mirrors.
 */

/** [x, y] anchor. A third value of 1 marks a sharp corner. */
export type Anchor = readonly [number, number] | readonly [number, number, 0 | 1];
export type Pt = readonly [number, number];

type Segment = { p1: Pt; c1: Pt; c2: Pt; p2: Pt };

const HANDLE = 0.34;

function sub(a: Pt, b: Pt): Pt {
  return [a[0] - b[0], a[1] - b[1]];
}

function len(a: Pt): number {
  return Math.hypot(a[0], a[1]);
}

function isCorner(anchor: Anchor): boolean {
  return anchor[2] === 1;
}

/**
 * Catmull-Rom style smoothing: the tangent at an anchor follows its two
 * neighbours, the handle length follows the segment's own chord, so unevenly
 * spaced anchors never overshoot. Corners get straight handles.
 */
function segments(anchors: readonly Anchor[], closed: boolean): Segment[] {
  const n = anchors.length;
  const out: Segment[] = [];
  const at = (i: number): Anchor => {
    if (closed) return anchors[((i % n) + n) % n] as Anchor;
    return anchors[Math.min(n - 1, Math.max(0, i))] as Anchor;
  };
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i += 1) {
    const a0 = at(i - 1);
    const a1 = at(i);
    const a2 = at(i + 1);
    const a3 = at(i + 2);
    const p1: Pt = [a1[0], a1[1]];
    const p2: Pt = [a2[0], a2[1]];
    const chord = len(sub(p2, p1));
    const handle = (from: Anchor, to: Anchor, sharp: boolean): Pt => {
      if (sharp) return [(p2[0] - p1[0]) * HANDLE, (p2[1] - p1[1]) * HANDLE];
      const dir = sub([to[0], to[1]], [from[0], from[1]]);
      const size = len(dir) || 1;
      return [(dir[0] / size) * chord * HANDLE, (dir[1] / size) * chord * HANDLE];
    };
    const openStart = !closed && i === 0;
    const openEnd = !closed && i === last - 1;
    const h1 = handle(a0, a2, isCorner(a1) || openStart);
    const h2 = handle(a1, a3, isCorner(a2) || openEnd);
    out.push({
      p1,
      c1: [p1[0] + h1[0], p1[1] + h1[1]],
      c2: [p2[0] - h2[0], p2[1] - h2[1]],
      p2,
    });
  }
  return out;
}

export function fmt(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Object.is(rounded, -0) ? "0" : String(rounded);
}

function pathFrom(segs: readonly Segment[], closed: boolean): string {
  const first = segs[0];
  if (!first) return "";
  let d = `M${fmt(first.p1[0])} ${fmt(first.p1[1])}`;
  for (const seg of segs) {
    d += `C${fmt(seg.c1[0])} ${fmt(seg.c1[1])} ${fmt(seg.c2[0])} ${fmt(seg.c2[1])} ${fmt(seg.p2[0])} ${fmt(seg.p2[1])}`;
  }
  return closed ? `${d}Z` : d;
}

function flattenSegments(segs: readonly Segment[], steps: number): Pt[] {
  const points: Pt[] = [];
  for (const seg of segs) {
    for (let i = 0; i < steps; i += 1) {
      const t = i / steps;
      const mt = 1 - t;
      const a = mt * mt * mt;
      const b = 3 * mt * mt * t;
      const c = 3 * mt * t * t;
      const e = t * t * t;
      points.push([
        a * seg.p1[0] + b * seg.c1[0] + c * seg.c2[0] + e * seg.p2[0],
        a * seg.p1[1] + b * seg.c1[1] + c * seg.c2[1] + e * seg.p2[1],
      ]);
    }
  }
  return points;
}

/** Smooth closed outline through the anchors: SVG path plus its polygon. */
export function closedShape(anchors: readonly Anchor[], steps = 8): { d: string; polygon: Pt[] } {
  const segs = segments(anchors, true);
  return { d: pathFrom(segs, true), polygon: flattenSegments(segs, steps) };
}

/** Smooth open stroke through the anchors (anatomy detail lines). */
export function openStroke(anchors: readonly Anchor[]): string {
  return pathFrom(segments(anchors, false), false);
}

export function mirrorAnchors(anchors: readonly Anchor[], axis: number): Anchor[] {
  return anchors
    .map((anchor): Anchor => (anchor[2] === 1 ? [2 * axis - anchor[0], anchor[1], 1] : [2 * axis - anchor[0], anchor[1]]))
    .reverse();
}

export function pointInPolygon(point: Pt, polygon: readonly Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const a = polygon[i] as Pt;
    const b = polygon[j] as Pt;
    if (a[1] > point[1] !== b[1] > point[1]) {
      const x = ((b[0] - a[0]) * (point[1] - a[1])) / (b[1] - a[1]) + a[0];
      if (point[0] < x) inside = !inside;
    }
  }
  return inside;
}

export function distanceToPolygon(point: Pt, polygon: readonly Pt[]): number {
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const a = polygon[i] as Pt;
    const b = polygon[j] as Pt;
    const abx = b[0] - a[0];
    const aby = b[1] - a[1];
    const span = abx * abx + aby * aby;
    const t = span === 0 ? 0 : Math.min(1, Math.max(0, ((point[0] - a[0]) * abx + (point[1] - a[1]) * aby) / span));
    best = Math.min(best, Math.hypot(point[0] - (a[0] + abx * t), point[1] - (a[1] + aby * t)));
  }
  return best;
}

export function polygonArea(polygon: readonly Pt[]): number {
  let twice = 0;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const a = polygon[j] as Pt;
    const b = polygon[i] as Pt;
    twice += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(twice) / 2;
}

export function polygonBounds(polygon: readonly Pt[]): { minX: number; minY: number; maxX: number; maxY: number } {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const [x, y] of polygon) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  return { minX, minY, maxX, maxY };
}

/**
 * Where a callout should point: the area centroid when it sits well inside the
 * shape, otherwise the most interior point on a coarse grid (curved muscles).
 */
export function anchorPoint(polygon: readonly Pt[]): Pt {
  let twice = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const a = polygon[j] as Pt;
    const b = polygon[i] as Pt;
    const cross = a[0] * b[1] - b[0] * a[1];
    twice += cross;
    cx += (a[0] + b[0]) * cross;
    cy += (a[1] + b[1]) * cross;
  }
  const centroid: Pt = twice === 0 ? (polygon[0] as Pt) : [cx / (3 * twice), cy / (3 * twice)];
  if (pointInPolygon(centroid, polygon) && distanceToPolygon(centroid, polygon) >= 2) return centroid;

  const { minX, minY, maxX, maxY } = polygonBounds(polygon);
  let best = centroid;
  let bestDistance = -1;
  const stepX = (maxX - minX) / 14;
  const stepY = (maxY - minY) / 14;
  for (let ix = 1; ix < 14; ix += 1) {
    for (let iy = 1; iy < 14; iy += 1) {
      const candidate: Pt = [minX + stepX * ix, minY + stepY * iy];
      if (!pointInPolygon(candidate, polygon)) continue;
      const distance = distanceToPolygon(candidate, polygon);
      if (distance > bestDistance) {
        bestDistance = distance;
        best = candidate;
      }
    }
  }
  return best;
}

/** Parts of the segment a→b that lie inside the polygon, at least `inset` from its edge. */
export function clipSegment(a: Pt, b: Pt, polygon: readonly Pt[], inset: number, minLength: number): [Pt, Pt][] {
  const total = len(sub(b, a));
  if (total === 0) return [];
  const steps = Math.max(2, Math.ceil(total / 1.25));
  const runs: [Pt, Pt][] = [];
  let start: Pt | null = null;
  let previous: Pt | null = null;
  const close = () => {
    if (start && previous && len(sub(previous, start)) >= minLength) runs.push([start, previous]);
    start = null;
  };
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const point: Pt = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    const ok = pointInPolygon(point, polygon) && distanceToPolygon(point, polygon) >= inset;
    if (ok) {
      if (!start) start = point;
      previous = point;
    } else {
      close();
    }
  }
  close();
  return runs;
}

export type FiberSpec =
  /** Parallel striations at `angle` degrees (0 = horizontal, 90 = vertical). */
  | { angle: number; gap?: number }
  /** Striations fanning out of a tendon at `fan` (a point outside or on the edge). */
  | { fan: Pt; gap?: number };

const FIBER_GAP = 6;
const FIBER_INSET = 2.6;
const FIBER_MIN = 5;

/** Fiber striations for one muscle, already clipped inside its outline. */
export function fiberSegments(polygon: readonly Pt[], spec: FiberSpec): [Pt, Pt][] {
  const lines = fibersWith(polygon, spec, FIBER_INSET, 0.5);
  if (lines.length > 0) return lines;
  // A sliver too thin for the usual inset still gets a line down its middle.
  return fibersWith(polygon, spec, FIBER_INSET / 2, 0);
}

function fibersWith(polygon: readonly Pt[], spec: FiberSpec, inset: number, phase: number): [Pt, Pt][] {
  const { minX, minY, maxX, maxY } = polygonBounds(polygon);
  const gap = spec.gap ?? FIBER_GAP;
  const out: [Pt, Pt][] = [];

  if ("fan" in spec) {
    const origin = spec.fan;
    let far = 0;
    let lo = Number.POSITIVE_INFINITY;
    let hi = Number.NEGATIVE_INFINITY;
    const reference = Math.atan2((minY + maxY) / 2 - origin[1], (minX + maxX) / 2 - origin[0]);
    for (const point of polygon) {
      far = Math.max(far, len(sub(point, origin)));
      let delta = Math.atan2(point[1] - origin[1], point[0] - origin[0]) - reference;
      while (delta > Math.PI) delta -= 2 * Math.PI;
      while (delta < -Math.PI) delta += 2 * Math.PI;
      lo = Math.min(lo, delta);
      hi = Math.max(hi, delta);
    }
    const step = gap / Math.max(1, far * 0.7);
    const count = Math.max(1, Math.floor((hi - lo) / step));
    const start = lo + (hi - lo - count * step) / 2 + step / 2;
    for (let i = 0; i < count; i += 1) {
      const angle = reference + start + i * step;
      const end: Pt = [origin[0] + Math.cos(angle) * (far + 2), origin[1] + Math.sin(angle) * (far + 2)];
      out.push(...clipSegment(origin, end, polygon, inset, FIBER_MIN));
    }
    return out;
  }

  const radians = (spec.angle * Math.PI) / 180;
  const dir: Pt = [Math.cos(radians), Math.sin(radians)];
  const normal: Pt = [-dir[1], dir[0]];
  const center: Pt = [(minX + maxX) / 2, (minY + maxY) / 2];
  const reach = Math.hypot(maxX - minX, maxY - minY) / 2 + 2;
  const lines = Math.floor(reach / gap);
  for (let i = -lines; i <= lines; i += 1) {
    const offset = (i + phase) * gap;
    const mid: Pt = [center[0] + normal[0] * offset, center[1] + normal[1] * offset];
    out.push(
      ...clipSegment(
        [mid[0] - dir[0] * reach, mid[1] - dir[1] * reach],
        [mid[0] + dir[0] * reach, mid[1] + dir[1] * reach],
        polygon,
        inset,
        FIBER_MIN,
      ),
    );
  }
  return out;
}

export function segmentsToPath(lines: readonly [Pt, Pt][]): string {
  return lines.map(([a, b]) => `M${fmt(a[0])} ${fmt(a[1])}L${fmt(b[0])} ${fmt(b[1])}`).join("");
}
