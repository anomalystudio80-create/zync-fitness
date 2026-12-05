/**
 * Hybrid body-art helpers for tests. Runtime art comes from
 * `bodyArt.generated.ts` (built by `npm run build:body-art`).
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { BODY_ART } from "@/components/avatar/art/bodyArt.generated";
import {
  bodyArtFromDocs,
  type HybridMaskDoc,
  pointsOf,
} from "@/components/avatar/art/hybrid";
import type { Pt } from "@/components/avatar/art/geometry";
import type { BodyArt } from "@/components/avatar/art/types";

export type ArtFacing = "front" | "back";
export type BodyModel = "male" | "female";

function loadHybridDoc(root: string, model: BodyModel, facing: ArtFacing): HybridMaskDoc {
  const file = path.join(root, "design/body-map/hybrid", `${model}-${facing}.json`);
  return JSON.parse(readFileSync(file, "utf8")) as HybridMaskDoc;
}

export function buildBodyArt(root = process.cwd()): BodyArt {
  return bodyArtFromDocs({
    male: { front: loadHybridDoc(root, "male", "front"), back: loadHybridDoc(root, "male", "back") },
    female: { front: loadHybridDoc(root, "female", "front"), back: loadHybridDoc(root, "female", "back") },
  });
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
