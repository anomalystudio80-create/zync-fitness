import type { MuscleGroup } from "@/lib/muscles";

/**
 * Placeholder anatomical model, built from ellipsoids rather than a sculpted
 * GLB so it ships with no binary assets and stays readable.
 *
 * Every soft part is a unit sphere shaped by `scale`, which means one shared
 * geometry can serve the whole body and the growth animation is a single
 * multiply. Swapping in a real rigged model later only requires mapping each
 * `muscle` id to the corresponding mesh name.
 *
 * Coordinates: y is up, the figure stands from y≈0 to y≈1.75, and +z faces the
 * camera in the default front view.
 */

export type PartKind = "muscle" | "frame";

export type BodyPart = {
  id: string;
  /** Null for structural parts (head, pelvis, joints) that never fatigue. */
  muscle: MuscleGroup | null;
  kind: PartKind;
  position: [number, number, number];
  /** Half-extents of the ellipsoid, i.e. the unit sphere's scale. */
  scale: [number, number, number];
  rotation?: [number, number, number];
};

/** Mirrors a part across the sagittal plane, flipping x position and z-rotation. */
function pair(
  base: Omit<BodyPart, "id"> & { id: string },
): [BodyPart, BodyPart] {
  const [x, y, z] = base.position;
  const [rx, ry, rz] = base.rotation ?? [0, 0, 0];

  return [
    { ...base, id: `${base.id}-l`, position: [-x, y, z], rotation: [rx, ry, rz] },
    { ...base, id: `${base.id}-r`, position: [x, y, z], rotation: [rx, ry, -rz] },
  ];
}

/** Dark structural body the muscle groups sit on top of. */
const FRAME: BodyPart[] = [
  {
    id: "head",
    muscle: null,
    kind: "frame",
    position: [0, 1.6, 0.01],
    scale: [0.105, 0.13, 0.11],
  },
  {
    id: "neck",
    muscle: null,
    kind: "frame",
    position: [0, 1.45, 0],
    scale: [0.055, 0.065, 0.055],
  },
  {
    // Inner ribcage only — kept thinner than the muscle layer so chest,
    // back and core remain the visible surface instead of being swallowed.
    id: "torso",
    muscle: null,
    kind: "frame",
    position: [0, 1.14, 0],
    scale: [0.07, 0.18, 0.04],
  },
  {
    id: "pelvis",
    muscle: null,
    kind: "frame",
    position: [0, 0.87, 0],
    scale: [0.12, 0.08, 0.08],
  },
  ...pair({
    id: "elbow",
    muscle: null,
    kind: "frame",
    position: [0.295, 1.08, 0],
    scale: [0.042, 0.042, 0.042],
  }),
  ...pair({
    id: "hand",
    muscle: null,
    kind: "frame",
    position: [0.34, 0.83, 0.015],
    scale: [0.042, 0.065, 0.032],
  }),
  ...pair({
    id: "knee",
    muscle: null,
    kind: "frame",
    position: [0.105, 0.42, 0.01],
    scale: [0.058, 0.055, 0.058],
  }),
  ...pair({
    id: "foot",
    muscle: null,
    kind: "frame",
    position: [0.11, 0.04, 0.045],
    scale: [0.052, 0.038, 0.105],
  }),
];

/**
 * One entry per muscle group in `lib/muscles`. Front-facing groups sit at +z and
 * posterior groups at -z, so rotating the model actually reveals different
 * muscles rather than a mirrored copy.
 */
const MUSCLES: BodyPart[] = [
  ...pair({
    id: "shoulders",
    muscle: "shoulders",
    kind: "muscle",
    position: [0.225, 1.35, 0],
    scale: [0.078, 0.075, 0.082],
  }),
  ...pair({
    id: "chest",
    muscle: "chest",
    kind: "muscle",
    position: [0.078, 1.27, 0.095],
    scale: [0.095, 0.078, 0.07],
  }),
  ...pair({
    id: "back",
    muscle: "back",
    kind: "muscle",
    position: [0.075, 1.29, -0.09],
    scale: [0.1, 0.09, 0.062],
  }),
  ...pair({
    id: "lats",
    muscle: "lats",
    kind: "muscle",
    position: [0.15, 1.13, -0.025],
    scale: [0.055, 0.13, 0.072],
    rotation: [0, 0, 0.14],
  }),
  {
    id: "core",
    muscle: "core",
    kind: "muscle",
    position: [0, 1.03, 0.072],
    scale: [0.11, 0.118, 0.068],
  },
  ...pair({
    id: "biceps",
    muscle: "biceps",
    kind: "muscle",
    position: [0.263, 1.2, 0.028],
    scale: [0.052, 0.098, 0.052],
    rotation: [0, 0, 0.12],
  }),
  ...pair({
    id: "triceps",
    muscle: "triceps",
    kind: "muscle",
    position: [0.272, 1.2, -0.032],
    scale: [0.048, 0.102, 0.05],
    rotation: [0, 0, 0.12],
  }),
  ...pair({
    id: "forearms",
    muscle: "forearms",
    kind: "muscle",
    position: [0.315, 0.97, 0.008],
    scale: [0.044, 0.115, 0.044],
    rotation: [0, 0, 0.07],
  }),
  ...pair({
    id: "glutes",
    muscle: "glutes",
    kind: "muscle",
    position: [0.082, 0.78, -0.072],
    scale: [0.085, 0.075, 0.072],
  }),
  ...pair({
    id: "quads",
    muscle: "quads",
    kind: "muscle",
    position: [0.1, 0.6, 0.022],
    scale: [0.072, 0.155, 0.072],
  }),
  ...pair({
    id: "hamstrings",
    muscle: "hamstrings",
    kind: "muscle",
    position: [0.1, 0.6, -0.048],
    scale: [0.058, 0.148, 0.055],
  }),
  ...pair({
    id: "calves",
    muscle: "calves",
    kind: "muscle",
    position: [0.108, 0.25, -0.018],
    scale: [0.055, 0.112, 0.055],
  }),
];

export const BODY_PARTS: BodyPart[] = [...FRAME, ...MUSCLES];

/** Height the camera should aim at to frame the figure. */
export const MODEL_FOCUS_Y = 0.88;

/**
 * Growth is stored as a single multiplier, but scaling a limb uniformly makes
 * it look longer rather than bigger. Girth (x/z) therefore takes most of the
 * effect and length (y) very little — the same visual language a lifter would
 * recognise.
 */
export function growthScale(growthLevel: number): [number, number, number] {
  const delta = growthLevel - 1;
  return [1 + delta * 1.5, 1 + delta * 0.4, 1 + delta * 1.5];
}
