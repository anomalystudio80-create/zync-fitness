import {
  type Anchor,
  anchorPoint,
  closedShape,
  fiberSegments,
  type FiberSpec,
  fmt,
  mirrorAnchors,
  openStroke,
  polygonArea,
  polygonBounds,
  type Pt,
  segmentsToPath,
} from "@/components/avatar/art/geometry";
import { type ArtFacing, type BodyModel, CANVAS, type FaceRig, RIG } from "@/components/avatar/art/rig";
import type { ArtPiece, BodyArt, FaceArt } from "@/components/avatar/art/types";

const round = (value: number) => Math.round(value * 10) / 10;

function toCanvas(anchors: readonly Anchor[]): Anchor[] {
  return anchors.map((anchor): Anchor =>
    anchor[2] === 1 ? [CANVAS.axis + anchor[0], anchor[1], 1] : [CANVAS.axis + anchor[0], anchor[1]],
  );
}

function mirrorFiber(spec: FiberSpec): FiberSpec {
  if ("fan" in spec) return { ...spec, fan: [-spec.fan[0], spec.fan[1]] };
  return { ...spec, angle: 180 - spec.angle };
}

function canvasFiber(spec: FiberSpec): FiberSpec {
  if ("fan" in spec) return { ...spec, fan: [CANVAS.axis + spec.fan[0], spec.fan[1]] };
  return spec;
}

function piece(id: string, side: "l" | "r", spec: FaceRig["pieces"][number], anchors: Anchor[], fiber: FiberSpec): ArtPiece {
  const shape = closedShape(anchors);
  const [cx, cy] = anchorPoint(shape.polygon);
  const box = polygonBounds(shape.polygon);
  return {
    id: `${id}-${side}`,
    muscle: spec.muscle,
    side,
    d: shape.d,
    fibers: segmentsToPath(fiberSegments(shape.polygon, fiber)),
    cx: round(cx),
    cy: round(cy),
    area: Math.round(polygonArea(shape.polygon)),
    box: [round(box.minX), round(box.minY), round(box.maxX), round(box.maxY)],
  };
}

/**
 * Turns one hand-authored half into a full face: both sides of every muscle,
 * the body outline and the anatomy detail lines. The half that is drawn sits
 * on the viewer's right, which is the body's left from the front and its right
 * from the back.
 */
export function buildFace(model: BodyModel, facing: ArtFacing): FaceArt {
  const rig = RIG[model][facing];
  const drawnSide = facing === "front" ? "l" : "r";
  const otherSide = drawnSide === "l" ? "r" : "l";

  const pieces: ArtPiece[] = [];
  for (const spec of rig.pieces) {
    const drawn = toCanvas(spec.pts);
    pieces.push(piece(spec.id, drawnSide, spec, drawn, canvasFiber(spec.fiber)));
    pieces.push(piece(spec.id, otherSide, spec, mirrorAnchors(drawn, CANVAS.axis), canvasFiber(mirrorFiber(spec.fiber))));
  }

  const half = toCanvas(rig.silhouette);
  const mirrored = mirrorAnchors(half, CANVAS.axis).slice(1, -1);
  const silhouette = closedShape([...half, ...mirrored], 6);

  const details: string[] = [];
  for (const detail of rig.details) {
    const anchors = toCanvas(detail.pts);
    const sides = detail.center ? [anchors] : [anchors, mirrorAnchors(anchors, CANVAS.axis)];
    for (const side of sides) details.push(detail.closed ? closedShape(side).d : openStroke(side));
  }

  const bounds = polygonBounds(silhouette.polygon);
  return {
    width: CANVAS.width,
    height: CANVAS.height,
    silhouette: silhouette.d,
    details: details.join(""),
    pieces,
    bounds: [round(bounds.minX), round(bounds.minY), round(bounds.maxX), round(bounds.maxY)],
  };
}

export function buildBodyArt(): BodyArt {
  return {
    male: { front: buildFace("male", "front"), back: buildFace("male", "back") },
    female: { front: buildFace("female", "front"), back: buildFace("female", "back") },
  };
}

/** Outline points of a built piece, for tests and overlap checks. */
export function pieceOutline(model: BodyModel, facing: ArtFacing, id: string): Pt[] {
  const rig = RIG[model][facing];
  const drawnSide = facing === "front" ? "l" : "r";
  const side = id.slice(-1);
  const spec = rig.pieces.find((candidate) => `${candidate.id}-${side}` === id);
  if (!spec) return [];
  const drawn = toCanvas(spec.pts);
  return closedShape(side === drawnSide ? drawn : mirrorAnchors(drawn, CANVAS.axis)).polygon;
}

export function silhouetteOutline(model: BodyModel, facing: ArtFacing): Pt[] {
  const half = toCanvas(RIG[model][facing].silhouette);
  return closedShape([...half, ...mirrorAnchors(half, CANVAS.axis).slice(1, -1)], 6).polygon;
}

export { fmt };
