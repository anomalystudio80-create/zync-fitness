import { BODY_ART } from "@/components/avatar/art/bodyArt.generated";
import type { ArtPiece, FaceArt } from "@/components/avatar/art/types";
import { MUSCLE_GROUPS, type MuscleGroup } from "@/lib/muscles";

export type { ArtPiece, FaceArt } from "@/components/avatar/art/types";
export { glowOf } from "@/components/avatar/art/backlit";
export { ART_PAD, ART_STROKE, artViewBox } from "@/components/avatar/art/svg";

export type BodyModel = "male" | "female";

export function faceArt(model: BodyModel | null | undefined, facing: "front" | "back"): FaceArt {
  return BODY_ART[model === "female" ? "female" : "male"][facing];
}

export type MuscleLayer = {
  muscle: MuscleGroup;
  pieces: ArtPiece[];
  /** Every piece of the group in one path, so a group paints with one node. */
  d: string;
  area: number;
};

const layerCache = new WeakMap<FaceArt, MuscleLayer[]>();

/** The face's pieces grouped per catalog muscle, in catalog order. */
export function muscleLayers(face: FaceArt): MuscleLayer[] {
  const hit = layerCache.get(face);
  if (hit) return hit;
  const layers: MuscleLayer[] = [];
  for (const muscle of MUSCLE_GROUPS) {
    const pieces = face.pieces.filter((piece) => piece.muscle === muscle);
    if (pieces.length === 0) continue;
    layers.push({
      muscle,
      pieces,
      d: pieces.map((piece) => piece.d).join(""),
      area: pieces.reduce((sum, piece) => sum + piece.area, 0),
    });
  }
  layerCache.set(face, layers);
  return layers;
}

const fiberCache = new WeakMap<FaceArt, string>();

/** All fiber striations of a face as one path. */
export function faceFibers(face: FaceArt): string {
  const hit = fiberCache.get(face);
  if (hit !== undefined) return hit;
  const d = face.pieces.map((piece) => piece.fibers).join("");
  fiberCache.set(face, d);
  return d;
}

export type CalloutAnchor = { x: number; y: number; right: number };

/**
 * Where a callout for `muscles` points on this face: the largest selected
 * piece on the viewer's right, plus the right edge of everything selected.
 * Null when the face does not draw any of them.
 */
export function calloutAnchor(face: FaceArt, muscles: readonly MuscleGroup[]): CalloutAnchor | null {
  const pieces = face.pieces.filter((piece) => muscles.includes(piece.muscle));
  if (pieces.length === 0) return null;
  const axis = face.width / 2;
  const rightSide = pieces.filter((piece) => piece.cx >= axis);
  const pool = rightSide.length > 0 ? rightSide : pieces;
  const target = pool.reduce((best, piece) => (piece.area > best.area ? piece : best));
  return {
    x: target.cx,
    y: target.cy,
    right: pieces.reduce((max, piece) => Math.max(max, piece.box[2]), 0),
  };
}
