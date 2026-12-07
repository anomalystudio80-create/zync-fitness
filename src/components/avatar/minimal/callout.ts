import { viewId, viewZones, type MinimalZone } from "@/components/avatar/minimal/assets";
import type { MuscleGroup } from "@/lib/muscles";

/** Logical canvas for the 9:16 minimal figure (matches @2x pixels). */
export const MINIMAL_BOX: { x: number; y: number; width: number; height: number } = {
  x: 0,
  y: 0,
  width: 720,
  height: 1280,
};

export type MinimalCalloutAnchor = { x: number; y: number; right: number };

/**
 * Callout tip on the viewer's-right centroid of the selected muscles.
 * Coordinates are in MINIMAL_BOX units.
 */
export function minimalCalloutAnchor(
  model: "male" | "female",
  facing: "front" | "back",
  muscles: readonly MuscleGroup[],
): MinimalCalloutAnchor | null {
  const zones = viewZones(viewId(model, facing));
  let best: { x: number; y: number; coverage: number } | null = null;
  let rightEdge = 0;
  for (const muscle of muscles) {
    const zone = zones[muscle] as MinimalZone | undefined;
    if (!zone?.visible) continue;
    const tip = zone.centroidImageRight ?? zone.centroid;
    if (!tip) continue;
    const coverage = zone.coverage ?? 0;
    if (!best || coverage > best.coverage) {
      best = { x: tip[0] * MINIMAL_BOX.width, y: tip[1] * MINIMAL_BOX.height, coverage };
    }
    if (zone.bbox) rightEdge = Math.max(rightEdge, zone.bbox[2] * MINIMAL_BOX.width);
    else rightEdge = Math.max(rightEdge, tip[0] * MINIMAL_BOX.width);
  }
  if (!best) return null;
  return { x: best.x, y: best.y, right: Math.max(rightEdge, best.x) };
}

/** Horizontal span of the figure from visible zone bboxes (fallback: 20%–80%). */
export function minimalBodySpan(
  model: "male" | "female",
  facing: "front" | "back",
): { left: number; right: number } {
  const zones = viewZones(viewId(model, facing));
  let left = MINIMAL_BOX.width;
  let right = 0;
  for (const zone of Object.values(zones)) {
    if (!zone.visible || !zone.bbox) continue;
    left = Math.min(left, zone.bbox[0] * MINIMAL_BOX.width);
    right = Math.max(right, zone.bbox[2] * MINIMAL_BOX.width);
  }
  if (!(right > left)) return { left: MINIMAL_BOX.width * 0.22, right: MINIMAL_BOX.width * 0.78 };
  return { left, right };
}
