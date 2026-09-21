import { FATIGUE } from "@/lib/fatigue";
import { HEAT_GRADIENT } from "@/lib/theme";

export type Heat = {
  color: string;
  emissive: string;
  emissiveIntensity: number;
};

/** Structural parts (head, pelvis) that never fatigue. */
export const FRAME_HEAT: Heat = {
  color: "#2C2E3A",
  emissive: "#000000",
  emissiveIntensity: 0,
};

/**
 * Maps a fatigue reading onto the heatmap. Shared by the 3D meshes and the
 * iOS 2D silhouette so the two never disagree about what "hot" looks like.
 *
 * Above 50 a muscle glows red/orange. Between the fresh ceiling and that
 * threshold we add a small amber tint so recovering muscles are distinguishable
 * from genuinely fresh ones.
 */
export function muscleHeat(fatigueLevel: number): Heat {
  const fatigue = Math.min(100, Math.max(0, fatigueLevel));

  if (fatigue > FATIGUE.HEATMAP) {
    const t = (fatigue - FATIGUE.HEATMAP) / (100 - FATIGUE.HEATMAP);
    return {
      color: mixHex(HEAT_GRADIENT.warm, HEAT_GRADIENT.hot, t),
      emissive: HEAT_GRADIENT.hot,
      emissiveIntensity: 0.65 + t * 1.05,
    };
  }

  if (fatigue > FATIGUE.FRESH_MAX) {
    const t = (fatigue - FATIGUE.FRESH_MAX) / (FATIGUE.HEATMAP - FATIGUE.FRESH_MAX);
    return {
      color: mixHex(HEAT_GRADIENT.cool, HEAT_GRADIENT.warm, t * 0.85),
      emissive: HEAT_GRADIENT.warm,
      emissiveIntensity: 0.16 + t * 0.28,
    };
  }

  return {
    color: HEAT_GRADIENT.cool,
    emissive: "#000000",
    emissiveIntensity: 0,
  };
}

const COOKED_DEEP = "#5C0A0A";

/**
 * SVG body-map paint. Fatigue still wins over a target pin.
 * Fresh = steel with a glow stroke; recovering/targeted = orange; cooked = dark red.
 */
export function svgMusclePaint(
  fatigueLevel: number,
  targeted = false,
): {
  fill: string;
  fillOpacity: number;
  stroke: string;
  strokeWidth: number;
} {
  const fatigue = Math.min(100, Math.max(0, fatigueLevel));

  if (fatigue > FATIGUE.HEATMAP) {
    const t = (fatigue - FATIGUE.HEATMAP) / (100 - FATIGUE.HEATMAP);
    return {
      fill: mixHex(HEAT_GRADIENT.hot, COOKED_DEEP, 0.35 + t * 0.55),
      fillOpacity: 0.96,
      stroke: HEAT_GRADIENT.hot,
      strokeWidth: 1.35,
    };
  }

  if (targeted || fatigue > FATIGUE.FRESH_MAX) {
    const recovering =
      fatigue > FATIGUE.FRESH_MAX
        ? mixHex(HEAT_GRADIENT.cool, HEAT_GRADIENT.warm, 0.75)
        : HEAT_GRADIENT.warm;
    return {
      fill: targeted ? HEAT_GRADIENT.warm : recovering,
      fillOpacity: 0.92,
      stroke: HEAT_GRADIENT.warm,
      strokeWidth: targeted ? 2.2 : 1.4,
    };
  }

  return {
    fill: HEAT_GRADIENT.cool,
    fillOpacity: 0.4,
    stroke: HEAT_GRADIENT.cool,
    strokeWidth: 1.7,
  };
}

export function mixHex(from: string, to: string, amount: number): string {
  const t = Math.min(1, Math.max(0, amount));
  const a = hexToRgb(from);
  const b = hexToRgb(to);
  return rgbToHex(
    Math.round(a.r + (b.r - a.r) * t),
    Math.round(a.g + (b.g - a.g) * t),
    Math.round(a.b + (b.b - a.b) * t),
  );
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const raw = hex.replace("#", "");
  const value = Number.parseInt(raw.length === 3 ? raw.replace(/./g, "$&$&") : raw, 16);
  return {
    r: (value >> 16) & 255,
    g: (value >> 8) & 255,
    b: value & 255,
  };
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (channel: number) =>
    Math.min(255, Math.max(0, channel)).toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}
