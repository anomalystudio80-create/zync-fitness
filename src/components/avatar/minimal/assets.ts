/**
 * Minimal v2 body-map assets: WebP bases + greyscale masks + manifest.
 * Paths are relative to this file so Metro can resolve them.
 */
import type { MuscleGroup } from "@/lib/muscles";

import manifestJson from "../../../../assets/body-map/minimal/manifest.json";

import maleFrontBase2 from "../../../../assets/body-map/minimal/bases/male_front_2x.webp";
import maleFrontBase3 from "../../../../assets/body-map/minimal/bases/male_front_3x.webp";
import maleBackBase2 from "../../../../assets/body-map/minimal/bases/male_back_2x.webp";
import maleBackBase3 from "../../../../assets/body-map/minimal/bases/male_back_3x.webp";
import femaleFrontBase2 from "../../../../assets/body-map/minimal/bases/female_front_2x.webp";
import femaleFrontBase3 from "../../../../assets/body-map/minimal/bases/female_front_3x.webp";
import femaleBackBase2 from "../../../../assets/body-map/minimal/bases/female_back_2x.webp";
import femaleBackBase3 from "../../../../assets/body-map/minimal/bases/female_back_3x.webp";

/** @2x PNG bases for Expo web Image stack (RN-web WebP decode is unreliable). */
import maleFrontBase2Png from "../../../../assets/body-map/minimal/bases/male_front_2x.png";
import maleBackBase2Png from "../../../../assets/body-map/minimal/bases/male_back_2x.png";
import femaleFrontBase2Png from "../../../../assets/body-map/minimal/bases/female_front_2x.png";
import femaleBackBase2Png from "../../../../assets/body-map/minimal/bases/female_back_2x.png";

import mfChest2 from "../../../../assets/body-map/minimal/masks/male_front_2x/chest.png";
import mfBack2 from "../../../../assets/body-map/minimal/masks/male_front_2x/back.png";
import mfLats2 from "../../../../assets/body-map/minimal/masks/male_front_2x/lats.png";
import mfShoulders2 from "../../../../assets/body-map/minimal/masks/male_front_2x/shoulders.png";
import mfBiceps2 from "../../../../assets/body-map/minimal/masks/male_front_2x/biceps.png";
import mfTriceps2 from "../../../../assets/body-map/minimal/masks/male_front_2x/triceps.png";
import mfForearms2 from "../../../../assets/body-map/minimal/masks/male_front_2x/forearms.png";
import mfCore2 from "../../../../assets/body-map/minimal/masks/male_front_2x/core.png";
import mfGlutes2 from "../../../../assets/body-map/minimal/masks/male_front_2x/glutes.png";
import mfQuads2 from "../../../../assets/body-map/minimal/masks/male_front_2x/quads.png";
import mfHamstrings2 from "../../../../assets/body-map/minimal/masks/male_front_2x/hamstrings.png";
import mfCalves2 from "../../../../assets/body-map/minimal/masks/male_front_2x/calves.png";

import mfChest3 from "../../../../assets/body-map/minimal/masks/male_front_3x/chest.png";
import mfBack3 from "../../../../assets/body-map/minimal/masks/male_front_3x/back.png";
import mfLats3 from "../../../../assets/body-map/minimal/masks/male_front_3x/lats.png";
import mfShoulders3 from "../../../../assets/body-map/minimal/masks/male_front_3x/shoulders.png";
import mfBiceps3 from "../../../../assets/body-map/minimal/masks/male_front_3x/biceps.png";
import mfTriceps3 from "../../../../assets/body-map/minimal/masks/male_front_3x/triceps.png";
import mfForearms3 from "../../../../assets/body-map/minimal/masks/male_front_3x/forearms.png";
import mfCore3 from "../../../../assets/body-map/minimal/masks/male_front_3x/core.png";
import mfGlutes3 from "../../../../assets/body-map/minimal/masks/male_front_3x/glutes.png";
import mfQuads3 from "../../../../assets/body-map/minimal/masks/male_front_3x/quads.png";
import mfHamstrings3 from "../../../../assets/body-map/minimal/masks/male_front_3x/hamstrings.png";
import mfCalves3 from "../../../../assets/body-map/minimal/masks/male_front_3x/calves.png";

import mbChest2 from "../../../../assets/body-map/minimal/masks/male_back_2x/chest.png";
import mbBack2 from "../../../../assets/body-map/minimal/masks/male_back_2x/back.png";
import mbLats2 from "../../../../assets/body-map/minimal/masks/male_back_2x/lats.png";
import mbShoulders2 from "../../../../assets/body-map/minimal/masks/male_back_2x/shoulders.png";
import mbBiceps2 from "../../../../assets/body-map/minimal/masks/male_back_2x/biceps.png";
import mbTriceps2 from "../../../../assets/body-map/minimal/masks/male_back_2x/triceps.png";
import mbForearms2 from "../../../../assets/body-map/minimal/masks/male_back_2x/forearms.png";
import mbCore2 from "../../../../assets/body-map/minimal/masks/male_back_2x/core.png";
import mbGlutes2 from "../../../../assets/body-map/minimal/masks/male_back_2x/glutes.png";
import mbQuads2 from "../../../../assets/body-map/minimal/masks/male_back_2x/quads.png";
import mbHamstrings2 from "../../../../assets/body-map/minimal/masks/male_back_2x/hamstrings.png";
import mbCalves2 from "../../../../assets/body-map/minimal/masks/male_back_2x/calves.png";

import mbChest3 from "../../../../assets/body-map/minimal/masks/male_back_3x/chest.png";
import mbBack3 from "../../../../assets/body-map/minimal/masks/male_back_3x/back.png";
import mbLats3 from "../../../../assets/body-map/minimal/masks/male_back_3x/lats.png";
import mbShoulders3 from "../../../../assets/body-map/minimal/masks/male_back_3x/shoulders.png";
import mbBiceps3 from "../../../../assets/body-map/minimal/masks/male_back_3x/biceps.png";
import mbTriceps3 from "../../../../assets/body-map/minimal/masks/male_back_3x/triceps.png";
import mbForearms3 from "../../../../assets/body-map/minimal/masks/male_back_3x/forearms.png";
import mbCore3 from "../../../../assets/body-map/minimal/masks/male_back_3x/core.png";
import mbGlutes3 from "../../../../assets/body-map/minimal/masks/male_back_3x/glutes.png";
import mbQuads3 from "../../../../assets/body-map/minimal/masks/male_back_3x/quads.png";
import mbHamstrings3 from "../../../../assets/body-map/minimal/masks/male_back_3x/hamstrings.png";
import mbCalves3 from "../../../../assets/body-map/minimal/masks/male_back_3x/calves.png";

import ffChest2 from "../../../../assets/body-map/minimal/masks/female_front_2x/chest.png";
import ffBack2 from "../../../../assets/body-map/minimal/masks/female_front_2x/back.png";
import ffLats2 from "../../../../assets/body-map/minimal/masks/female_front_2x/lats.png";
import ffShoulders2 from "../../../../assets/body-map/minimal/masks/female_front_2x/shoulders.png";
import ffBiceps2 from "../../../../assets/body-map/minimal/masks/female_front_2x/biceps.png";
import ffTriceps2 from "../../../../assets/body-map/minimal/masks/female_front_2x/triceps.png";
import ffForearms2 from "../../../../assets/body-map/minimal/masks/female_front_2x/forearms.png";
import ffCore2 from "../../../../assets/body-map/minimal/masks/female_front_2x/core.png";
import ffGlutes2 from "../../../../assets/body-map/minimal/masks/female_front_2x/glutes.png";
import ffQuads2 from "../../../../assets/body-map/minimal/masks/female_front_2x/quads.png";
import ffHamstrings2 from "../../../../assets/body-map/minimal/masks/female_front_2x/hamstrings.png";
import ffCalves2 from "../../../../assets/body-map/minimal/masks/female_front_2x/calves.png";

import ffChest3 from "../../../../assets/body-map/minimal/masks/female_front_3x/chest.png";
import ffBack3 from "../../../../assets/body-map/minimal/masks/female_front_3x/back.png";
import ffLats3 from "../../../../assets/body-map/minimal/masks/female_front_3x/lats.png";
import ffShoulders3 from "../../../../assets/body-map/minimal/masks/female_front_3x/shoulders.png";
import ffBiceps3 from "../../../../assets/body-map/minimal/masks/female_front_3x/biceps.png";
import ffTriceps3 from "../../../../assets/body-map/minimal/masks/female_front_3x/triceps.png";
import ffForearms3 from "../../../../assets/body-map/minimal/masks/female_front_3x/forearms.png";
import ffCore3 from "../../../../assets/body-map/minimal/masks/female_front_3x/core.png";
import ffGlutes3 from "../../../../assets/body-map/minimal/masks/female_front_3x/glutes.png";
import ffQuads3 from "../../../../assets/body-map/minimal/masks/female_front_3x/quads.png";
import ffHamstrings3 from "../../../../assets/body-map/minimal/masks/female_front_3x/hamstrings.png";
import ffCalves3 from "../../../../assets/body-map/minimal/masks/female_front_3x/calves.png";

import fbChest2 from "../../../../assets/body-map/minimal/masks/female_back_2x/chest.png";
import fbBack2 from "../../../../assets/body-map/minimal/masks/female_back_2x/back.png";
import fbLats2 from "../../../../assets/body-map/minimal/masks/female_back_2x/lats.png";
import fbShoulders2 from "../../../../assets/body-map/minimal/masks/female_back_2x/shoulders.png";
import fbBiceps2 from "../../../../assets/body-map/minimal/masks/female_back_2x/biceps.png";
import fbTriceps2 from "../../../../assets/body-map/minimal/masks/female_back_2x/triceps.png";
import fbForearms2 from "../../../../assets/body-map/minimal/masks/female_back_2x/forearms.png";
import fbCore2 from "../../../../assets/body-map/minimal/masks/female_back_2x/core.png";
import fbGlutes2 from "../../../../assets/body-map/minimal/masks/female_back_2x/glutes.png";
import fbQuads2 from "../../../../assets/body-map/minimal/masks/female_back_2x/quads.png";
import fbHamstrings2 from "../../../../assets/body-map/minimal/masks/female_back_2x/hamstrings.png";
import fbCalves2 from "../../../../assets/body-map/minimal/masks/female_back_2x/calves.png";

import fbChest3 from "../../../../assets/body-map/minimal/masks/female_back_3x/chest.png";
import fbBack3 from "../../../../assets/body-map/minimal/masks/female_back_3x/back.png";
import fbLats3 from "../../../../assets/body-map/minimal/masks/female_back_3x/lats.png";
import fbShoulders3 from "../../../../assets/body-map/minimal/masks/female_back_3x/shoulders.png";
import fbBiceps3 from "../../../../assets/body-map/minimal/masks/female_back_3x/biceps.png";
import fbTriceps3 from "../../../../assets/body-map/minimal/masks/female_back_3x/triceps.png";
import fbForearms3 from "../../../../assets/body-map/minimal/masks/female_back_3x/forearms.png";
import fbCore3 from "../../../../assets/body-map/minimal/masks/female_back_3x/core.png";
import fbGlutes3 from "../../../../assets/body-map/minimal/masks/female_back_3x/glutes.png";
import fbQuads3 from "../../../../assets/body-map/minimal/masks/female_back_3x/quads.png";
import fbHamstrings3 from "../../../../assets/body-map/minimal/masks/female_back_3x/hamstrings.png";
import fbCalves3 from "../../../../assets/body-map/minimal/masks/female_back_3x/calves.png";

import type { MinimalViewId } from "@/components/avatar/minimal/hitMaps.generated";

export type PixelScale = "_2x" | "_3x";
export type RasterAsset = number | { uri: string; width?: number; height?: number };

export type MinimalManifest = typeof manifestJson;
export type MinimalZone = {
  visible: boolean;
  coverage: number;
  centroid: [number, number] | null;
  centroidImageLeft: [number, number] | null;
  centroidImageRight: [number, number] | null;
  bbox: [number, number, number, number] | null;
};

export const MINIMAL_MANIFEST = manifestJson as MinimalManifest;
export const MINIMAL_IDS = MINIMAL_MANIFEST.ids as readonly MuscleGroup[];

type MaskSet = Record<MuscleGroup, RasterAsset>;

const BASES: Record<MinimalViewId, Record<PixelScale, RasterAsset>> = {
  male_front: { "_2x": maleFrontBase2, "_3x": maleFrontBase3 },
  male_back: { "_2x": maleBackBase2, "_3x": maleBackBase3 },
  female_front: { "_2x": femaleFrontBase2, "_3x": femaleFrontBase3 },
  female_back: { "_2x": femaleBackBase2, "_3x": femaleBackBase3 },
};

const BASES_PNG_2X: Record<MinimalViewId, RasterAsset> = {
  male_front: maleFrontBase2Png,
  male_back: maleBackBase2Png,
  female_front: femaleFrontBase2Png,
  female_back: femaleBackBase2Png,
};

const MASKS: Record<MinimalViewId, Record<PixelScale, MaskSet>> = {
  male_front: {
    "_2x": {
      chest: mfChest2, back: mfBack2, lats: mfLats2, shoulders: mfShoulders2,
      biceps: mfBiceps2, triceps: mfTriceps2, forearms: mfForearms2, core: mfCore2,
      glutes: mfGlutes2, quads: mfQuads2, hamstrings: mfHamstrings2, calves: mfCalves2,
    },
    "_3x": {
      chest: mfChest3, back: mfBack3, lats: mfLats3, shoulders: mfShoulders3,
      biceps: mfBiceps3, triceps: mfTriceps3, forearms: mfForearms3, core: mfCore3,
      glutes: mfGlutes3, quads: mfQuads3, hamstrings: mfHamstrings3, calves: mfCalves3,
    },
  },
  male_back: {
    "_2x": {
      chest: mbChest2, back: mbBack2, lats: mbLats2, shoulders: mbShoulders2,
      biceps: mbBiceps2, triceps: mbTriceps2, forearms: mbForearms2, core: mbCore2,
      glutes: mbGlutes2, quads: mbQuads2, hamstrings: mbHamstrings2, calves: mbCalves2,
    },
    "_3x": {
      chest: mbChest3, back: mbBack3, lats: mbLats3, shoulders: mbShoulders3,
      biceps: mbBiceps3, triceps: mbTriceps3, forearms: mbForearms3, core: mbCore3,
      glutes: mbGlutes3, quads: mbQuads3, hamstrings: mbHamstrings3, calves: mbCalves3,
    },
  },
  female_front: {
    "_2x": {
      chest: ffChest2, back: ffBack2, lats: ffLats2, shoulders: ffShoulders2,
      biceps: ffBiceps2, triceps: ffTriceps2, forearms: ffForearms2, core: ffCore2,
      glutes: ffGlutes2, quads: ffQuads2, hamstrings: ffHamstrings2, calves: ffCalves2,
    },
    "_3x": {
      chest: ffChest3, back: ffBack3, lats: ffLats3, shoulders: ffShoulders3,
      biceps: ffBiceps3, triceps: ffTriceps3, forearms: ffForearms3, core: ffCore3,
      glutes: ffGlutes3, quads: ffQuads3, hamstrings: ffHamstrings3, calves: ffCalves3,
    },
  },
  female_back: {
    "_2x": {
      chest: fbChest2, back: fbBack2, lats: fbLats2, shoulders: fbShoulders2,
      biceps: fbBiceps2, triceps: fbTriceps2, forearms: fbForearms2, core: fbCore2,
      glutes: fbGlutes2, quads: fbQuads2, hamstrings: fbHamstrings2, calves: fbCalves2,
    },
    "_3x": {
      chest: fbChest3, back: fbBack3, lats: fbLats3, shoulders: fbShoulders3,
      biceps: fbBiceps3, triceps: fbTriceps3, forearms: fbForearms3, core: fbCore3,
      glutes: fbGlutes3, quads: fbQuads3, hamstrings: fbHamstrings3, calves: fbCalves3,
    },
  },
};

export function viewId(model: "male" | "female", facing: "front" | "back"): MinimalViewId {
  return `${model}_${facing}` as MinimalViewId;
}

export function pixelScale(pixelRatio: number): PixelScale {
  return pixelRatio >= 2.5 ? "_3x" : "_2x";
}

export function baseAsset(view: MinimalViewId, scale: PixelScale, opts?: { png?: boolean }): RasterAsset {
  if (opts?.png) return BASES_PNG_2X[view];
  return BASES[view][scale];
}

export function maskAsset(view: MinimalViewId, scale: PixelScale, muscle: MuscleGroup): RasterAsset {
  return MASKS[view][scale][muscle];
}

export function viewZones(view: MinimalViewId): Record<string, MinimalZone> {
  return MINIMAL_MANIFEST.views[view].zones as unknown as Record<string, MinimalZone>;
}

export function visibleMuscles(view: MinimalViewId): MuscleGroup[] {
  const zones = viewZones(view);
  return MINIMAL_IDS.filter((id) => zones[id]?.visible);
}

export function artSize(scale: PixelScale): { width: number; height: number } {
  // Pack manifest keeps @2x/@3x keys; runtime files use _2x/_3x so Metro
  // does not treat them as density suffixes of a missing base name.
  const key = scale === "_3x" ? "@3x" : "@2x";
  return MINIMAL_MANIFEST.sizes[key];
}
