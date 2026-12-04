/**
 * Onboarding "build your plan" helpers (pure, unit-tested; no RN imports).
 *
 * - Smart defaults: every question starts on the most common answer, and the
 *   session length follows the goal and level until the athlete picks one.
 * - Progress never starts at zero: account creation counts as step one done.
 * - The "Tu plan" card only reflects what the athlete actually chose.
 */
import type { ExperienceLevel, Objective, SessionMinutes } from "@/types/database";

/** Most people downloading a gym coach want to build muscle. */
export const DEFAULT_OBJECTIVE: Objective = "Hypertrophy";

/**
 * Suggested session length from earlier answers. Strength work needs long
 * rests (60 min); everyone else starts at 45. Beginners are capped at 45 so
 * the first sessions feel doable. Always one of SESSION_MINUTES.
 */
export function suggestedSessionMinutes(objective: Objective | null, experience: ExperienceLevel): SessionMinutes {
  const base: SessionMinutes = objective === "Strength" ? 60 : 45;
  if (experience === "beginner") return base > 45 ? 45 : base;
  return base;
}

/**
 * Segmented progress for onboarding. Account creation is a finished step, so
 * the first screen already shows progress (1 of 6 segments ≈ 17 %, "Paso 2 / 6")
 * and the plan reveal is where it reaches 100 %.
 */
export function onboardingProgress(step: number, stepCount: number): {
  total: number;
  current: number;
  stepNumber: number;
  percent: number;
} {
  const total = stepCount + 1;
  const safe = Math.min(Math.max(step, 0), stepCount - 1);
  return {
    total,
    // Segments 0..current are filled: account creation + every finished screen.
    current: safe,
    stepNumber: safe + 2,
    percent: Math.round(((safe + 1) / total) * 100),
  };
}

export type PlanSummaryInput = {
  coachTone: string | null;
  objective: string | null;
  experience: string | null;
  equipment: string[];
  minutes: number | null;
};

export type PlanSummaryRow = {
  key: "coach" | "goal" | "level" | "equipment" | "format";
  /** Null while the athlete hasn't reached that question yet. */
  value: string | null;
};

/**
 * Rows of the live "Tu plan" card. A row only fills once its question has
 * been shown (`reached`), so the card visibly assembles as they go. The 3-day
 * format is real: every generated protocol has a 3-day split.
 */
export function planSummaryRows(
  input: PlanSummaryInput,
  reached: { coach: boolean; goal: boolean },
  formatLabel: (minutes: number) => string,
): PlanSummaryRow[] {
  return [
    { key: "coach", value: reached.coach ? input.coachTone : null },
    { key: "goal", value: reached.goal ? input.objective : null },
    { key: "level", value: reached.goal ? input.experience : null },
    { key: "equipment", value: reached.goal && input.equipment.length > 0 ? input.equipment.join(" · ") : null },
    { key: "format", value: reached.goal && input.minutes ? formatLabel(input.minutes) : null },
  ];
}

/** First name from the profile's display name, or null (no guessing). */
export function firstName(displayName: string | null | undefined): string | null {
  const first = (displayName ?? "").trim().split(/\s+/)[0] ?? "";
  if (!first || first.includes("@") || first.length > 24) return null;
  return first;
}

export type RevealDay = { day: number; title: string; focus: string; exerciseCount: number; preview: string[] };

type DayLike = { day: number; title: string; focus: string; exercises: readonly { name: string }[] };

/** The reveal shows the real generated split; null means skip it (plan not ready). */
export function revealDays(split: readonly DayLike[] | null | undefined): RevealDay[] | null {
  if (!split || split.length === 0) return null;
  const days = split
    .filter((d) => d && typeof d.title === "string" && d.title.trim().length > 0)
    .map((d, i) => ({
      day: typeof d.day === "number" && d.day > 0 ? d.day : i + 1,
      title: d.title.trim(),
      focus: (d.focus ?? "").trim(),
      exerciseCount: Array.isArray(d.exercises) ? d.exercises.length : 0,
      preview: (Array.isArray(d.exercises) ? d.exercises : [])
        .map((e) => (e?.name ?? "").trim())
        .filter(Boolean)
        .slice(0, 3),
    }));
  return days.length > 0 ? days : null;
}
