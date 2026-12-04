/**
 * "Construyendo tu plan…" steps, built from the athlete's real onboarding
 * answers and the generated plan (no invented facts). Pure for tests.
 */

export type PlanBuildInput = {
  goalLabel: string | null;
  levelLabel: string | null;
  equipmentLabels: string[];
  sessionMinutes: number | null;
  /** Titles of the generated split days, if the plan has landed. */
  dayTitles: string[];
};

type Translate = (key: string, options?: Record<string, unknown>) => string;

export const STEP_MS = 800;
/** Never shorter than this, so it reads as a moment (3–5 s with 4–5 steps). */
export const MIN_TOTAL_MS = 3_200;
/** Stop waiting for a slow plan and continue anyway. */
export const MAX_WAIT_MS = 12_000;

export function planBuildSteps(input: PlanBuildInput, t: Translate): string[] {
  const steps: string[] = [];
  if (input.goalLabel) steps.push(t("planBuild.stepGoal", { goal: input.goalLabel }));
  if (input.levelLabel) steps.push(t("planBuild.stepLevel", { level: input.levelLabel }));
  if (input.equipmentLabels.length > 0) {
    steps.push(t("planBuild.stepEquipment", { equipment: input.equipmentLabels.join(" · ") }));
  }
  if (input.sessionMinutes) steps.push(t("planBuild.stepMinutes", { minutes: input.sessionMinutes }));
  steps.push(
    input.dayTitles.length > 0
      ? t("planBuild.stepSplit", { count: input.dayTitles.length, days: input.dayTitles.slice(0, 3).join(" · ") })
      : t("planBuild.stepSplitPending"),
  );
  return steps.slice(0, 5);
}

/** How long the interstitial runs: one tick per step, clamped to [MIN_TOTAL_MS, ~5 s]. */
export function planBuildDuration(stepCount: number): number {
  return Math.min(Math.max(stepCount * STEP_MS + 400, MIN_TOTAL_MS), 5_000);
}

/**
 * Where to go when the animation ends: Premium users skip the paywall; the
 * paywall waits for the plan unless it's taking longer than MAX_WAIT_MS.
 */
export function planBuildNext(input: {
  elapsedMs: number;
  stepCount: number;
  planLoading: boolean;
  isPremium: boolean;
}): "wait" | "paywall" | "home" {
  if (input.elapsedMs < planBuildDuration(input.stepCount)) return "wait";
  if (input.planLoading && input.elapsedMs < MAX_WAIT_MS) return "wait";
  return input.isPremium ? "home" : "paywall";
}
