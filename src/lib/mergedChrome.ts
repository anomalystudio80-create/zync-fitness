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
  radius: {
    panel: UI.radius.card,
    hero: UI.radius.hero,
    chip: UI.radius.row,
    pill: UI.radius.pill,
  },
  ink: ZYNC.ink,
  ghost: ZYNC.ghost,
} as const;

export type MergedChrome = typeof MERGED;
