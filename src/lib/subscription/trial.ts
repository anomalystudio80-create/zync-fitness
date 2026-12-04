/**
 * Pure helpers for the App Store introductory offer (the 7-day free trial).
 * No React Native imports so they run under `npm test`.
 */

/** Mirrors RevenueCat's INTRO_ELIGIBILITY_STATUS (0 unknown, 1 ineligible, 2 eligible, 3 none). */
export type IntroStatus = "unknown" | "ineligible" | "eligible" | "none";

export function introStatusFromCode(code: number | null | undefined): IntroStatus {
  switch (code) {
    case 1:
      return "ineligible";
    case 2:
      return "eligible";
    case 3:
      return "none";
    default:
      return "unknown";
  }
}

export type IntroPriceLike = {
  price: number;
  priceString: string;
  cycles: number;
  periodUnit: string;
  periodNumberOfUnits: number;
};

export type IntroOffer = {
  /** True for a free trial; false for a discounted first period. */
  free: boolean;
  /** Total length, e.g. 7 for a 7-day trial. */
  count: number;
  unit: "DAY" | "WEEK" | "MONTH" | "YEAR";
  priceString: string;
};

/**
 * The intro offer to advertise, or null. Only "eligible" shows it: RevenueCat
 * advises the regular price when eligibility is unknown so the copy never
 * promises a trial Apple won't give. A 1-week trial is shown as 7 days.
 */
export function introOfferFor(
  intro: IntroPriceLike | null | undefined,
  status: IntroStatus,
): IntroOffer | null {
  if (!intro || status !== "eligible") return null;
  const units = Math.max(1, intro.periodNumberOfUnits) * Math.max(1, intro.cycles);
  const rawUnit = intro.periodUnit.toUpperCase();
  const unit: IntroOffer["unit"] =
    rawUnit === "DAY" || rawUnit === "WEEK" || rawUnit === "MONTH" ? rawUnit : "YEAR";
  const asDays = unit === "WEEK" && intro.price === 0;
  return {
    free: intro.price === 0,
    count: asDays ? units * 7 : units,
    unit: asDays ? "DAY" : unit,
    priceString: intro.priceString,
  };
}

/** "available": we can (or may ask to) send the reminder; "denied": notifications are off for Zync. */
export type ReminderCapability = "available" | "denied";

export type TimelineStep =
  | { kind: "today"; day: 1 }
  | { kind: "reminder" | "heads-up"; day: number }
  | { kind: "charge"; day: number };

/** Days before the trial ends that the local reminder fires. */
export const REMINDER_DAYS_BEFORE_END = 2;

/**
 * Trial timeline for the paywall, or null when this user can't get a free
 * trial (so nothing promises one). The middle step says "we'll remind you"
 * only when a reminder can actually be scheduled; otherwise it's a plain
 * heads-up pointing at App Store settings. Days are 1-based ("Día 1 = hoy").
 */
export function trialTimeline(offer: IntroOffer | null, reminder: ReminderCapability): TimelineStep[] | null {
  if (!offer?.free || offer.unit !== "DAY" || offer.count < 1) return null;
  const steps: TimelineStep[] = [{ kind: "today", day: 1 }];
  const reminderDay = offer.count - REMINDER_DAYS_BEFORE_END;
  if (reminderDay > 1) {
    steps.push({ kind: reminder === "available" ? "reminder" : "heads-up", day: reminderDay });
  }
  steps.push({ kind: "charge", day: offer.count });
  return steps;
}

/**
 * When to fire the "trial ends in 2 days" reminder, from the entitlement's
 * real expiration date. Null when that moment has passed (or is < 1 h away).
 */
export function trialReminderDate(expiresAt: Date | null, now: Date): Date | null {
  if (!expiresAt || Number.isNaN(expiresAt.getTime())) return null;
  const at = new Date(expiresAt.getTime() - REMINDER_DAYS_BEFORE_END * 86_400_000);
  return at.getTime() - now.getTime() > 3_600_000 ? at : null;
}
