/**
 * Kit callout anchors + framing in KIT_ART (640×853) space — not the minimal
 * 720×1280 layout. Centroids come from exclusive mask PNGs.
 */
import { KIT_ART, kitContentOffset } from "@/components/avatar/kit/assets";
import { APP_TO_KIT, type KitGroup } from "@/components/avatar/kit/mapping";
import { CALLOUT, type CalloutLayout, type BodyModelChoice } from "@/lib/bodyMap";
import type { AnatomyFacing } from "@/components/avatar/anatomySvg";
import type { MuscleGroup } from "@/lib/muscles";

import calloutAnchorsJson from "../../../../assets/body-map/kit/calloutAnchors.json";

export type KitAnchorZone = {
  centroid: [number, number];
  centroidImageRight: [number, number];
  bbox: [number, number, number, number];
  coverage: number;
};

type AnchorTable = Record<
  BodyModelChoice,
  Record<AnatomyFacing, Partial<Record<KitGroup, KitAnchorZone>>>
>;

const ANCHORS = calloutAnchorsJson as AnchorTable;

export type KitCalloutAnchor = { x: number; y: number; right: number };

function zonesFor(model: BodyModelChoice, facing: AnatomyFacing) {
  return ANCHORS[model]?.[facing] ?? {};
}

/**
 * Tip on the viewer's-right of the selected app muscles, in KIT_ART pixels
 * (after content-centering offset so it matches the rendered figure).
 */
export function kitCalloutAnchor(
  model: BodyModelChoice,
  facing: AnatomyFacing,
  muscles: readonly MuscleGroup[],
): KitCalloutAnchor | null {
  const zones = zonesFor(model, facing);
  const offset = kitContentOffset(model, facing);
  let best: { x: number; y: number; coverage: number } | null = null;
  let rightEdge = 0;

  for (const muscle of muscles) {
    const groups = APP_TO_KIT[muscle] ?? [];
    for (const group of groups) {
      const zone = zones[group];
      if (!zone) continue;
      const tip = zone.centroidImageRight ?? zone.centroid;
      const coverage = zone.coverage ?? 0;
      const x = tip[0] * KIT_ART.width + offset.dx;
      const y = tip[1] * KIT_ART.height + offset.dy;
      if (!best || coverage > best.coverage) {
        best = { x, y, coverage };
      }
      const bboxRight = zone.bbox[2] * KIT_ART.width + offset.dx;
      rightEdge = Math.max(rightEdge, bboxRight, x);
    }
  }

  if (!best) return null;
  return { x: best.x, y: best.y, right: Math.max(rightEdge, best.x) };
}

/** Horizontal span of the figure from kit mask bboxes (offset applied). */
export function kitBodySpan(
  model: BodyModelChoice,
  facing: AnatomyFacing,
): { left: number; right: number } {
  const zones = zonesFor(model, facing);
  const offset = kitContentOffset(model, facing);
  let left = KIT_ART.width as number;
  let right = 0;
  for (const zone of Object.values(zones)) {
    if (!zone?.bbox) continue;
    left = Math.min(left, zone.bbox[0] * KIT_ART.width + offset.dx);
    right = Math.max(right, zone.bbox[2] * KIT_ART.width + offset.dx);
  }
  if (!(right > left)) {
    return { left: KIT_ART.width * 0.22, right: KIT_ART.width * 0.78 };
  }
  return { left, right };
}

/**
 * Callout placement using the same letterbox framing as useKitBodyMap / artBoxFor.
 */
export function framedKitCalloutLayout({
  stageWidth,
  stageHeight,
  model,
  facing,
  anchor,
}: {
  stageWidth: number;
  stageHeight: number;
  model: BodyModelChoice;
  facing: AnatomyFacing;
  anchor: { x: number; y: number };
}): CalloutLayout | null {
  if (!(stageWidth > 0) || !(stageHeight > 0)) return null;
  const scale = Math.min(stageWidth / KIT_ART.width, stageHeight / KIT_ART.height);
  const artWidth = KIT_ART.width * scale;
  const artHeight = KIT_ART.height * scale;
  const artX = (stageWidth - artWidth) / 2;
  const artY = (stageHeight - artHeight) / 2;
  const span = kitBodySpan(model, facing);
  const toX = (x: number) => artX + x * scale;
  const toY = (y: number) => artY + y * scale;
  const cardLeft = stageWidth - CALLOUT.margin - CALLOUT.width;
  const room = Math.max(0, toX(span.left) - 4);
  const shift = Math.min(room, Math.max(0, toX(span.right) + CALLOUT.gap - cardLeft));
  const dotY = toY(anchor.y);
  const cardTop = Math.min(
    Math.max(CALLOUT.margin, stageHeight - CALLOUT.margin - CALLOUT.height),
    Math.max(CALLOUT.margin, dotY - CALLOUT.height / 2),
  );
  return { shift, dotX: toX(anchor.x) - shift, dotY, cardLeft, cardTop };
}
