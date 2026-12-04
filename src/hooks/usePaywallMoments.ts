import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";

import {
  isTrainingCompletion,
  planFirstWorkout,
  shouldShowWeekOne,
  type MomentState,
  type PaywallMoment,
  type WorkoutLike,
} from "@/lib/paywallMoments";
import { loadMomentState, recordMomentShown, recordMomentSkipped } from "@/lib/paywallMomentsStore";
import { useSubscription } from "@/lib/subscription";

/** Let the Flex Card / recap finish animating out before the paywall slides in. */
const OPEN_DELAY_MS = 700;

type Options = {
  userId: string | null;
  signupAt: string | null;
  /** The Flex Card (workout recap) currently on screen, if any. */
  flexCard: { isRecovery: boolean } | null;
  todaySession: WorkoutLike | null;
  history: readonly WorkoutLike[];
  /** Today isn't focused, or a session, sheet, or timer is in progress. */
  busy: boolean;
};

/**
 * Opens the paywall at the first-workout and week-one moments (see
 * `@/lib/paywallMoments`). It never interrupts logging: the first-workout
 * moment is only queued while the Flex Card is up and opens after it closes.
 */
export function usePaywallMoments({ userId, signupAt, flexCard, todaySession, history, busy }: Options): void {
  const { isPremium, isLoading } = useSubscription();
  const [state, setState] = useState<MomentState | null>(null);
  const queued = useRef<PaywallMoment | null>(null);
  const opening = useRef(false);

  useEffect(() => {
    setState(null);
    queued.current = null;
    if (!userId) return;
    let active = true;
    void loadMomentState(userId).then((loaded) => {
      if (active) setState(loaded);
    });
    return () => {
      active = false;
    };
  }, [userId]);

  // A workout was just logged: decide now (history is fresh), open later.
  const flexShown = Boolean(flexCard);
  useEffect(() => {
    if (!flexCard || !state || isLoading || queued.current) return;
    // Recovery days don't count. Prefer today's row; else the newest completed one in history.
    const finished: WorkoutLike | null = flexCard.isRecovery
      ? null
      : todaySession?.status === "Completed"
        ? todaySession
        : (history.find(isTrainingCompletion) ?? { id: "__just-finished", status: "Completed", type: "Strength" });
    const decision = planFirstWorkout({ state, isPremium, finished, history, now: new Date() });
    if (decision === "show") {
      queued.current = "first-workout";
    } else if (decision === "skip" && userId) {
      // Onboarding paywall (or another) showed < 20 h ago: don't stack a second one.
      void recordMomentSkipped(userId, "first-workout").then(setState);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flexShown, state, isLoading]);

  useEffect(() => {
    if (!userId || !state || isLoading || busy || flexShown || opening.current) return;
    if (isPremium) {
      queued.current = null;
      return;
    }
    const now = new Date();
    const moment: PaywallMoment | null =
      queued.current ??
      (shouldShowWeekOne({ state, isPremium, signupAt, history, now, busy }) ? "week-one" : null);
    if (!moment) return;

    opening.current = true;
    queued.current = null;
    let fired = false;
    const timer = setTimeout(() => {
      fired = true;
      // Flag first, then open: a reload can never show the same moment twice.
      void recordMomentShown(userId, moment).then((next) => {
        opening.current = false;
        setState(next);
        router.push({ pathname: "/paywall", params: { moment } });
      });
    }, OPEN_DELAY_MS);
    return () => {
      if (fired) return;
      // Something changed before it opened (a sheet, a new session): re-evaluate later.
      clearTimeout(timer);
      opening.current = false;
      if (moment === "first-workout") queued.current = moment;
    };
  }, [busy, flexShown, history, isLoading, isPremium, signupAt, state, userId]);
}
