/**
 * Backlit silhouette art: smooth body outline + soft region ellipses mapped
 * onto the 12 catalog muscle ids. Runtime assets are charcoal/backlight PNGs;
 * these paths drive ClipPath, hit areas and callout anchors.
 */
import { polygonArea, polygonBounds, type Pt } from "@/components/avatar/art/geometry";
import type { ArtPiece, BodyArt, FaceArt } from "@/components/avatar/art/types";
import type { MuscleGroup } from "@/lib/muscles";

export type GlowEllipse = {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
};

export type BacklitRegionsDoc = Record<
  "male" | "female",
  Record<"front" | "back", Partial<Record<MuscleGroup, readonly GlowEllipse[]>>>
>;

export type BacklitSilhouette = {
  id: string;
  width: number;
  height: number;
  bounds: readonly [number, number, number, number];
  points: readonly (readonly [number, number])[];
  path: string;
};

export type BacklitSilhouettesDoc = Record<string, BacklitSilhouette>;

const round = (value: number) => Math.round(value * 10) / 10;

/** Closed polygon approximating an ellipse (for hit fills / area). */
export function ellipsePolygon(cx: number, cy: number, rx: number, ry: number, steps = 24): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i < steps; i += 1) {
    const t = (Math.PI * 2 * i) / steps;
    pts.push([round(cx + Math.cos(t) * rx), round(cy + Math.sin(t) * ry)]);
  }
  return pts;
}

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
  if (pts.length > 1) {
    const a = pts[0]!;
    const b = pts[pts.length - 1]!;
    if (Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6) pts.pop();
  }
  return pts;
}

function pieceFromEllipse(muscle: MuscleGroup, side: "l" | "r", ellipse: GlowEllipse): ArtPiece {
  const polygon = ellipsePolygon(ellipse.cx, ellipse.cy, ellipse.rx, ellipse.ry);
  const box = polygonBounds(polygon);
  const area = Math.max(1, Math.round(Math.PI * ellipse.rx * ellipse.ry));
  return {
    id: `${muscle}-${side}`,
    muscle,
    side,
    d: polygonPath(polygon),
    fibers: "",
    cx: round(ellipse.cx),
    cy: round(ellipse.cy),
    area: area || Math.round(polygonArea(polygon)),
    box: [round(box.minX), round(box.minY), round(box.maxX), round(box.maxY)],
  };
}

/** Recover glow ellipse radii from a piece's bounding box. */
export function glowOf(piece: ArtPiece): GlowEllipse {
  return {
    cx: piece.cx,
    cy: piece.cy,
    rx: Math.max(8, (piece.box[2] - piece.box[0]) / 2),
    ry: Math.max(8, (piece.box[3] - piece.box[1]) / 2),
  };
}

export function faceFromBacklit(
  silhouette: BacklitSilhouette,
  regions: Partial<Record<MuscleGroup, readonly GlowEllipse[]>>,
): FaceArt {
  const pieces: ArtPiece[] = [];
  for (const [muscle, ellipses] of Object.entries(regions) as [MuscleGroup, readonly GlowEllipse[]][]) {
    if (!ellipses || ellipses.length === 0) continue;
    if (ellipses.length === 1) {
      // Split a centred zone into left/right so L+R pairing stays consistent.
      const e = ellipses[0]!;
      pieces.push(pieceFromEllipse(muscle, "l", { ...e, cx: e.cx - e.rx * 0.35, rx: e.rx * 0.7 }));
      pieces.push(pieceFromEllipse(muscle, "r", { ...e, cx: e.cx + e.rx * 0.35, rx: e.rx * 0.7 }));
      continue;
    }
    // First ellipse = body's left (viewer's right on back views still uses side tag).
    const left = ellipses[0]!;
    const right = ellipses[1]!;
    // Prefer geometric left (smaller x) as side "l" for stable ids across models.
    if (left.cx <= right.cx) {
      pieces.push(pieceFromEllipse(muscle, "l", left));
      pieces.push(pieceFromEllipse(muscle, "r", right));
    } else {
      pieces.push(pieceFromEllipse(muscle, "l", right));
      pieces.push(pieceFromEllipse(muscle, "r", left));
    }
    for (let i = 2; i < ellipses.length; i += 1) {
      const e = ellipses[i]!;
      const side = e.cx < silhouette.width / 2 ? "l" : "r";
      pieces.push({
        ...pieceFromEllipse(muscle, side, e),
        id: `${muscle}-${side}${i}`,
      });
    }
  }
  pieces.sort((a, b) => a.id.localeCompare(b.id));
  return {
    width: silhouette.width,
    height: silhouette.height,
    silhouette: silhouette.path || polygonPath(silhouette.points),
    details: "",
    pieces,
    bounds: silhouette.bounds,
  };
}

export function bodyArtFromBacklit(
  silhouettes: BacklitSilhouettesDoc,
  regions: BacklitRegionsDoc,
): BodyArt {
  const face = (model: "male" | "female", facing: "front" | "back") => {
    const sil = silhouettes[`${model}-${facing}`];
    if (!sil) throw new Error(`missing silhouette ${model}-${facing}`);
    return faceFromBacklit(sil, regions[model][facing] ?? {});
  };
  return {
    male: { front: face("male", "front"), back: face("male", "back") },
    female: { front: face("female", "front"), back: face("female", "back") },
  };
}
