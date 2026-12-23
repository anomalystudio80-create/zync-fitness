import type { Anchor, FiberSpec } from "@/components/avatar/art/geometry";
import type { MuscleGroup } from "@/lib/muscles";

/**
 * Hand-authored body art. Every outline below is a short list of anchors
 * placed by hand on a 400 × 880 canvas and smoothed by `geometry.ts`; nothing
 * is traced from an image.
 *
 * Anchors are [u, y]: `u` is the distance from the body's centre line, so one
 * half is drawn and the other is its exact mirror. A third value of 1 marks a
 * sharp corner.
 *
 * Each muscle piece is its own closed path. `muscle` is the id from
 * `src/lib/muscles.ts` whose recovery it shows. The catalog has 12 groups, so
 * finer anatomy maps onto them the same way `normalizeMuscleGroup` does:
 * traps and rhomboids are `back`, obliques, serratus and the lower back are
 * `core`. Adductors paint with `quads` and tibialis with `calves`.
 */

export const CANVAS = { width: 400, height: 880, axis: 200 } as const;

export type BodyModel = "male" | "female";
export type ArtFacing = "front" | "back";

export type PieceSpec = {
  /** Stable name; the builder appends `-l` / `-r` (the body's own left and right). */
  id: string;
  muscle: MuscleGroup;
  pts: readonly Anchor[];
  fiber: FiberSpec;
};

export type DetailSpec = {
  pts: readonly Anchor[];
  closed?: boolean;
  /** Drawn once on the centre line instead of mirrored. */
  center?: boolean;
};

export type FaceRig = {
  /** Half outline, top of the head down to the crotch, both on the centre line. */
  silhouette: readonly Anchor[];
  pieces: readonly PieceSpec[];
  details: readonly DetailSpec[];
};

const OUTLINE: readonly Anchor[] = [
  [0, 20], [20, 23], [33, 38], [38, 64], [36, 92], [30, 114], [22, 130],
  [22, 146],
  [31, 157], [58, 166], [86, 170], [107, 174],
  [125, 183], [136, 204], [138.5, 232], [136, 262],
  [136, 300], [140, 340],
  [150, 368], [156, 400], [158, 440], [159, 474],
  [166, 496], [169, 522], [165, 546], [155, 558], [145, 551],
  [140, 524], [139, 495], [138, 474],
  [129, 436], [117, 396], [108, 360],
  [99, 322], [93, 288], [89, 258, 1],
  [87, 284], [81, 314], [68, 346],
  [67, 374], [72, 400], [80, 430],
  [86, 470], [86, 510], [80, 560], [71, 605], [64, 636],
  [63, 650], [70, 688], [71, 715], [64, 765], [55, 812], [53, 826],
  [56, 845], [66, 860], [64, 870], [30, 870], [27, 858], [34, 842],
  [37, 826], [36, 812], [30, 765], [23, 715], [23, 690], [27, 652],
  [28, 634], [24, 600],
];
/** From the front the legs part at the crotch; from the back the glutes meet lower. */
const SILHOUETTE_FRONT: readonly Anchor[] = [...OUTLINE, [16, 545], [6, 485], [0, 460, 1]];
const SILHOUETTE_BACK: readonly Anchor[] = [...OUTLINE, [16, 548], [7, 520], [0, 508, 1]];

const FOREARM_OUTER: readonly Anchor[] = [
  [130, 356], [140, 352], [148, 372], [152.5, 402], [154.5, 440], [156, 468], [150, 471], [148, 446], [143, 414], [135, 382],
];
const FOREARM_INNER: readonly Anchor[] = [
  [112, 362], [125, 359], [131, 382], [139, 414], [144, 446], [146, 470], [141, 471], [137, 448], [129, 418], [118, 386],
];
const DELT_SIDE: readonly Anchor[] = [
  [114, 181], [124, 187], [132.5, 205], [135, 232], [133, 254], [124, 268], [117, 270], [118.5, 246], [118.5, 212], [117, 192],
];

const FRONT_DRAFT: FaceRig = {
  silhouette: SILHOUETTE_FRONT,
  pieces: [
    {
      id: "trapezius",
      muscle: "back",
      pts: [[26, 155, 1], [34, 164], [54, 171], [70, 174.5, 1], [50, 177], [28, 176.5, 1]],
      fiber: { angle: 14, gap: 5 },
    },
    {
      id: "pectoral",
      muscle: "chest",
      pts: [[3, 187, 1], [28, 182], [56, 180], [76, 185], [88, 199], [94, 221], [92, 243], [82, 259], [62, 269], [38, 272], [16, 268], [3, 258, 1]],
      fiber: { fan: [106, 234] },
    },
    {
      id: "deltoid-front",
      muscle: "shoulders",
      pts: [[76, 177], [94, 175], [108, 180], [114, 198], [115, 230], [113, 256], [108, 264], [104, 246], [100, 222], [93, 201], [83, 186]],
      fiber: { fan: [110, 272] },
    },
    { id: "deltoid-side", muscle: "shoulders", pts: DELT_SIDE, fiber: { fan: [120, 278] } },
    {
      id: "biceps",
      muscle: "biceps",
      pts: [[98, 272], [108, 276], [117, 285], [123, 304], [125.5, 328], [124.5, 346], [116, 353], [107, 344], [102, 322], [98, 296]],
      fiber: { angle: 80, gap: 5 },
    },
    {
      id: "triceps-lateral",
      muscle: "triceps",
      pts: [[125, 285], [130.5, 280], [133, 298], [135, 322], [137, 340], [134, 349], [130, 347], [129.5, 326], [128, 305]],
      fiber: { angle: 82, gap: 4 },
    },
    { id: "forearm-extensors", muscle: "forearms", pts: FOREARM_OUTER, fiber: { angle: 77, gap: 4.5 } },
    { id: "forearm-flexors", muscle: "forearms", pts: FOREARM_INNER, fiber: { angle: 72, gap: 4.5 } },
    {
      id: "latissimus",
      muscle: "lats",
      pts: [[82, 264], [85.5, 270], [84, 288], [78, 312], [71, 324], [71.5, 308], [75.5, 290], [79, 274]],
      fiber: { angle: 100, gap: 4 },
    },
    { id: "serratus-1", muscle: "core", pts: [[60, 277], [73, 273], [75, 280], [62, 285]], fiber: { angle: -20, gap: 4 } },
    { id: "serratus-2", muscle: "core", pts: [[51, 292], [65, 288], [67, 295], [53, 300]], fiber: { angle: -20, gap: 4 } },
    { id: "serratus-3", muscle: "core", pts: [[43, 307], [57, 303], [59, 310], [45, 315]], fiber: { angle: -20, gap: 4 } },
    { id: "abs-1", muscle: "core", pts: [[3, 278, 1], [15, 276], [25, 278], [29, 286], [27, 297], [15, 300], [3, 300, 1]], fiber: { angle: 90 } },
    { id: "abs-2", muscle: "core", pts: [[3, 305, 1], [16, 305], [27, 304], [30, 315], [28, 326], [16, 328], [3, 328, 1]], fiber: { angle: 90 } },
    { id: "abs-3", muscle: "core", pts: [[3, 333, 1], [16, 333], [27, 332], [29, 344], [27, 355], [16, 357], [3, 357, 1]], fiber: { angle: 90 } },
    { id: "abs-4", muscle: "core", pts: [[3, 362, 1], [16, 362], [26, 361], [27, 384], [22, 408], [12, 428], [3, 436, 1]], fiber: { angle: 90 } },
    {
      id: "oblique",
      muscle: "core",
      pts: [[35, 320], [50, 323], [69, 331], [63.5, 350], [63, 372], [67, 394], [57, 404], [42, 408], [35, 394], [34, 352]],
      fiber: { angle: 125 },
    },
    {
      id: "adductor",
      muscle: "quads",
      pts: [[11, 482], [31, 476], [32, 508], [31.5, 546], [27, 556], [22, 546], [16, 514]],
      fiber: { angle: 80, gap: 5 },
    },
    {
      id: "rectus-femoris",
      muscle: "quads",
      pts: [[41, 468], [56, 470], [61, 505], [61, 552], [56, 596], [49, 618], [42, 606], [37.5, 560], [35.5, 512], [37.5, 485]],
      fiber: { angle: 90, gap: 5 },
    },
    {
      id: "vastus-lateralis",
      muscle: "quads",
      pts: [[62, 462], [76, 470], [82, 500], [78, 548], [70.5, 592], [64, 622], [58, 628], [60, 596], [65, 548], [64.5, 500]],
      fiber: { angle: 98, gap: 5 },
    },
    {
      id: "vastus-medialis",
      muscle: "quads",
      pts: [[31, 562], [37, 590], [41, 616], [38, 631], [32, 631], [28.5, 608], [27.5, 580]],
      fiber: { angle: 62, gap: 4.5 },
    },
    {
      id: "tibialis",
      muscle: "calves",
      pts: [[50, 668], [61, 666], [67, 692], [66.5, 726], [60, 768], [52, 804], [48, 804], [49, 762], [50, 716]],
      fiber: { angle: 92, gap: 4.5 },
    },
    {
      id: "gastrocnemius-medial",
      muscle: "calves",
      pts: [[29, 672], [40, 668], [45, 698], [43, 738], [37, 772], [31, 750], [27, 708]],
      fiber: { angle: 86, gap: 4.5 },
    },
  ],
  details: [
    { pts: [[5, 181], [30, 179], [62, 178], [98, 178]] },
    { pts: [[15, 134], [10, 156], [4, 177]] },
    { pts: [[0, 189], [0, 270]], center: true },
    { pts: [[0, 278], [0, 438]], center: true },
    { pts: [[69, 402], [42, 428], [12, 448]] },
    { pts: [[46, 634], [54, 640], [55, 652], [46, 660], [38, 652], [38, 640]], closed: true },
    { pts: [[46, 670], [45, 740], [43, 806]] },
    { pts: [[148, 500], [150, 524], [147, 546]] },
    { pts: [[156, 502], [158, 526], [155, 548]] },
  ],
};

const BACK_DRAFT: FaceRig = {
  silhouette: SILHOUETTE_BACK,
  pieces: [
    {
      id: "trapezius",
      muscle: "back",
      pts: [[3, 131, 1], [14, 134], [19, 147], [29, 160.5], [58, 169.5], [86, 173.5], [100, 178, 1], [84, 188.5], [64, 200], [47, 228], [27, 280], [3, 326, 1]],
      fiber: { fan: [106, 179], gap: 7 },
    },
    {
      id: "deltoid-rear",
      muscle: "shoulders",
      pts: [[86, 194], [101, 183.5], [108, 184], [114, 199], [115, 230], [113, 256], [108, 264], [103, 246], [97, 224], [91, 207]],
      fiber: { fan: [110, 272] },
    },
    { id: "deltoid-side", muscle: "shoulders", pts: DELT_SIDE, fiber: { fan: [120, 278] } },
    {
      id: "infraspinatus",
      muscle: "back",
      pts: [[67, 204], [81, 196.5], [85.5, 211], [90, 226], [76, 232], [53, 232], [56, 217]],
      fiber: { fan: [99, 222], gap: 5 },
    },
    {
      id: "teres-major",
      muscle: "back",
      pts: [[50, 238], [73, 237], [91, 233], [97, 243], [92, 254], [73, 250], [47, 251]],
      fiber: { angle: -6, gap: 4.5 },
    },
    {
      id: "latissimus",
      muscle: "lats",
      pts: [[41, 257], [64, 255], [84, 261], [83, 284], [78, 312], [66, 338], [52, 356], [36, 365], [27, 352], [26, 322], [30, 292], [35, 270]],
      fiber: { fan: [98, 248], gap: 7 },
    },
    {
      id: "erector",
      muscle: "core",
      pts: [[3, 332, 1], [13, 328], [21, 338], [22, 366], [20, 398], [13, 416], [3, 422, 1]],
      fiber: { angle: 90, gap: 5 },
    },
    {
      id: "oblique",
      muscle: "core",
      pts: [[39, 372], [54, 364], [62, 357], [63, 376], [66, 395], [50, 398], [31, 396], [26, 385]],
      fiber: { angle: 52, gap: 5 },
    },
    {
      id: "triceps-long",
      muscle: "triceps",
      pts: [[98, 270], [111, 273], [116, 295], [120, 320], [124, 341], [115, 349], [106, 328], [100, 298]],
      fiber: { angle: 78, gap: 4.5 },
    },
    {
      id: "triceps-lateral",
      muscle: "triceps",
      pts: [[118, 277], [129, 279], [132.5, 299], [135, 323], [137, 340], [130, 342], [125.5, 320], [121.5, 297]],
      fiber: { angle: 84, gap: 4.5 },
    },
    { id: "forearm-extensors", muscle: "forearms", pts: FOREARM_OUTER, fiber: { angle: 77, gap: 4.5 } },
    { id: "forearm-flexors", muscle: "forearms", pts: FOREARM_INNER, fiber: { angle: 72, gap: 4.5 } },
    {
      id: "gluteus-medius",
      muscle: "glutes",
      pts: [[30, 403], [50, 402], [67, 402.5], [73, 416], [75, 428], [52, 421], [30, 417]],
      fiber: { fan: [84, 440], gap: 5 },
    },
    {
      id: "gluteus-maximus",
      muscle: "glutes",
      pts: [[4, 430, 1], [24, 424], [48, 426], [70, 434], [81, 456], [82.5, 484], [70, 506], [46, 516], [20, 512], [4, 498, 1]],
      fiber: { angle: 32 },
    },
    {
      id: "hamstring-outer",
      muscle: "hamstrings",
      pts: [[52, 526], [67, 522], [79, 514], [78, 548], [70.5, 592], [63, 628], [57, 634], [56, 600], [53.5, 562]],
      fiber: { angle: 94, gap: 5 },
    },
    {
      id: "hamstring-inner",
      muscle: "hamstrings",
      pts: [[17, 526], [41, 526], [44.5, 562], [49, 600], [49, 632], [39, 638], [31, 606], [25.5, 562]],
      fiber: { angle: 82, gap: 5 },
    },
    {
      id: "gastrocnemius-medial",
      muscle: "calves",
      pts: [[29, 662], [43, 658], [46, 694], [43.5, 732], [36, 752], [29.5, 730], [27, 696]],
      fiber: { angle: 84, gap: 4.5 },
    },
    {
      id: "gastrocnemius-lateral",
      muscle: "calves",
      pts: [[52, 658], [63, 662], [66.5, 692], [65.5, 726], [59, 752], [52, 732], [51, 694]],
      fiber: { angle: 96, gap: 4.5 },
    },
    {
      id: "soleus",
      muscle: "calves",
      pts: [[33, 759], [45, 755], [59, 759], [55, 790], [49, 814], [42, 814], [37.5, 790]],
      fiber: { angle: 90, gap: 4.5 },
    },
  ],
  details: [
    { pts: [[0, 136], [0, 426]], center: true },
    { pts: [[0, 432], [0, 506]], center: true },
    { pts: [[32, 648], [46, 652], [60, 648]] },
    { pts: [[117, 353], [125, 359], [133, 353]] },
    { pts: [[148, 500], [150, 524], [147, 546]] },
    { pts: [[156, 502], [158, 526], [155, 548]] },
  ],
};

function lerpTable(table: readonly (readonly [number, number])[], y: number): number {
  const first = table[0] as readonly [number, number];
  if (y <= first[0]) return first[1];
  for (let i = 1; i < table.length; i += 1) {
    const a = table[i - 1] as readonly [number, number];
    const b = table[i] as readonly [number, number];
    if (y <= b[0]) return a[1] + ((b[1] - a[1]) * (y - a[0])) / (b[0] - a[0]);
  }
  return (table[table.length - 1] as readonly [number, number])[1];
}

/**
 * Where the torso and hips end and the hanging arm begins: the torso's own
 * half-width down to the waist, then a line through the gap beside the hips.
 */
const TORSO_EDGE: readonly (readonly [number, number])[] = [
  [258, 89], [284, 87], [314, 81], [346, 68], [374, 67], [400, 72], [430, 88], [470, 100], [560, 100],
];

function isArm(u: number, y: number): boolean {
  return y > 258 && y < 570 && u > lerpTable(TORSO_EDGE, y) + 3;
}

type Morph = (u: number, y: number) => [number, number];

function reshape(face: FaceRig, morph: Morph): FaceRig {
  const move = (anchors: readonly Anchor[]): Anchor[] =>
    anchors.map((anchor): Anchor => {
      const [u, y] = morph(anchor[0], anchor[1]);
      return anchor[2] === 1 ? [u, y, 1] : [u, y];
    });
  return {
    silhouette: move(face.silhouette),
    pieces: face.pieces.map((piece) => ({
      ...piece,
      pts: move(piece.pts),
      fiber: "fan" in piece.fiber ? { ...piece.fiber, fan: morph(piece.fiber.fan[0], piece.fiber.fan[1]) } : piece.fiber,
    })),
    details: face.details.map((detail) => ({ ...detail, pts: move(detail.pts) })),
  };
}

/**
 * The hips and legs were drafted a little lean for the torso. This sets their
 * build in one place: wider hips, fuller thighs and calves, same joints.
 */
const LEG_BUILD: readonly (readonly [number, number])[] = [
  [404, 1], [470, 1.08], [560, 1.09], [636, 1.06], [700, 1.1], [770, 1.07], [826, 1.03], [870, 1.03],
];

function legBuild(u: number, y: number): [number, number] {
  if (y <= 404 || isArm(u, y)) return [u, y];
  return [u * lerpTable(LEG_BUILD, y), y];
}

const MALE_FRONT = reshape(FRONT_DRAFT, legBuild);
const MALE_BACK = reshape(BACK_DRAFT, legBuild);

/**
 * Female proportions as a morph of the same rig: narrower shoulders, ribcage
 * and waist, wider hips and thighs. Widths scale by height band. The arm is
 * slimmed around its own axis and hangs from the narrower shoulder, so wider
 * hips do not push the hands out.
 */
const FEMALE_WIDTH: readonly (readonly [number, number])[] = [
  [20, 0.95], [130, 0.93], [150, 0.84], [174, 0.86], [258, 0.86], [300, 0.84], [346, 0.82],
  [374, 0.9], [400, 1], [432, 1.08], [480, 1.08], [560, 1.05], [640, 1], [705, 0.96], [820, 0.93], [870, 0.95],
];
const ARM_AXIS: readonly (readonly [number, number])[] = [
  [176, 113], [258, 114], [300, 117], [345, 124], [400, 134], [474, 148], [560, 156],
];
const ARM_SHIFT: readonly (readonly [number, number])[] = [
  [258, 0], [300, 15.4], [345, 14], [474, 10], [560, 9],
];
const FEMALE_ARM = 0.86;
export function femaleMorph(u: number, y: number): [number, number] {
  if (!isArm(u, y)) return [u * lerpTable(FEMALE_WIDTH, y), y];
  // At the armpit the arm formula equals the shoulder's plain 0.86 scale, so
  // the deltoid and the upper arm stay joined.
  const axis = lerpTable(ARM_AXIS, y);
  const shift = y <= 300 ? axis * (1 - FEMALE_ARM) + ((15.4 - 117 * (1 - FEMALE_ARM)) * (y - 258)) / 42 : lerpTable(ARM_SHIFT, y);
  return [axis - shift + (u - axis) * FEMALE_ARM, y];
}

type Overrides = Record<string, readonly Anchor[]>;

function femaleFace(face: FaceRig, overrides: Overrides): FaceRig {
  const morphed = reshape(face, femaleMorph);
  return {
    ...morphed,
    pieces: morphed.pieces.map((piece) => ({ ...piece, pts: overrides[piece.id] ?? piece.pts })),
  };
}

/** Drawn as the muscle only: a shallower pectoral that stops above the bust line. */
const FEMALE_FRONT_OVERRIDES: Overrides = {
  pectoral: [[3, 188, 1], [24, 183], [48, 181], [65, 186], [76, 199], [80, 219], [76, 238], [66, 252], [50, 260], [32, 262], [14, 258], [3, 250, 1]],
};
const FEMALE_BACK_OVERRIDES: Overrides = {};

export const RIG: Record<BodyModel, Record<ArtFacing, FaceRig>> = {
  male: { front: MALE_FRONT, back: MALE_BACK },
  female: {
    front: femaleFace(MALE_FRONT, FEMALE_FRONT_OVERRIDES),
    back: femaleFace(MALE_BACK, FEMALE_BACK_OVERRIDES),
  },
};
