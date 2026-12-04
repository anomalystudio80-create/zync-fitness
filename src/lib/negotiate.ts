export const NEGOTIATE = {
  notThis: "Give me a different session",
  tooHard: "This is too hard",
  swap: "Swap the main lift",
  cut20: "Cut this to 20 minutes",
} as const;

/** Shown while a session is queued so Finish stays the obvious next tap. */
export const PENDING_CHIPS = [
  "Looks good, let's go",
  NEGOTIATE.swap,
  "I need a rest day",
] as const;

export const FEEL = {
  easy: "Easy",
  right: "Right",
  tooHard: "Too hard",
} as const;

export const FEEL_CHIPS = [FEEL.easy, FEEL.right, FEEL.tooHard] as const;

export type FeelChip = (typeof FEEL_CHIPS)[number];

/** Display labels only. The stored feedback keeps the English chip so feedbackWasTooHard() still matches. */
export const FEEL_LABEL_KEY: Record<FeelChip, string> = {
  [FEEL.easy]: "session.feelEasy",
  [FEEL.right]: "session.feelRight",
  [FEEL.tooHard]: "session.feelTooHard",
};

export function composeFeedback(chip: FeelChip | null, note: string): string | null {
  if (!chip && note.trim() === "") return null;
  if (!chip) return note.trim();
  const extra = note.trim();
  return extra ? `${chip}. ${extra}` : chip;
}

export function feedbackWasTooHard(feedback: string | null | undefined): boolean {
  return Boolean(feedback && /too hard/i.test(feedback));
}
