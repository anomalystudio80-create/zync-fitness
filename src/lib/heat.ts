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
 * 2D silhouette so the two never disagree about what "hot" looks like.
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
 * Backlit silhouette palette. The figure is matte charcoal on obsidian with a
 * warm orange backlight; region glows sit inside the body as soft translucent
 * washes (no hard muscle outlines).
 */
export const BODY_GLASS = {
  top: "#2A2C34",
  mid: "#1A1C22",
  bottom: "#12131A",
  rim: "#FF8A4A",
  glow: "#FF5C00",
  line: "#FFB070",
  cyan: "#0A84FF",
  frost: "#4A6A88",
  frostBright: "#6A8AA8",
  amber: "#FFB020",
} as const;

/**
 * Soft internal glow by fatigue (recovery = 100 - fatigue). Stops sit on the
 * shared FATIGUE thresholds:
 *  - up to FRESH_MAX: no glow ("listo")
 *  - FRESH_MAX to AI_AVOID: weaker amber ("recuperando")
 *  - above AI_AVOID: stronger translucent red-orange ("fatigado")
 * Interpolated between stops, never bucketed. Opacities stay translucent.
 */
export const HEAT_RAMP = {
  fatigue: [0, FATIGUE.FRESH_MAX - 1, FATIGUE.FRESH_MAX, FATIGUE.HEATMAP, FATIGUE.AI_AVOID, 100],
  color: [BODY_GLASS.amber, BODY_GLASS.amber, BODY_GLASS.amber, "#FF8A1A", ZYNC.orange, "#FF453A"],
  opacity: [0, 0, 0.36, 0.46, 0.58, 0.66],
} as const;

/**
 * Body-map-only ramp (minimal v3). Recovering is much subtler; no 1.45 strength.
 * Legends/chips elsewhere keep {@link HEAT_RAMP}.
 */
export const HEAT_RAMP_V3 = {
  fatigue: [0, 34.99, 35, 49.99, 50, 59.99, 60, 100],
  color: ["#F4BC74", "#F4BC74", "#F4BC74", "#F2A85C", "#FF8A1A", "#FF6A0A", "#FF5C00", "#FF453A"],
  opacity: [0, 0, 0.18, 0.25, 0.45, 0.56, 0.66, 0.8],
} as const;

/**
 * Protocol pin on a recovered muscle: faint steel wash. Once fatigue reaches
 * FRESH_MAX the heat colours take over (fatigue wins over the pin).
 */
export const TARGET_RAMP = {
  fatigue: HEAT_RAMP.fatigue,
  color: [BODY_GLASS.frostBright, BODY_GLASS.frostBright, BODY_GLASS.amber, "#FF8A1A", ZYNC.orange, "#FF453A"],
  opacity: [0.28, 0.28, 0.36, 0.46, 0.58, 0.66],
} as const;

/** Soft rim of a glowing region — kept very light; backlit look avoids hard strokes. */
export const OUTLINE_RAMP = {
  fatigue: HEAT_RAMP.fatigue,
  color: ["#FFD98A", "#FFD98A", "#FFD98A", "#FFC08A", "#FFA970", "#FFB98C"],
  opacity: [0, 0, 0.18, 0.22, 0.28, 0.32],
} as const;

export type HeatPaint = { color: string; opacity: number };

/** Per-band compositing knobs for the minimal v3 body map (INTEGRATION.md). */
export type BodyMapBandStyle = {
  maskPower: number;
  formFloor: number;
  formGain: number;
  glowSigmaPt: number;
  glowAlpha: number;
  coreAlpha: number;
};

export type BodyMapPaint = HeatPaint & BodyMapBandStyle & { pulse: boolean; targeted: boolean };

const BAND_STYLE: Record<"recovering" | "loaded" | "cooked" | "targeted", BodyMapBandStyle> = {
  recovering: { maskPower: 2, formFloor: 0.25, formGain: 2.6, glowSigmaPt: 6, glowAlpha: 0.28, coreAlpha: 0 },
  loaded: { maskPower: 1.3, formFloor: 0.55, formGain: 1.6, glowSigmaPt: 11, glowAlpha: 0.45, coreAlpha: 0.06 },
  cooked: { maskPower: 1, formFloor: 0.45, formGain: 2, glowSigmaPt: 16, glowAlpha: 0.65, coreAlpha: 0.12 },
  targeted: { maskPower: 1.6, formFloor: 0.7, formGain: 1.2, glowSigmaPt: 6, glowAlpha: 0.22, coreAlpha: 0 },
};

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

/**
 * Body-map paint from HEAT_RAMP_V3 + band form/glow settings.
 * Ready + targeted → steel; ready alone → null opacity (caller skips draw).
 */
export function bodyMapPaint(fatigueLevel: number, targeted = false): BodyMapPaint | null {
  const fatigue = Math.min(100, Math.max(0, Number.isFinite(fatigueLevel) ? fatigueLevel : 0));
  if (fatigue <= FATIGUE.FRESH_MAX) {
    if (!targeted) return null;
    return {
      color: "#6A8AA8",
      opacity: 0.3,
      pulse: false,
      targeted: true,
      ...BAND_STYLE.targeted,
    };
  }
  const paint = sampleRamp(HEAT_RAMP_V3, fatigue);
  const band =
    fatigue > FATIGUE.AI_AVOID ? "cooked" : fatigue > FATIGUE.HEATMAP ? "loaded" : "recovering";
  return {
    ...paint,
    pulse: fatigue > FATIGUE.AI_AVOID,
    targeted: false,
    ...BAND_STYLE[band],
  };
}

export function heatOutline(fatigueLevel: number): HeatPaint {
  return sampleRamp(OUTLINE_RAMP, fatigueLevel);
}

/** The colour a region actually shows: its glow laid over the charcoal body. */
export function heatSwatch(fatigueLevel: number, targeted = false): string {
  const paint = heatPaint(fatigueLevel, targeted);
  return mixHex(BODY_GLASS.mid, paint.color, paint.opacity);
}

/** Legend dots, drawn with the same paint as the regions they describe. */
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
