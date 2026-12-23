import type { ImageSourcePropType } from "react-native";

import { SPLIT_VISUAL, hexAlpha, type SplitVisual } from "@/lib/routines/splitVisual";
import type { SplitKind } from "@/lib/routines/types";
import { ZYNC } from "@/lib/theme";

import fullBodyMascot from "../../assets/mascot-splits/full_body.webp";

/** Theme id: a real split, or brand fallback when no active split. */
export type SplitThemeId = SplitKind | "brand";

export type SplitTheme = {
  id: SplitThemeId;
  a: string;
  b: string;
  deep: string;
  /** Accent lightened for text/outlines on obsidian. */
  hi: string;
  /** Text/icon on solid a→b fills. */
  on: string;
  mid: string;
  /** 6-step single-hue ramp for charts (bright → dark/neutral). */
  ramp: string[];
  mascot: ImageSourcePropType;
  ghost: string;
  heroGradient: [string, string, string];
  bgMesh: [string, string, string];
};

/** Brand orange stays for high-level CTAs only (Hoy start, paywall, onboarding). */
export const V5 = {
  cta: ["#FF7A1A", ZYNC.orange, ZYNC.ember] as const,
  ctaOnHero: ZYNC.obsidian,
  /**
   * In-session CTAs (Serie hecha, Listo siguiente serie): neutral glass/graphite
   * so they never clash with warm split themes. Optional accent border via `hi`.
   */
  ctaNeutral: {
    fill: "rgba(255,255,255,0.10)",
    fillStrong: "rgba(255,255,255,0.14)",
    border: "rgba(255,255,255,0.22)",
    label: "#FFFFFF",
  },
  glass: {
    fill: "rgba(255,255,255,0.10)",
    border: "rgba(255,255,255,0.18)",
  },
  panel: "rgba(28,30,38,0.86)",
  dock: ["transparent", "rgba(18,19,26,0.92)"] as const,
  muted: "#5C6478",
} as const;

/** Single source of truth: cleaned v5 split-card tokens (+ brand fallback). */
export const SPLIT_THEMES: Record<SplitThemeId, SplitTheme> = {
  brand: makeThemeFromVisual("brand", {
    a: ZYNC.orange,
    b: "#FF9E2C",
    deep: "#3A1400",
    ghostWord: "ZYNC",
    mascot: fullBodyMascot,
  }),
  full_body: makeThemeFromVisual("full_body", SPLIT_VISUAL.full_body),
  upper_lower: makeThemeFromVisual("upper_lower", SPLIT_VISUAL.upper_lower),
  ppl_3: makeThemeFromVisual("ppl_3", SPLIT_VISUAL.ppl_3),
  ppl_6: makeThemeFromVisual("ppl_6", SPLIT_VISUAL.ppl_6),
  arnold: makeThemeFromVisual("arnold", SPLIT_VISUAL.arnold),
  bro: makeThemeFromVisual("bro", SPLIT_VISUAL.bro),
  phul: makeThemeFromVisual("phul", SPLIT_VISUAL.phul),
};

export function makeTheme(id: SplitThemeId | null | undefined): SplitTheme {
  if (!id || id === "brand") return SPLIT_THEMES.brand;
  return SPLIT_THEMES[id] ?? SPLIT_THEMES.brand;
}

/** Resolve theme for an active routine splitKind (`custom` → brand). */
export function themeForSplitKind(kind: SplitKind | "custom" | null | undefined): SplitTheme {
  if (!kind || kind === "custom") return SPLIT_THEMES.brand;
  return makeTheme(kind);
}

/** Three-stop accent gradient for bubbles, coach mark, send button (split-driven). */
export function splitAccentGradient(theme: SplitTheme): readonly [string, string, string] {
  return [mixHex(theme.a, "#FFFFFF", 0.18), theme.a, mixHex(theme.a, theme.deep, 0.35)];
}

/**
 * Legacy peek allowance — heroes now keep the full figure inside the card
 * (`overflow: "hidden"`). Kept at 0 so callers that still reference it don't
 * reserve empty space above the card.
 */
export const HERO_MASCOT_BREAKOUT = 0;

/**
 * Hoy / Rutinas hero mascot frame per pose. Wide props (PHUL barbell, PPL bar)
 * scale down and tuck in (`right ≥ 4`) so equipment never leaves the card.
 * `top` is relative to the card (mascot lives inside the clipped gradient).
 */
export type HoyMascotLayout = {
  width: number;
  height: number;
  right: number;
  top: number;
  /** `paddingRight` on the title/chips column. */
  textInset: number;
  /**
   * Fraction of the asset width to clip from the left (0–0.45). Crops
   * protruding bars/plates while keeping the figure in frame.
   */
  cropLeft?: number;
};

/** Clearance between mascot bottom (feet / floor glow) and the first CTA. */
export const HERO_MASCOT_BUTTON_GAP = 10;

const HOY_MASCOT_DEFAULT: HoyMascotLayout = {
  width: 112,
  height: 108,
  right: 14,
  top: 28,
  textInset: 116,
};

export const HOY_MASCOT_LAYOUT: Record<SplitThemeId, HoyMascotLayout> = {
  brand: HOY_MASCOT_DEFAULT,
  // Mid-right in the title/chips band — short enough to clear the first CTA.
  full_body: { width: 112, height: 108, right: 14, top: 28, textInset: 118 },
  upper_lower: { width: 104, height: 100, right: 16, top: 30, textInset: 124, cropLeft: 0.08 },
  ppl_3: { width: 100, height: 96, right: 18, top: 32, textInset: 128, cropLeft: 0.14 },
  ppl_6: { width: 100, height: 96, right: 18, top: 32, textInset: 128, cropLeft: 0.14 },
  arnold: { width: 108, height: 104, right: 16, top: 28, textInset: 124 },
  bro: { width: 106, height: 102, right: 14, top: 28, textInset: 112 },
  // Smaller frame + stronger left crop so the right plate clears the card edge.
  phul: { width: 96, height: 96, right: 28, top: 30, textInset: 148, cropLeft: 0.4 },
};

/**
 * Mis rutinas active card — large right-half figure (mock-v2). Crops at the
 * card edge; feet clear the weekday/Editar row via fitMascotAboveActions.
 */
const RUTINAS_MASCOT_DEFAULT: HoyMascotLayout = {
  width: 188,
  height: 228,
  right: -18,
  top: 2,
  textInset: 168,
};

export const RUTINAS_MASCOT_LAYOUT: Record<SplitThemeId, HoyMascotLayout> = {
  brand: RUTINAS_MASCOT_DEFAULT,
  // ~half card width, nearly full height; right-cropped; behind footer z-order.
  full_body: { width: 192, height: 232, right: -20, top: 0, textInset: 170 },
  upper_lower: { width: 168, height: 216, right: -8, top: 6, textInset: 148, cropLeft: 0.06 },
  ppl_3: { width: 182, height: 222, right: -14, top: 4, textInset: 174, cropLeft: 0.08 },
  ppl_6: { width: 182, height: 222, right: -14, top: 4, textInset: 174, cropLeft: 0.08 },
  arnold: { width: 190, height: 230, right: -18, top: -2, textInset: 170 },
  bro: { width: 186, height: 226, right: -18, top: 2, textInset: 166 },
  phul: { width: 176, height: 220, right: -10, top: 4, textInset: 178, cropLeft: 0.22 },
};

export function rutinasMascotLayout(id: SplitThemeId | null | undefined): HoyMascotLayout {
  if (!id) return RUTINAS_MASCOT_DEFAULT;
  return RUTINAS_MASCOT_LAYOUT[id] ?? RUTINAS_MASCOT_DEFAULT;
}

/**
 * Hoy merged hero — same right-half language as Rutinas, but shorter so
 * fitMascotAboveActions can clear Habla on every pose (PHUL barbell especially).
 */
const HOY_MERGED_MASCOT_DEFAULT: HoyMascotLayout = {
  width: 168,
  height: 196,
  right: -14,
  top: 8,
  textInset: 156,
};

export const HOY_MERGED_MASCOT_LAYOUT: Record<SplitThemeId, HoyMascotLayout> = {
  brand: HOY_MERGED_MASCOT_DEFAULT,
  full_body: { width: 172, height: 200, right: -16, top: 6, textInset: 158 },
  upper_lower: { width: 158, height: 192, right: -8, top: 8, textInset: 148, cropLeft: 0.06 },
  ppl_3: { width: 160, height: 190, right: -10, top: 10, textInset: 156, cropLeft: 0.08 },
  ppl_6: { width: 160, height: 190, right: -10, top: 10, textInset: 156, cropLeft: 0.08 },
  arnold: { width: 168, height: 198, right: -14, top: 4, textInset: 156 },
  bro: { width: 164, height: 194, right: -14, top: 6, textInset: 152 },
  phul: { width: 152, height: 186, right: -6, top: 10, textInset: 160, cropLeft: 0.22 },
};

export function hoyMergedMascotLayout(id: SplitThemeId | null | undefined): HoyMascotLayout {
  if (!id) return HOY_MERGED_MASCOT_DEFAULT;
  return HOY_MERGED_MASCOT_LAYOUT[id] ?? HOY_MERGED_MASCOT_DEFAULT;
}

/**
 * Shrink / tuck a mascot frame so its bottom stays `gap` px above the first
 * action row. `actionsTop` is the row's Y inside the card (from onLayout).
 */
export function fitMascotAboveActions(
  fit: HoyMascotLayout,
  actionsTop: number | null | undefined,
  gap: number = HERO_MASCOT_BUTTON_GAP,
): HoyMascotLayout {
  if (actionsTop == null || !Number.isFinite(actionsTop) || actionsTop <= 0) {
    return fit;
  }
  const maxBottom = actionsTop - gap;
  if (maxBottom <= 24) return fit;

  let { top, height, width } = fit;
  // Keep the figure in the upper info band; shrink before sliding up.
  if (top + height > maxBottom) {
    const avail = Math.max(56, maxBottom - top);
    if (avail < height) {
      const scale = avail / height;
      height = Math.floor(avail);
      width = Math.max(72, Math.round(width * scale));
    }
  }
  if (top + height > maxBottom) {
    top = Math.max(8, maxBottom - height);
  }
  return { ...fit, top, height, width };
}

/** Deeper muted fill for week dots / chrome — neon accents read as disconnected. */
export function chromeFill(theme: SplitTheme): string {
  // Crush saturation: deep panel + surface so pink/lime read as inked accents.
  return mixHex(mixHex(theme.a, theme.deep, 0.72), "#14151C", 0.32);
}

/** Soft ring arc that tracks the card palette without the neon punch. */
export function chromeRing(theme: SplitTheme): [string, string] {
  return [
    mixHex(mixHex(theme.a, theme.deep, 0.58), "#14151C", 0.2),
    mixHex(mixHex(theme.b, theme.deep, 0.5), "#14151C", 0.16),
  ];
}

/** Checkmark / label on chrome fills — prefer ink when the fill is dark enough. */
export function chromeOn(theme: SplitTheme): string {
  const fill = chromeFill(theme);
  return contrastRatio("#FFFFFF", fill) >= 3.2 ? "#FFFFFF" : theme.on;
}

/** Day-of-week label on the dark week card — must stay readable (not muted fill). */
export function chromeLabel(theme: SplitTheme): string {
  const surface = "#1C1E26";
  // Bias light so pink/teal accents stay legible on the week card.
  let label = mixHex(theme.a, "#FFFFFF", 0.58);
  if (contrastRatio(label, surface) < 4.5) {
    label = mixHex(theme.a, "#FFFFFF", 0.72);
  }
  if (contrastRatio(label, surface) < 4.5) {
    label = "#FFFFFF";
  }
  return label;
}

export function hoyMascotLayout(id: SplitThemeId | null | undefined): HoyMascotLayout {
  if (!id) return HOY_MASCOT_DEFAULT;
  return HOY_MASCOT_LAYOUT[id] ?? HOY_MASCOT_DEFAULT;
}

function makeThemeFromVisual(id: SplitThemeId, visual: SplitVisual): SplitTheme {
  const mid = mixHex(visual.a, visual.b, 0.5);
  let hi = mixHex(visual.a, "#FFFFFF", 0.22);
  if (contrastRatio(hi, ZYNC.obsidian) < 4.5) {
    hi = mixHex(visual.a, "#FFFFFF", 0.32);
  }
  if (contrastRatio(hi, ZYNC.obsidian) < 4.5) {
    hi = mixHex(visual.a, "#FFFFFF", 0.45);
  }
  const candidates = ["#FFFFFF", "#0B1F1D", "#000000"] as const;
  let on: string = candidates[0];
  let best = 0;
  for (const c of candidates) {
    const ratio = contrastRatio(c, mid);
    if (ratio > best) {
      best = ratio;
      on = c;
    }
  }
  const ramp = [
    mixHex(visual.b, "#FFFFFF", 0.18),
    visual.b,
    mid,
    visual.a,
    mixHex(visual.a, visual.deep, 0.35),
    mixHex(visual.a, "#8F9BB3", 0.5),
  ];
  return {
    id,
    a: visual.a,
    b: visual.b,
    deep: visual.deep,
    hi,
    on,
    mid,
    ramp,
    mascot: visual.mascot,
    ghost: visual.ghostWord,
    heroGradient: [visual.a, visual.b, visual.deep],
    bgMesh: [visual.a, visual.b, visual.a],
  };
}

export function mixHex(a: string, b: string, t: number): string {
  const A = parseRgb(a);
  const B = parseRgb(b);
  const u = Math.min(1, Math.max(0, t));
  const r = Math.round(A.r + (B.r - A.r) * u);
  const g = Math.round(A.g + (B.g - A.g) * u);
  const bl = Math.round(A.b + (B.b - A.b) * u);
  return `#${toHex(r)}${toHex(g)}${toHex(bl)}`;
}

export function relativeLuminance(hex: string): number {
  const { r, g, b } = parseRgb(hex);
  const lin = [r, g, b].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * lin[0]! + 0.7152 * lin[1]! + 0.0722 * lin[2]!;
}

export function contrastRatio(fg: string, bg: string): number {
  const L1 = relativeLuminance(fg);
  const L2 = relativeLuminance(bg);
  const light = Math.max(L1, L2);
  const dark = Math.min(L1, L2);
  return (light + 0.05) / (dark + 0.05);
}

export { hexAlpha };

function parseRgb(hex: string): { r: number; g: number; b: number } {
  const raw = hex.replace("#", "");
  const full = raw.length === 3 ? raw.split("").map((c) => c + c).join("") : raw;
  const n = Number.parseInt(full, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function toHex(n: number): string {
  return Math.max(0, Math.min(255, n)).toString(16).padStart(2, "0");
}
