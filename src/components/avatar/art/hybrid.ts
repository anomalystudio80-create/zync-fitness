import { readFileSync } from "node:fs";
import path from "node:path";

import { polygonArea, polygonBounds, type Pt } from "@/components/avatar/art/geometry";
import type { ArtPiece, BodyArt, FaceArt } from "@/components/avatar/art/types";
import type { MuscleGroup } from "@/lib/muscles"; // type-only: keep build free of i18n

export type HybridPiece = {
  id: string;
  muscle: MuscleGroup;
  side: "l" | "r";
  points: readonly (readonly [number, number])[];
  cx: number;
  cy: number;
  area: number;
};

export type HybridMaskDoc = {
  id: string;
  model: "male" | "female";
  facing: "front" | "back";
  width: number;
  height: number;
  axis: number;
  image: string;
  figureBounds: readonly [number, number, number, number];
  silhouette: readonly (readonly [number, number])[];
  pieces: readonly HybridPiece[];
  notes?: {
    approximate?: readonly string[];
    upscale?: string;
    bootstrap?: string;
  };
};

const round = (value: number) => Math.round(value * 10) / 10;

/** Closed polygon path from image-space points (no curve smoothing). */
export function polygonPath(points: readonly (readonly [number, number])[]): string {
  if (points.length < 3) return "";
  const first = points[0]!;
  let d = `M${round(first[0])} ${round(first[1])}`;
  for (let i = 1; i < points.length; i += 1) {
    const point = points[i]!;
    d += `L${round(point[0])} ${round(point[1])}`;
  }
  return `${d}Z`;
}

export function pointsOf(pathD: string): Pt[] {
  const nums = pathD.match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
  const pts: Pt[] = [];
  for (let i = 0; i + 1 < nums.length; i += 2) {
    pts.push([nums[i] ?? 0, nums[i + 1] ?? 0]);
  }
  // Drop duplicate close point if present.
  if (pts.length > 1) {
    const a = pts[0]!;
    const b = pts[pts.length - 1]!;
    if (Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6) pts.pop();
  }
  return pts;
}

function pieceFromHybrid(spec: HybridPiece): ArtPiece {
  const polygon = spec.points.map(([x, y]) => [x, y] as Pt);
  const box = polygonBounds(polygon);
  const area = Math.round(polygonArea(polygon));
  return {
    id: spec.id,
    muscle: spec.muscle,
    side: spec.side,
    d: polygonPath(spec.points),
    fibers: "",
    cx: round(spec.cx || (box.minX + box.maxX) / 2),
    cy: round(spec.cy || (box.minY + box.maxY) / 2),
    area: spec.area || area,
    box: [round(box.minX), round(box.minY), round(box.maxX), round(box.maxY)],
  };
}

export function faceFromHybrid(doc: HybridMaskDoc): FaceArt {
  const pieces = doc.pieces.map(pieceFromHybrid);
  const silhouettePts = doc.silhouette.map(([x, y]) => [x, y] as Pt);
  const bounds = silhouettePts.length
    ? polygonBounds(silhouettePts)
    : { minX: 0, minY: 0, maxX: doc.width, maxY: doc.height };
  return {
    width: doc.width,
    height: doc.height,
    silhouette: polygonPath(doc.silhouette),
    details: "",
    pieces,
    bounds: [round(bounds.minX), round(bounds.minY), round(bounds.maxX), round(bounds.maxY)],
  };
}

export function loadHybridDoc(root: string, model: "male" | "female", facing: "front" | "back"): HybridMaskDoc {
  const file = path.join(root, "design/body-map/hybrid", `${model}-${facing}.json`);
  return JSON.parse(readFileSync(file, "utf8")) as HybridMaskDoc;
}

export function buildHybridBodyArt(root: string): BodyArt {
  return {
    male: {
      front: faceFromHybrid(loadHybridDoc(root, "male", "front")),
      back: faceFromHybrid(loadHybridDoc(root, "male", "back")),
    },
    female: {
      front: faceFromHybrid(loadHybridDoc(root, "female", "front")),
      back: faceFromHybrid(loadHybridDoc(root, "female", "back")),
    },
  };
}
