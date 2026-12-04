/**
 * Coach personality + accent picked in onboarding (pure; no RN imports).
 * Stored on the device only. The live Coach prompt is rebuilt server-side
 * (supabase/functions/trainer), so the tone reaches replies only after that
 * function reads it — see docs/onboarding-paywall-server-changes.md.
 */
export const COACH_TONES = ["motivador", "directo", "tranquilo"] as const;
export type CoachTone = (typeof COACH_TONES)[number];

export const COACH_ACCENTS = ["orange", "indigo", "green"] as const;
export type CoachAccent = (typeof COACH_ACCENTS)[number];

export const DEFAULT_COACH_STYLE: CoachStyle = { tone: "motivador", accent: "orange" };

export type CoachStyle = { tone: CoachTone; accent: CoachAccent };

/** Gradient stops per accent (orange is the brand default). */
export const COACH_ACCENT_GRADIENT: Record<CoachAccent, readonly [string, string, string]> = {
  orange: ["#FF8A1A", "#FF5C00", "#E04A00"],
  indigo: ["#8577FF", "#5B4BFF", "#3E2FE0"],
  green: ["#5EE38A", "#30D158", "#1FA347"],
};

export function isCoachTone(value: unknown): value is CoachTone {
  return typeof value === "string" && (COACH_TONES as readonly string[]).includes(value);
}

export function isCoachAccent(value: unknown): value is CoachAccent {
  return typeof value === "string" && (COACH_ACCENTS as readonly string[]).includes(value);
}

export function parseCoachStyle(raw: string | null | undefined): CoachStyle {
  if (!raw) return { ...DEFAULT_COACH_STYLE };
  try {
    const value = JSON.parse(raw) as Partial<Record<keyof CoachStyle, unknown>>;
    return {
      tone: isCoachTone(value.tone) ? value.tone : DEFAULT_COACH_STYLE.tone,
      accent: isCoachAccent(value.accent) ? value.accent : DEFAULT_COACH_STYLE.accent,
    };
  } catch {
    return { ...DEFAULT_COACH_STYLE };
  }
}

/**
 * One English line for the trainer system prompt, for when the server reads
 * it. Fixed strings only (never user text), so it can't inject instructions.
 */
export const COACH_TONE_PROMPT: Record<CoachTone, string> = {
  motivador: "Tone: warm and energetic. Celebrate effort and wins in one short line before the advice.",
  directo: "Tone: direct and concise. Lead with the instruction, no pep talk, keep it to the essentials.",
  tranquilo: "Tone: calm and reassuring. Patient wording, emphasise recovery and consistency over intensity.",
};

/** i18n keys for the picker, the plan card and the Coach header. */
export const COACH_TONE_LABEL_KEY: Record<CoachTone, string> = {
  motivador: "onb.toneMotivador",
  directo: "onb.toneDirecto",
  tranquilo: "onb.toneTranquilo",
};

export const COACH_TONE_BODY_KEY: Record<CoachTone, string> = {
  motivador: "onb.toneMotivadorBody",
  directo: "onb.toneDirectoBody",
  tranquilo: "onb.toneTranquiloBody",
};

export const COACH_ACCENT_LABEL_KEY: Record<CoachAccent, string> = {
  orange: "onb.accentOrange",
  indigo: "onb.accentIndigo",
  green: "onb.accentGreen",
};

/** Spanish examples for the STYLE block. Fixed strings only. */
export const COACH_TONE_EXAMPLES: Record<CoachTone, string> = {
  motivador:
    'Ejemplo: "¡Buen trabajo ayer! Hoy vamos con pecho: press con mancuernas 3×10…"',
  directo:
    'Ejemplo: "Hoy: press con mancuernas 3×10, remo 3×12. 25 min. Sin barra, así que cambié el press de banca."',
  tranquilo:
    'Ejemplo: "Tranquilo, lo importante es la constancia. Hagamos una versión de 20 minutos, sin prisa…"',
};

/** Keep only an allowlisted tone. Unknown or missing values become null. */
export function sanitizeCoachTone(value: unknown): CoachTone | null {
  return isCoachTone(value) ? value : null;
}

/**
 * Wording-only block for the trainer system prompt. Facts and safety rules
 * must appear before this. Null or unknown tone: no block (neutral voice).
 */
export function coachStyleBlock(tone: CoachTone | null | undefined): string {
  const safe = sanitizeCoachTone(tone);
  if (!safe) return "";
  return [
    "STYLE (wording only)",
    "Tone changes wording only. It never changes exercises, sets, reps, equipment, fatigue limits, rest or safety rules. If tone conflicts with a rule, the rule wins. Never invent praise for sessions that aren't logged.",
    COACH_TONE_PROMPT[safe],
    COACH_TONE_EXAMPLES[safe],
  ].join("\n");
}

