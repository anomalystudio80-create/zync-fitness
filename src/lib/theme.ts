/**
 * Zync cybernetic tokens. StyleSheet, NativeWind `@theme`, and 3D materials
 * all read from here — do not reintroduce glass/void palettes.
 */
export const ZYNC = {
  obsidian: "#12131A",
  surface: "#1C1E26",
  line: "#2C2E3A",
  ember: "#FF453A",
  steel: "#0A84FF",
  orange: "#FF5C00",
  ink: "#FFFFFF",
  ghost: "#8F9BB3",
} as const;

/** Glass surfaces from the paywall redesign (cards, sheets, inputs). */
export const GLASS = {
  surface: "rgba(28,30,38,0.88)",
  raised: "rgba(36,38,48,0.92)",
  border: "rgba(255,255,255,0.08)",
  borderStrong: "rgba(255,255,255,0.14)",
  sheet: "#171821",
  orangeSoft: "rgba(255,92,0,0.12)",
  orangeBorder: "rgba(255,92,0,0.45)",
} as const;

/** @deprecated Use `ZYNC` — kept so existing `COLORS.*` imports compile during the pass. */
export const COLORS = ZYNC;

export const HEAT_GRADIENT = {
  cool: ZYNC.steel,
  warm: ZYNC.orange,
  hot: ZYNC.ember,
} as const;

/**
 * Visual refresh (Nov 2026 mockups). Shared tokens so every screen reads the
 * same: obsidian canvas, #1C1E26 cards with large radii, orange accents,
 * glass secondary buttons. Indigo/blue glow is reserved for REWARD moments.
 */
export const UI = {
  surface2: "#22242D",
  sunken: "#16171F",
  muted: "#5C6478",
  softInk: "#D0D4DE",
  amber: "#FFB020",
  peach: "#FFC28A",
  panel: "#191A22",
  cardBorder: "rgba(255,255,255,0.06)",
  glassFill: "rgba(255,255,255,0.07)",
  glassBorder: "rgba(255,255,255,0.12)",
  orangeTint: "rgba(255,92,0,0.10)",
  orangeLine: "rgba(255,92,0,0.40)",
  radius: { card: 24, hero: 28, row: 16, pill: 999 },
} as const;

/** Reward-moment wash (workout complete, streak celebration, macros complete, paywall). */
export const REWARD = {
  base: ["#1E1820", "#171452", ZYNC.obsidian] as const,
  baseStops: [0, 0.36, 0.68] as const,
  indigo: "#5B4BFF",
  deepIndigo: "#1A1580",
  blue: ZYNC.steel,
  emblem: ["#FF8A2A", ZYNC.orange, ZYNC.ember] as const,
  /** Orange pick-card gradient from the Today mockup. */
  pick: ["#FF8A1A", ZYNC.orange, "#E04A00"] as const,
  confetti: [ZYNC.orange, "#FFB020", "#5B4BFF", ZYNC.steel, "#FFFFFF"] as const,
} as const;
