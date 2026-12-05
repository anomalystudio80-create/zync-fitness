import type { MuscleGroup } from "@/lib/muscles";

export type ArtPiece = {
  /** Stable id, e.g. `pectoral-l`. `l` / `r` are the body's own left and right. */
  id: string;
  /** Catalog id from `src/lib/muscles.ts` whose recovery this piece shows. */
  muscle: MuscleGroup;
  side: "l" | "r";
  /** Closed outline. */
  d: string;
  /** Fiber striations, already inside the outline. */
  fibers: string;
  /** Interior point a callout can point at. */
  cx: number;
  cy: number;
  area: number;
  /** [minX, minY, maxX, maxY] */
  box: readonly [number, number, number, number];
};

export type FaceArt = {
  width: number;
  height: number;
  /** Whole-body outline (head, hands and feet included). */
  silhouette: string;
  /** Non-muscle anatomy lines: clavicle, spine, kneecap. */
  details: string;
  pieces: readonly ArtPiece[];
  /** Silhouette bounds, [minX, minY, maxX, maxY]. */
  bounds: readonly [number, number, number, number];
};

export type BodyArt = Record<"male" | "female", Record<"front" | "back", FaceArt>>;
