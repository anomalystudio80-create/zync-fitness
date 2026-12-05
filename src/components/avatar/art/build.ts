/**
 * Hybrid body-art builder. Prefer `npm run build:body-art`, which reads
 * `design/body-map/hybrid/*.json`. These helpers exist for tests that need
 * polygon outlines of the generated pieces.
 */
import { BODY_ART } from "@/components/avatar/art/bodyArt.generated";
import { pointsOf, type HybridMaskDoc, loadHybridDoc, buildHybridBodyArt } from "@/components/avatar/art/hybrid";
import type { Pt } from "@/components/avatar/art/geometry";
import type { BodyArt } from "@/components/avatar/art/types";

export type ArtFacing = "front" | "back";
export type BodyModel = "male" | "female";

export function buildBodyArt(root = process.cwd()): BodyArt {
  return buildHybridBodyArt(root);
}

export function pieceOutline(model: BodyModel, facing: ArtFacing, id: string): Pt[] {
  const piece = BODY_ART[model][facing].pieces.find((candidate) => candidate.id === id);
  return piece ? pointsOf(piece.d) : [];
}

export function silhouetteOutline(model: BodyModel, facing: ArtFacing): Pt[] {
  return pointsOf(BODY_ART[model][facing].silhouette);
}

export function loadMask(model: BodyModel, facing: ArtFacing, root = process.cwd()): HybridMaskDoc {
  return loadHybridDoc(root, model, facing);
}

export { fmt } from "@/components/avatar/art/geometry";
