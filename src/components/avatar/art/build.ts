/**
 * Backlit body-art helpers for tests. Runtime art comes from
 * `bodyArt.generated.ts` (built by `npm run build:body-art`).
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { BODY_ART } from "@/components/avatar/art/bodyArt.generated";
import {
  bodyArtFromBacklit,
  type BacklitRegionsDoc,
  type BacklitSilhouettesDoc,
  pointsOf,
} from "@/components/avatar/art/backlit";
import type { Pt } from "@/components/avatar/art/geometry";
import type { BodyArt } from "@/components/avatar/art/types";

export type ArtFacing = "front" | "back";
export type BodyModel = "male" | "female";

export type BacklitFaceDoc = {
  id: string;
  model: BodyModel;
  facing: ArtFacing;
  width: number;
  height: number;
  bounds: readonly [number, number, number, number];
  silhouette: readonly (readonly [number, number])[];
  regions: BacklitRegionsDoc["male"]["front"];
};

function loadSilhouettes(root: string): BacklitSilhouettesDoc {
  const file = path.join(root, "design/body-map/backlit/silhouettes.json");
  return JSON.parse(readFileSync(file, "utf8")) as BacklitSilhouettesDoc;
}

function loadRegions(root: string): BacklitRegionsDoc {
  const file = path.join(root, "design/body-map/backlit/regions.json");
  return JSON.parse(readFileSync(file, "utf8")) as BacklitRegionsDoc;
}

export function buildBodyArt(root = process.cwd()): BodyArt {
  return bodyArtFromBacklit(loadSilhouettes(root), loadRegions(root));
}

export function pieceOutline(model: BodyModel, facing: ArtFacing, id: string): Pt[] {
  const piece = BODY_ART[model][facing].pieces.find((candidate) => candidate.id === id);
  return piece ? pointsOf(piece.d) : [];
}

export function silhouetteOutline(model: BodyModel, facing: ArtFacing): Pt[] {
  return pointsOf(BODY_ART[model][facing].silhouette);
}

/** Face doc used by tests to verify region JSON ↔ generated pieces. */
export function loadMask(model: BodyModel, facing: ArtFacing, root = process.cwd()): BacklitFaceDoc {
  const sil = loadSilhouettes(root)[`${model}-${facing}`];
  const regions = loadRegions(root)[model][facing];
  if (!sil) throw new Error(`missing silhouette ${model}-${facing}`);
  return {
    id: `${model}-${facing}`,
    model,
    facing,
    width: sil.width,
    height: sil.height,
    bounds: sil.bounds,
    silhouette: sil.points,
    regions,
  };
}

export { fmt } from "@/components/avatar/art/geometry";
