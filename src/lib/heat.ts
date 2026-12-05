import { FATIGUE } from "@/lib/fatigue";
import { HEAT_GRADIENT, ZYNC } from "@/lib/theme";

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

/**
 * Body-map palette. The figure is smoky glass on obsidian with a cyan-white
 * rim; muscles sit on it as their own crisp shapes.
 */
export const BODY_GLASS = {
  top: "#303A48",
  mid: "#1E252F",
  bottom: "#12161D",
  rim: "#C9F4FF",
  glow: "#58DCFF",
  line: "#D8F7FF",
  cyan: "#3FD9F5",
  frost: "#DDF6FF",
  frostBright: "#F1FCFF",
  amber: "#FFB020",
} as const;

/**
 * Muscle fill by fatigue (recovery = 100 - fatigue). Stops sit on the shared
 * FATIGUE thresholds:
 *  - up to FRESH_MAX: no fill — the raster base shows through ("listo")
 *  - FRESH_MAX to AI_AVOID: amber into brand orange, i.e. "recuperando"
 *  - above AI_AVOID: Zync orange at ~85% with a crisp outline, i.e. "fatigado"
 * Interpolated between stops, never bucketed.
 */
export const HEAT_RAMP = {
  fatigue: [0, FATIGUE.FRESH_MAX - 1, FATIGUE.FRESH_MAX, FATIGUE.HEATMAP, FATIGUE.AI_AVOID, 100],
  color: [BODY_GLASS.amber, BODY_GLASS.amber, BODY_GLASS.amber, "#FF8A1A", ZYNC.orange, ZYNC.orange],
  opacity: [0, 0, 0.72, 0.8, 0.85, 0.85],
} as const;

/**
 * Same ramp for a muscle pinned to today's plan: a recovered pinned muscle is
 * steel frost so protocol targets still read on the map. Once fatigue reaches
 * FRESH_MAX the heat colours take over (fatigue wins over the pin).
 */
export const TARGET_RAMP = {
  fatigue: HEAT_RAMP.fatigue,
  color: [BODY_GLASS.frostBright, BODY_GLASS.frostBright, BODY_GLASS.amber, "#FF8A1A", ZYNC.orange, ZYNC.orange],
  opacity: [0.55, 0.55, 0.72, 0.8, 0.85, 0.85],
} as const;

/** Outline drawn on every muscle's own edge: a lighter tint of its fill. */
export const OUTLINE_RAMP = {
  fatigue: HEAT_RAMP.fatigue,
  color: ["#FFD98A", "#FFD98A", "#FFD98A", "#FFC08A", "#FFA970", "#FFB98C"],
  opacity: [0, 0, 0.95, 0.95, 1, 1],
} as const;

export type HeatPaint = { color: string; opacity: number };

type Ramp = { fatigue: readonly number[]; color: readonly string[]; opacity: readonly number[] };

function sampleRamp(ramp: Ramp, fatigueLevel: number): HeatPaint {
  const fatigue = Math.min(100, Math.max(0, Number.isFinite(fatigueLevel) ? fatigueLevel : 0));
  const stops = ramp.fatigue;
  let index = stops.length - 2;
  for (let i = 0; i < stops.length - 1; i += 1) {
    if (fatigue <= (stops[i + 1] as number)) {
      index = i;
      break;
    }
  }
  const from = stops[index] as number;
  const span = (stops[index + 1] as number) - from;
  const t = span > 0 ? (fatigue - from) / span : 0;
  const a = ramp.opacity[index] as number;
  const b = ramp.opacity[index + 1] as number;
  return {
    color: mixHex(ramp.color[index] as string, ramp.color[index + 1] as string, t),
    opacity: a + (b - a) * t,
  };
}

/**
 * JS twin of the worklet in AnatomyAvatar (Reanimated `interpolateColor` with
 * gamma 1 is the same linear RGB mix), used for the legend, chips and tests.
 */
export function heatPaint(fatigueLevel: number, targeted = false): HeatPaint {
  return sampleRamp(targeted ? TARGET_RAMP : HEAT_RAMP, fatigueLevel);
}

export function heatOutline(fatigueLevel: number): HeatPaint {
  return sampleRamp(OUTLINE_RAMP, fatigueLevel);
}

/** The colour a muscle actually shows: its fill laid over the glass body. */
export function heatSwatch(fatigueLevel: number, targeted = false): string {
  const paint = heatPaint(fatigueLevel, targeted);
  return mixHex(BODY_GLASS.mid, paint.color, paint.opacity);
}

/** Legend dots, drawn with the same paint as the muscles they describe. */
export function heatLegend(): { key: "fatigued" | "recovering" | "ready"; fill: string; outline: string }[] {
  const sample = (fatigue: number) => ({ fill: heatSwatch(fatigue), outline: heatOutline(fatigue).color });
  return [
    { key: "fatigued", ...sample(100) },
    { key: "recovering", ...sample(FATIGUE.FRESH_MAX) },
    { key: "ready", ...sample(0) },
  ];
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
