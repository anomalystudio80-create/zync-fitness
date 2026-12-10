/**
 * ChatGPT muscle-kit (16 visual groups) ↔ Zync's 12 MuscleGroup IDs.
 *
 * Kit groups that share one app muscle inherit the same fatigue reading.
 * Adductors follow quads; abs/obliques follow core; traps/upper/lower_back follow back.
 */
import type { MuscleGroup } from "@/lib/muscles";
import { FATIGUE } from "@/lib/fatigue";

export const KIT_GROUPS = [
  "chest",
  "shoulders",
  "biceps",
  "triceps",
  "forearms",
  "abs",
  "obliques",
  "traps",
  "upper_back",
  "lats",
  "lower_back",
  "glutes",
  "quads",
  "hamstrings",
  "adductors",
  "calves",
] as const;

export type KitGroup = (typeof KIT_GROUPS)[number];

/** Kit visual group → canonical app muscle (fatigue / DB / AI). */
export const KIT_TO_APP: Record<KitGroup, MuscleGroup> = {
  chest: "chest",
  shoulders: "shoulders",
  biceps: "biceps",
  triceps: "triceps",
  forearms: "forearms",
  abs: "core",
  obliques: "core",
  traps: "back",
  upper_back: "back",
  lats: "lats",
  lower_back: "back",
  glutes: "glutes",
  quads: "quads",
  hamstrings: "hamstrings",
  adductors: "quads",
  calves: "calves",
};

/** App muscle → kit groups that paint from it (for expanding selection). */
export const APP_TO_KIT: Record<MuscleGroup, readonly KitGroup[]> = {
  chest: ["chest"],
  shoulders: ["shoulders"],
  biceps: ["biceps"],
  triceps: ["triceps"],
  forearms: ["forearms"],
  core: ["abs", "obliques"],
  back: ["traps", "upper_back", "lower_back"],
  lats: ["lats"],
  glutes: ["glutes"],
  quads: ["quads", "adductors"],
  hamstrings: ["hamstrings"],
  calves: ["calves"],
};

export type KitStatus = "good" | "moderate" | "light" | "blue" | "none";

export const KIT_PALETTE: Record<KitStatus, string> = {
  good: "#FF6500",
  moderate: "#FFBF24",
  light: "#FFF09A",
  blue: "#399DFF",
  none: "#626875",
};

/**
 * Map fatigue (+ optional steel target) onto kit status.
 * Severity order for glow intensity: good > moderate > light ≈ blue > none.
 */
export function fatigueToKitStatus(fatigue: number, targeted: boolean): KitStatus {
  const f = Math.min(100, Math.max(0, fatigue));
  if (f > FATIGUE.AI_AVOID) return "good"; // cooked / fatigued — most vivid orange
  if (f > FATIGUE.HEATMAP) return "good";
  if (f > FATIGUE.FRESH_MAX) return "moderate";
  if (targeted) return "blue"; // protocol pin, subtle steel-blue
  return "none";
}

/**
 * Soft screen-glow opacity. Good is strongest; light/blue stay subtle so
 * calves never glare over quads (Pedro highlight bug).
 */
export function kitGlowStyle(status: KitStatus): {
  opacity: number;
  glowSigmaPt: number;
  glowAlpha: number;
} {
  switch (status) {
    case "good":
      // Vivid ember — readable on ceramic graphite without neighbour wash.
      return { opacity: 0.82, glowSigmaPt: 2.4, glowAlpha: 0.48 };
    case "moderate":
      return { opacity: 0.58, glowSigmaPt: 2.0, glowAlpha: 0.34 };
    case "light":
      return { opacity: 0.32, glowSigmaPt: 1.6, glowAlpha: 0.2 };
    case "blue":
      return { opacity: 0.38, glowSigmaPt: 1.8, glowAlpha: 0.24 };
    case "none":
    default:
      return { opacity: 0, glowSigmaPt: 0, glowAlpha: 0 };
  }
}

/** Hit / paint z-order: smaller nested muscles on top. */
export const KIT_HIT_PRIORITY: readonly KitGroup[] = [
  "adductors",
  "calves",
  "forearms",
  "obliques",
  "biceps",
  "triceps",
  "shoulders",
  "glutes",
  "abs",
  "lats",
  "lower_back",
  "upper_back",
  "traps",
  "hamstrings",
  "quads",
  "chest",
] as const;

export function kitGroupsForView(facing: "front" | "back"): KitGroup[] {
  if (facing === "front") {
    return ["chest", "shoulders", "biceps", "forearms", "abs", "obliques", "quads", "adductors", "calves"];
  }
  return ["traps", "shoulders", "upper_back", "lats", "lower_back", "triceps", "forearms", "glutes", "hamstrings", "calves"];
}
