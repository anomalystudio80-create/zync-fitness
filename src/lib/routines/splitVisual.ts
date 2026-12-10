import type { ImageSourcePropType } from "react-native";

import type { SplitKind } from "./types";

import arnoldMascot from "../../../assets/mascot-splits/arnold.webp";
import broMascot from "../../../assets/mascot-splits/bro.webp";
import fullBodyMascot from "../../../assets/mascot-splits/full_body.webp";
import phulMascot from "../../../assets/mascot-splits/phul.webp";
import pplMascot from "../../../assets/mascot-splits/ppl.webp";
import upperLowerMascot from "../../../assets/mascot-splits/upper_lower.webp";

export type SplitColors = {
  /** Gradient start / accent. */
  a: string;
  /** Gradient mid. */
  b: string;
  /** Bottom panel base — all live text sits on this. */
  deep: string;
};

export type SplitVisual = SplitColors & {
  /** Oversized outlined word behind the mascot. */
  ghostWord: string;
  mascot: ImageSourcePropType;
};

/** Mon…Sun letters — Spanish UI (L M X J V S D). */
export const WEEK_DAY_LETTERS = ["L", "M", "X", "J", "V", "S", "D"] as const;

/**
 * Per-split color identity + mascot from design brief v5.
 * Chip meta (level / minutes / weekDays) lives on `SPLIT_OPTIONS`.
 */
export const SPLIT_VISUAL: Record<SplitKind, SplitVisual> = {
  full_body: {
    a: "#FF5C00",
    b: "#FF9E2C",
    deep: "#3A1400",
    ghostWord: "FULL",
    mascot: fullBodyMascot,
  },
  upper_lower: {
    a: "#2F6BFF",
    b: "#9B5CFF",
    deep: "#0D1440",
    ghostWord: "UPPER",
    mascot: upperLowerMascot,
  },
  ppl_3: {
    a: "#FF2E93",
    b: "#FF6A1A",
    deep: "#40082A",
    ghostWord: "PUSH",
    mascot: pplMascot,
  },
  ppl_6: {
    a: "#FF2E93",
    b: "#FF6A1A",
    deep: "#40082A",
    ghostWord: "PUSH",
    mascot: pplMascot,
  },
  arnold: {
    a: "#F7C531",
    b: "#D98A04",
    deep: "#3D2300",
    ghostWord: "ARNOLD",
    mascot: arnoldMascot,
  },
  bro: {
    a: "#FF3B4A",
    b: "#B3122B",
    deep: "#3A0610",
    ghostWord: "BRO",
    mascot: broMascot,
  },
  phul: {
    a: "#00D1B2",
    b: "#A3E635",
    deep: "#032B27",
    ghostWord: "PHUL",
    mascot: phulMascot,
  },
};

export function splitVisual(kind: SplitKind): SplitVisual {
  return SPLIT_VISUAL[kind];
}

/** Hex → rgba() for mesh / glow layers. */
export function hexAlpha(hex: string, alpha: number): string {
  const raw = hex.replace("#", "");
  const full = raw.length === 3 ? raw.split("").map((c) => c + c).join("") : raw;
  const n = Number.parseInt(full, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r},${g},${b},${alpha})`;
}
