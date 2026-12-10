/**
 * Shared “merged card” chrome — matches HoyMergedHero / ActiveRoutineCard
 * secondary surfaces (HoyStatsRow chips, week pills, glass CTAs).
 * Free users (brand theme) and Premium splits both read from here.
 */
import { UI, ZYNC } from "@/lib/theme";

export const MERGED = {
  /** Soft panel fill (HoyStatsRow / list cards). */
  panel: "rgba(28,30,38,0.92)",
  panelRaised: "rgba(36,38,48,0.94)",
  /** Hairline used on pills, stats, and ThemePanel. */
  border: "rgba(255,255,255,0.1)",
  borderStrong: "rgba(255,255,255,0.16)",
  /** Kicker / week pill fill. */
  pill: "rgba(6,7,12,0.45)",
  pillBorder: "rgba(255,255,255,0.12)",
  glassFill: "rgba(255,255,255,0.08)",
  glassBorder: "rgba(255,255,255,0.32)",
  meta: "rgba(255,255,255,0.7)",
  muted: "rgba(255,255,255,0.55)",
  /** Dot / chrome sizes from mock-v2 heroes. */
  dot: 20,
  /** Free no-split blend (shipped V3): large filled day dots. */
  dotLarge: 24,
  radius: {
    panel: UI.radius.card,
    hero: UI.radius.hero,
    chip: UI.radius.row,
    pill: UI.radius.pill,
  },
  ink: ZYNC.ink,
  ghost: ZYNC.ghost,
} as const;

/**
 * Free / no-split Hoy hero (Pedro V3): warm orange→amber gradient, yellow
 * hairline border, dark Empezar on the orange surface. Split themes ignore this.
 */
export const FREE_HOY = {
  orange: ZYNC.orange,
  mid: "#FF7A18",
  amber: "#FFB020",
  deep: "#E8890A",
  yellow: "#FFD56A",
  /** Dark ink on the warm card (titles, Habla, filled dots). */
  ink: ZYNC.obsidian,
  softInk: "rgba(18,19,26,0.78)",
  coachBorder: "rgba(18,19,26,0.35)",
  coachFill: "rgba(255,255,255,0.28)",
  weekPill: "rgba(18,19,26,0.18)",
  weekPillBorder: "rgba(18,19,26,0.22)",
  highlight: ["rgba(255,255,255,0.34)", "rgba(255,255,255,0.05)", "rgba(255,176,32,0)"] as const,
  cardColors: [ZYNC.orange, "#FF7A18", "#FFB020", "#E8890A"] as const,
  cardLocations: [0, 0.28, 0.62, 1] as const,
  /** Slightly larger Clash size for the workout name (V3). */
  nameSize: 38,
  nameSizeLong: 30,
  glow: {
    color: ZYNC.orange,
    opacity: 0.55,
    radius: 28,
    offsetY: 14,
  },
  borderWidth: 2.5,
} as const;

export type MergedChrome = typeof MERGED;
export type FreeHoyChrome = typeof FREE_HOY;
