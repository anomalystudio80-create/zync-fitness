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
