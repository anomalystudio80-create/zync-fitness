/**
 * Exclusive hit-testing for kit body map.
 * Paths live in the original 1536×1024 full canvas (front left / back right).
 * We scale into the displayed art box and resolve by KIT_HIT_PRIORITY so
 * nested muscles (adductors over quads, calves over hamstrings) win taps.
 */
import type { AnatomyFacing } from "@/components/avatar/anatomySvg";
import {
  KIT_HIT_PATHS,
  KIT_ART,
  kitContentOffset,
  type KitHitGroup,
} from "@/components/avatar/kit/assets";
import {
  KIT_HIT_PRIORITY,
  KIT_TO_APP,
  type KitGroup,
} from "@/components/avatar/kit/mapping";
import type { BodyModelChoice } from "@/lib/bodyMap";
import type { MuscleGroup } from "@/lib/muscles";

type Pt = { x: number; y: number };

function parsePath(d: string): Pt[] {
  const tokens = d.match(/[A-Za-z]|[-+]?\d*\.?\d+(?:e[-+]?\d+)?/g) ?? [];
  const pts: Pt[] = [];
  let i = 0;
  let cx = 0;
  let cy = 0;
  let start: Pt | null = null;
  const read = () => {
    const v = parseFloat(tokens[i++] ?? "0");
    return Number.isFinite(v) ? v : 0;
  };
  while (i < tokens.length) {
    const cmd = tokens[i++];
    if (!cmd) break;
    const c = cmd.length === 1 ? cmd : cmd[0]!;
    if (c === "M" || c === "m") {
      const rel = c === "m";
      cx = (rel ? cx : 0) + read();
      cy = (rel ? cy : 0) + read();
      start = { x: cx, y: cy };
      pts.push({ x: cx, y: cy });
      while (i < tokens.length && !/^[A-Za-z]$/.test(tokens[i]!)) {
        cx = (rel ? cx : 0) + read();
        cy = (rel ? cy : 0) + read();
        pts.push({ x: cx, y: cy });
      }
    } else if (c === "L" || c === "l") {
      const rel = c === "l";
      while (i < tokens.length && !/^[A-Za-z]$/.test(tokens[i]!)) {
        cx = (rel ? cx : 0) + read();
        cy = (rel ? cy : 0) + read();
        pts.push({ x: cx, y: cy });
      }
    } else if (c === "Q" || c === "q") {
      const rel = c === "q";
      while (i < tokens.length && !/^[A-Za-z]$/.test(tokens[i]!)) {
        const x1 = (rel ? cx : 0) + read();
        const y1 = (rel ? cy : 0) + read();
        const x = (rel ? cx : 0) + read();
        const y = (rel ? cy : 0) + read();
        const x0 = cx;
        const y0 = cy;
        for (let s = 1; s <= 6; s++) {
          const t = s / 6;
          const u = 1 - t;
          pts.push({
            x: u * u * x0 + 2 * u * t * x1 + t * t * x,
            y: u * u * y0 + 2 * u * t * y1 + t * t * y,
          });
        }
        cx = x;
        cy = y;
      }
    } else if (c === "Z" || c === "z") {
      if (start) pts.push({ ...start });
    } else {
      if (i < tokens.length && !/^[A-Za-z]$/.test(tokens[i]!)) read();
      if (i < tokens.length && !/^[A-Za-z]$/.test(tokens[i]!)) read();
    }
  }
  return pts;
}

function pointInPoly(x: number, y: number, poly: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i]!.x;
    const yi = poly[i]!.y;
    const xj = poly[j]!.x;
    const yj = poly[j]!.y;
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/** Distance from point to polygon edge (approx via vertices + segments). */
function distToPoly(x: number, y: number, poly: Pt[]): number {
  if (pointInPoly(x, y, poly)) return 0;
  let min = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    const vx = b.x - a.x;
    const vy = b.y - a.y;
    const len2 = vx * vx + vy * vy || 1;
    const t = Math.max(0, Math.min(1, ((x - a.x) * vx + (y - a.y) * vy) / len2));
    const px = a.x + t * vx;
    const py = a.y + t * vy;
    const d = (px - x) ** 2 + (py - y) ** 2;
    if (d < min) min = d;
  }
  return Math.sqrt(min);
}

type Compiled = { group: KitGroup; polys: Pt[][]; pad: number };

const cache = new Map<string, Compiled[]>();

function compile(sex: BodyModelChoice, facing: AnatomyFacing): Compiled[] {
  const key = `${sex}:${facing}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const groups = KIT_HIT_PATHS[sex] ?? [];
  const scaleX = KIT_ART.width / KIT_ART.sourceWidth;
  const scaleY = KIT_ART.height / KIT_ART.sourceHeight;
  const xOffset = facing === "back" ? KIT_ART.sourceWidth : 0;

  const offset = kitContentOffset(sex, facing);
  const byGroup = new Map<KitGroup, Pt[][]>();
  for (const entry of groups as KitHitGroup[]) {
    if (entry.view !== facing) continue;
    const polys = entry.paths.map((d) =>
      parsePath(d).map((p) => ({
        // Match rendered content centering (kitContentOffset).
        x: (p.x - xOffset) * scaleX + offset.dx,
        y: p.y * scaleY + offset.dy,
      })),
    );
    byGroup.set(entry.group, [...(byGroup.get(entry.group) ?? []), ...polys]);
  }

  const compiled: Compiled[] = [];
  for (const group of KIT_HIT_PRIORITY) {
    const polys = byGroup.get(group);
    if (!polys?.length) continue;
    // ~22px pad in 640-wide art ≈ 44pt at 2x display — invisible hitSlop only.
    compiled.push({ group, polys, pad: 22 });
  }
  cache.set(key, compiled);
  return compiled;
}

function insideGroup(entry: Compiled, x: number, y: number): boolean {
  for (const poly of entry.polys) {
    if (poly.length >= 3 && pointInPoly(x, y, poly)) return true;
  }
  return false;
}

/**
 * Resolve a tap in art-local coordinates (0…KIT_ART).
 * Exact hits use exclusive priority (smaller nested muscles first).
 * Padded ~44pt hits only apply in gaps outside every neighbour's shape,
 * so invisible slop never steals a visible neighbour pixel.
 */
export function hitKitMuscle(
  sex: BodyModelChoice,
  facing: AnatomyFacing,
  x: number,
  y: number,
): MuscleGroup | null {
  const compiled = compile(sex, facing);

  for (const entry of compiled) {
    if (insideGroup(entry, x, y)) return KIT_TO_APP[entry.group];
  }

  for (const entry of compiled) {
    for (const poly of entry.polys) {
      if (poly.length < 3) continue;
      if (distToPoly(x, y, poly) <= entry.pad) {
        return KIT_TO_APP[entry.group];
      }
    }
  }
  return null;
}

/**
 * True when raw path interiors share samples (before priority).
 * After exclusive priority they must not both claim the same tap.
 */
export function kitPolygonsOverlap(
  sex: BodyModelChoice,
  facing: AnatomyFacing,
  a: KitGroup,
  b: KitGroup,
  samples = 40,
): boolean {
  const compiled = compile(sex, facing);
  const pa = compiled.find((c) => c.group === a)?.polys ?? [];
  const pb = compiled.find((c) => c.group === b)?.polys ?? [];
  for (const poly of pa) {
    for (let i = 0; i < samples; i++) {
      const p = poly[Math.floor((i / samples) * poly.length)]!;
      // Nudge toward centroid so edge vertices don't false-positive.
      let cx = 0;
      let cy = 0;
      for (const q of poly) {
        cx += q.x;
        cy += q.y;
      }
      cx /= poly.length;
      cy /= poly.length;
      const x = p.x * 0.85 + cx * 0.15;
      const y = p.y * 0.85 + cy * 0.15;
      for (const other of pb) {
        if (pointInPoly(x, y, other)) return true;
      }
    }
  }
  return false;
}

/** Centroid of the first path for a kit group (art space) — for tests. */
export function kitGroupSamplePoint(
  sex: BodyModelChoice,
  facing: AnatomyFacing,
  group: KitGroup,
): Pt | null {
  const compiled = compile(sex, facing);
  const entry = compiled.find((c) => c.group === group);
  const poly = entry?.polys[0];
  if (!poly?.length) return null;
  let cx = 0;
  let cy = 0;
  for (const p of poly) {
    cx += p.x;
    cy += p.y;
  }
  return { x: cx / poly.length, y: cy / poly.length };
}

/** Which kit group wins an exclusive tap at art-local (x,y). */
export function hitKitGroup(
  sex: BodyModelChoice,
  facing: AnatomyFacing,
  x: number,
  y: number,
): KitGroup | null {
  const compiled = compile(sex, facing);
  for (const entry of compiled) {
    if (insideGroup(entry, x, y)) return entry.group;
  }
  for (const entry of compiled) {
    for (const poly of entry.polys) {
      if (poly.length < 3) continue;
      if (distToPoly(x, y, poly) <= entry.pad) return entry.group;
    }
  }
  return null;
}
