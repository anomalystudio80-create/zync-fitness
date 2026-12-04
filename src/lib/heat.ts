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
 * Body-map heat ramp, keyed by fatigue (recovery = 100 - fatigue). The anatomy
 * underneath is graphite, so this colour is laid over it at `opacity` and the
 * shading reads through. Stops sit on the shared FATIGUE thresholds:
 *  - up to FRESH_MAX: a faint cool sheen, i.e. "listo"
 *  - FRESH_MAX → AI_AVOID: amber into brand orange
 *  - AI_AVOID → 100: orange into ember, then a deeper ember
 * Interpolated, never bucketed, so 51 and 99 no longer look the same.
 */
export const HEAT_RAMP = {
  fatigue: [0, FATIGUE.FRESH_MAX - 10, FATIGUE.FRESH_MAX, FATIGUE.HEATMAP, FATIGUE.AI_AVOID, 82, 100],
  color: ["#A9BEE6", "#A9BEE6", "#FFB020", "#FF8A1A", ZYNC.orange, ZYNC.ember, "#E3203A"],
  opacity: [0.16, 0.12, 0.5, 0.66, 0.76, 0.84, 0.9],
} as const;

/**
 * Same ramp for a muscle pinned to today's plan. Fresh pinned muscles paint
 * steel; once fatigue passes FRESH_MAX the heat colours take over (fatigue wins).
 */
export const TARGET_RAMP = {
  fatigue: HEAT_RAMP.fatigue,
  color: [ZYNC.steel, ZYNC.steel, "#FFB020", "#FF8A1A", ZYNC.orange, ZYNC.ember, "#E3203A"],
  opacity: [0.5, 0.46, 0.5, 0.66, 0.76, 0.84, 0.9],
} as const;

/** Mid-tone of the graphite anatomy; what the heat colour is composited over. */
export const GRAPHITE = {
  shadow: "#0F1016",
  mid: "#2F3342",
  light: "#646C88",
} as const;

export type HeatPaint = { color: string; opacity: number };

/**
 * JS twin of the worklet in AnatomyAvatar (Reanimated `interpolateColor` with
 * gamma 1 is the same linear RGB mix), used for the legend, chips and tests.
 */
export function heatPaint(fatigueLevel: number, targeted = false): HeatPaint {
  const ramp = targeted ? TARGET_RAMP : HEAT_RAMP;
  const fatigue = Math.min(100, Math.max(0, Number.isFinite(fatigueLevel) ? fatigueLevel : 0));
  const stops = ramp.fatigue;
  let index = stops.length - 2;
  for (let i = 0; i < stops.length - 1; i += 1) {
    if (fatigue <= stops[i + 1]) {
      index = i;
      break;
    }
  }
  const span = stops[index + 1] - stops[index];
  const t = span > 0 ? (fatigue - stops[index]) / span : 0;
  return {
    color: mixHex(ramp.color[index], ramp.color[index + 1], t),
    opacity: ramp.opacity[index] + (ramp.opacity[index + 1] - ramp.opacity[index]) * t,
  };
}

/** The colour a muscle actually shows: heat laid over the graphite mid-tone. */
export function heatSwatch(fatigueLevel: number, targeted = false): string {
  const paint = heatPaint(fatigueLevel, targeted);
  return mixHex(GRAPHITE.mid, paint.color, paint.opacity);
}

/**
 * Legend gradient, left = 0 % recovered, right = 100 %. Sampled from the same
 * ramp the body uses, so the bar cannot drift from what is drawn.
 */
export function heatLegendStops(samples = 11): { offset: number; color: string }[] {
  const count = Math.max(2, Math.round(samples));
  return Array.from({ length: count }, (_, i) => {
    const offset = i / (count - 1);
    return { offset, color: heatSwatch(100 - offset * 100) };
  });
}

/**
 * Re-tints the traced anatomy (drawn in brand blues) to graphite, keeping each
 * colour's relative brightness so the muscle shading and depth survive.
 */
export function graphiteFor(color: string): string {
  const rgb = parseColor(color);
  if (!rgb) return color;
  const luminance = 0.2126 * rgb.r + 0.7152 * rgb.g + 0.0722 * rgb.b;
  const t = Math.min(1, Math.max(0, (luminance - 30) / 160));
  const eased = Math.pow(t, 0.9);
  return eased < 0.5
    ? mixHex(GRAPHITE.shadow, GRAPHITE.mid, eased * 2)
    : mixHex(GRAPHITE.mid, GRAPHITE.light, (eased - 0.5) * 2);
}

function parseColor(color: string): { r: number; g: number; b: number } | null {
  const rgb = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(color.trim());
  if (rgb) return { r: Number(rgb[1]), g: Number(rgb[2]), b: Number(rgb[3]) };
  if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(color.trim())) return hexToRgb(color.trim());
  return null;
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
