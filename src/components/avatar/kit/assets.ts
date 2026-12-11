/**
 * ChatGPT muscle-kit assets (ceramic default). Glass optional via material.
 * Front/back are cropped halves; masks are exclusive greyscale alphas.
 */
import type { KitGroup } from "@/components/avatar/kit/mapping";
import type { BodyModelChoice } from "@/lib/bodyMap";
import type { AnatomyFacing } from "@/components/avatar/anatomySvg";

import maleFrontCeramic from "../../../../assets/body-map/kit/male/bases/front_ceramic_2x.webp";
import maleBackCeramic from "../../../../assets/body-map/kit/male/bases/back_ceramic_2x.webp";
import femaleFrontCeramic from "../../../../assets/body-map/kit/female/bases/front_ceramic_2x.webp";
import femaleBackCeramic from "../../../../assets/body-map/kit/female/bases/back_ceramic_2x.webp";
import maleFrontCeramicPng from "../../../../assets/body-map/kit/male/bases/front_ceramic_2x.png";
import maleBackCeramicPng from "../../../../assets/body-map/kit/male/bases/back_ceramic_2x.png";
import femaleFrontCeramicPng from "../../../../assets/body-map/kit/female/bases/front_ceramic_2x.png";
import femaleBackCeramicPng from "../../../../assets/body-map/kit/female/bases/back_ceramic_2x.png";

import mfChest from "../../../../assets/body-map/kit/male/masks/front/chest.png";
import mfShoulders from "../../../../assets/body-map/kit/male/masks/front/shoulders.png";
import mfBiceps from "../../../../assets/body-map/kit/male/masks/front/biceps.png";
import mfForearms from "../../../../assets/body-map/kit/male/masks/front/forearms.png";
import mfAbs from "../../../../assets/body-map/kit/male/masks/front/abs.png";
import mfObliques from "../../../../assets/body-map/kit/male/masks/front/obliques.png";
import mfQuads from "../../../../assets/body-map/kit/male/masks/front/quads.png";
import mfAdductors from "../../../../assets/body-map/kit/male/masks/front/adductors.png";
import mfCalves from "../../../../assets/body-map/kit/male/masks/front/calves.png";
import mbTraps from "../../../../assets/body-map/kit/male/masks/back/traps.png";
import mbShoulders from "../../../../assets/body-map/kit/male/masks/back/shoulders.png";
import mbUpperBack from "../../../../assets/body-map/kit/male/masks/back/upper_back.png";
import mbLats from "../../../../assets/body-map/kit/male/masks/back/lats.png";
import mbLowerBack from "../../../../assets/body-map/kit/male/masks/back/lower_back.png";
import mbTriceps from "../../../../assets/body-map/kit/male/masks/back/triceps.png";
import mbForearms from "../../../../assets/body-map/kit/male/masks/back/forearms.png";
import mbGlutes from "../../../../assets/body-map/kit/male/masks/back/glutes.png";
import mbHamstrings from "../../../../assets/body-map/kit/male/masks/back/hamstrings.png";
import mbCalves from "../../../../assets/body-map/kit/male/masks/back/calves.png";

import ffChest from "../../../../assets/body-map/kit/female/masks/front/chest.png";
import ffShoulders from "../../../../assets/body-map/kit/female/masks/front/shoulders.png";
import ffBiceps from "../../../../assets/body-map/kit/female/masks/front/biceps.png";
import ffForearms from "../../../../assets/body-map/kit/female/masks/front/forearms.png";
import ffAbs from "../../../../assets/body-map/kit/female/masks/front/abs.png";
import ffObliques from "../../../../assets/body-map/kit/female/masks/front/obliques.png";
import ffQuads from "../../../../assets/body-map/kit/female/masks/front/quads.png";
import ffAdductors from "../../../../assets/body-map/kit/female/masks/front/adductors.png";
import ffCalves from "../../../../assets/body-map/kit/female/masks/front/calves.png";
import fbTraps from "../../../../assets/body-map/kit/female/masks/back/traps.png";
import fbShoulders from "../../../../assets/body-map/kit/female/masks/back/shoulders.png";
import fbUpperBack from "../../../../assets/body-map/kit/female/masks/back/upper_back.png";
import fbLats from "../../../../assets/body-map/kit/female/masks/back/lats.png";
import fbLowerBack from "../../../../assets/body-map/kit/female/masks/back/lower_back.png";
import fbTriceps from "../../../../assets/body-map/kit/female/masks/back/triceps.png";
import fbForearms from "../../../../assets/body-map/kit/female/masks/back/forearms.png";
import fbGlutes from "../../../../assets/body-map/kit/female/masks/back/glutes.png";
import fbHamstrings from "../../../../assets/body-map/kit/female/masks/back/hamstrings.png";
import fbCalves from "../../../../assets/body-map/kit/female/masks/back/calves.png";

import hitPathsJson from "../../../../assets/body-map/kit/hitPaths.json";
import contentOffsetJson from "../../../../assets/body-map/kit/contentOffset.json";

export type KitMaterial = "ceramic" | "glass";
export type RasterAsset = number;

/** Rollback: set false to restore minimal v3 AnatomyAvatar path. */
export const USE_KIT_BODY_MAP = true;

export const KIT_ART = {
  width: 640,
  height: 853,
  /** Original half-canvas before resize (for path scaling). */
  sourceWidth: 768,
  sourceHeight: 1024,
} as const;

/**
 * Kit silhouettes sit ~70px off-center in the 640-wide crop (front right,
 * back left). Translate content so the figure is stage-centered; hit tests
 * and callouts apply the same offset.
 */
export type KitContentOffset = { dx: number; dy: number };

const CONTENT_OFFSET = contentOffsetJson as Record<
  BodyModelChoice,
  Record<AnatomyFacing, KitContentOffset>
>;

export function kitContentOffset(sex: BodyModelChoice, facing: AnatomyFacing): KitContentOffset {
  return CONTENT_OFFSET[sex]?.[facing] ?? { dx: 0, dy: 0 };
}

const BASES: Record<BodyModelChoice, Record<AnatomyFacing, { webp: RasterAsset; png: RasterAsset }>> = {
  male: {
    front: { webp: maleFrontCeramic, png: maleFrontCeramicPng },
    back: { webp: maleBackCeramic, png: maleBackCeramicPng },
  },
  female: {
    front: { webp: femaleFrontCeramic, png: femaleFrontCeramicPng },
    back: { webp: femaleBackCeramic, png: femaleBackCeramicPng },
  },
};

type MaskTable = Partial<Record<KitGroup, RasterAsset>>;

const MALE_FRONT: MaskTable = {
  chest: mfChest,
  shoulders: mfShoulders,
  biceps: mfBiceps,
  forearms: mfForearms,
  abs: mfAbs,
  obliques: mfObliques,
  quads: mfQuads,
  adductors: mfAdductors,
  calves: mfCalves,
};
const MALE_BACK: MaskTable = {
  traps: mbTraps,
  shoulders: mbShoulders,
  upper_back: mbUpperBack,
  lats: mbLats,
  lower_back: mbLowerBack,
  triceps: mbTriceps,
  forearms: mbForearms,
  glutes: mbGlutes,
  hamstrings: mbHamstrings,
  calves: mbCalves,
};
const FEMALE_FRONT: MaskTable = {
  chest: ffChest,
  shoulders: ffShoulders,
  biceps: ffBiceps,
  forearms: ffForearms,
  abs: ffAbs,
  obliques: ffObliques,
  quads: ffQuads,
  adductors: ffAdductors,
  calves: ffCalves,
};
const FEMALE_BACK: MaskTable = {
  traps: fbTraps,
  shoulders: fbShoulders,
  upper_back: fbUpperBack,
  lats: fbLats,
  lower_back: fbLowerBack,
  triceps: fbTriceps,
  forearms: fbForearms,
  glutes: fbGlutes,
  hamstrings: fbHamstrings,
  calves: fbCalves,
};

const MASKS: Record<BodyModelChoice, Record<AnatomyFacing, MaskTable>> = {
  male: { front: MALE_FRONT, back: MALE_BACK },
  female: { front: FEMALE_FRONT, back: FEMALE_BACK },
};

export function kitBaseAsset(
  sex: BodyModelChoice,
  facing: AnatomyFacing,
  preferPng = false,
): RasterAsset {
  const entry = BASES[sex][facing];
  return preferPng ? entry.png : entry.webp;
}

export function kitMaskAsset(
  sex: BodyModelChoice,
  facing: AnatomyFacing,
  group: KitGroup,
): RasterAsset | null {
  return MASKS[sex][facing][group] ?? null;
}

export type KitHitGroup = {
  view: AnatomyFacing;
  group: KitGroup;
  paths: string[];
  center?: number;
};

export const KIT_HIT_PATHS = hitPathsJson as Record<BodyModelChoice, KitHitGroup[]>;
