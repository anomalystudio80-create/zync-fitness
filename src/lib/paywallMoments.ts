/**
 * When to show the Premium paywall on its own (no RN imports; unit-tested).
 *
 * - first-workout: right after the first completed training session (not a
 *   rest / active-recovery day), once the Flex Card + recap are dismissed.
 * - week-one: the first Today visit at least 7 days after sign-up, once the
 *   athlete has completed at least one training session.
 *
 * - plan-ready: once, right after onboarding builds the first plan
 *   ("Construyendo tu plan…" → paywall). Recorded as the "intro" auto paywall.
 * - closing-offer: once per user, the first time a non-Premium user closes a
 *   paywall, and only when the App Store offer exists in RevenueCat.
 *
 * Each moment shows at most once per user, never for Premium, never while a
 * session is running or another sheet is up, and automatic paywalls are spaced
 * by a cooldown so two never land on the same day. A first-workout moment that
 * falls inside the cooldown (e.g. training on day one, right after the
 * onboarding paywall) is skipped for good rather than shown out of context.
 */

/** Automatic moments that open the paywall on their own. */
/** "coach-limit" / "custom_routine" are user-triggered; they never auto-open. */
export type PaywallMoment =
  | "first-workout"
  | "week-one"
  | "plan-ready"
  | "photo-scan"
  | "coach-limit"
  | "custom_routine";

export type MomentState = {
  firstWorkoutAt: string | null;
  weekOneAt: string | null;
  /** Last time any automatic paywall (onboarding intro included) was shown. */
  lastAutoAt: string | null;
  /** The one-time offer after closing a paywall. */
  closingOfferAt: string | null;
};

export type WorkoutLike = {
  id: string;
  status: string;
  type: string;
};

export const WEEK_ONE_DAYS = 7;
export const MIN_WORKOUTS_FOR_WEEK_ONE = 1;
export const AUTO_COOLDOWN_HOURS = 20;

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

export const EMPTY_MOMENTS: MomentState = {
  firstWorkoutAt: null,
  weekOneAt: null,
  lastAutoAt: null,
  closingOfferAt: null,
};

export function momentStorageKey(userId: string): string {
  return `zync.paywallMoments.${userId}`;
}

export function parseMomentState(raw: string | null | undefined): MomentState {
  if (!raw) return { ...EMPTY_MOMENTS };
  try {
    const value = JSON.parse(raw) as Partial<Record<keyof MomentState, unknown>>;
    const str = (v: unknown) => (typeof v === "string" && v.length > 0 ? v : null);
    return {
      firstWorkoutAt: str(value.firstWorkoutAt),
      weekOneAt: str(value.weekOneAt),
      lastAutoAt: str(value.lastAutoAt),
      closingOfferAt: str(value.closingOfferAt),
    };
  } catch {
    return { ...EMPTY_MOMENTS };
  }
}

export function isTrainingCompletion(workout: WorkoutLike): boolean {
  return workout.status === "Completed" && workout.type !== "Active Recovery";
}

export function completedTrainingCount(history: readonly WorkoutLike[]): number {
  return new Set(history.filter(isTrainingCompletion).map((w) => w.id)).size;
}

/** The session just finished is the athlete's first completed training session. */
export function shouldShowFirstWorkout(input: {
  state: MomentState;
  isPremium: boolean;
  finished: WorkoutLike | null;
  history: readonly WorkoutLike[];
}): boolean {
  const { state, isPremium, finished, history } = input;
  if (isPremium || state.firstWorkoutAt) return false;
  if (!finished || !isTrainingCompletion(finished)) return false;
  return !history.some((w) => w.id !== finished.id && isTrainingCompletion(w));
}

/**
 * First-workout decision with spacing: "show" opens the paywall, "skip" means
 * it's the first workout but another automatic paywall showed within the
 * cooldown, so the moment is consumed without showing; null = not this moment.
 */
export function planFirstWorkout(input: {
  state: MomentState;
  isPremium: boolean;
  finished: WorkoutLike | null;
  history: readonly WorkoutLike[];
  now: Date;
}): "show" | "skip" | null {
  if (!shouldShowFirstWorkout(input)) return null;
  return withinCooldown(input.state.lastAutoAt, input.now) ? "skip" : "show";
}

/** Closing a paywall: offer once, never for Premium, only if the offer is configured. */
export function shouldShowClosingOffer(input: {
  state: MomentState;
  isPremium: boolean;
  offerAvailable: boolean;
  /** Where the paywall being closed came from; the offer screen itself never chains. */
  source: string;
}): boolean {
  if (input.isPremium || !input.offerAvailable || input.state.closingOfferAt) return false;
  return input.source !== "closing-offer";
}

export function shouldShowWeekOne(input: {
  state: MomentState;
  isPremium: boolean;
  signupAt: string | null;
  history: readonly WorkoutLike[];
  now: Date;
  /** True while a session runs, a sheet/Flex Card is open, or data is loading. */
  busy: boolean;
}): boolean {
  const { state, isPremium, signupAt, history, now, busy } = input;
  if (isPremium || busy || state.weekOneAt) return false;
  const signup = signupAt ? Date.parse(signupAt) : Number.NaN;
  if (!Number.isFinite(signup)) return false;
  if (now.getTime() - signup < WEEK_ONE_DAYS * DAY_MS) return false;
  if (completedTrainingCount(history) < MIN_WORKOUTS_FOR_WEEK_ONE) return false;
  return !withinCooldown(state.lastAutoAt, now);
}

export function withinCooldown(lastAutoAt: string | null, now: Date): boolean {
  if (!lastAutoAt) return false;
  const last = Date.parse(lastAutoAt);
  return Number.isFinite(last) && now.getTime() - last < AUTO_COOLDOWN_HOURS * HOUR_MS;
}

export type RecordedMoment = PaywallMoment | "intro" | "closing-offer";

export function markMomentShown(state: MomentState, moment: RecordedMoment, now: Date): MomentState {
  const at = now.toISOString();
  return {
    firstWorkoutAt: moment === "first-workout" ? at : state.firstWorkoutAt,
    weekOneAt: moment === "week-one" ? at : state.weekOneAt,
    lastAutoAt: at,
    closingOfferAt: moment === "closing-offer" ? at : state.closingOfferAt,
  };
}

/** Consume a moment without showing it (doesn't touch the cooldown clock). */
export function markMomentSkipped(state: MomentState, moment: "first-workout" | "week-one", now: Date): MomentState {
  const at = now.toISOString();
  return {
    ...state,
    firstWorkoutAt: moment === "first-workout" ? at : state.firstWorkoutAt,
    weekOneAt: moment === "week-one" ? at : state.weekOneAt,
  };
}

export function isPaywallMoment(value: unknown): value is PaywallMoment {
  return (
    value === "first-workout" ||
    value === "week-one" ||
    value === "plan-ready" ||
    value === "photo-scan" ||
    value === "coach-limit" ||
    value === "custom_routine"
  );
}
