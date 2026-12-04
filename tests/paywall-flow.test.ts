import assert from "node:assert/strict";
import { test } from "node:test";

import en from "../src/i18n/en.ts";
import es from "../src/i18n/es.ts";
import {
  EMPTY_MOMENTS,
  isPaywallMoment,
  markMomentShown,
  markMomentSkipped,
  planFirstWorkout,
  shouldShowClosingOffer,
  shouldShowWeekOne,
  type WorkoutLike,
} from "../src/lib/paywallMoments.ts";
import { MIN_TOTAL_MS, MAX_WAIT_MS, planBuildDuration, planBuildNext, planBuildSteps } from "../src/lib/planBuild.ts";
import { closingSavingsPct, CLOSING_OFFERING_ID, pickClosingPackage } from "../src/lib/subscription/closingOffer.ts";
import { introOfferFor, trialReminderDate, trialTimeline } from "../src/lib/subscription/trial.ts";

const DAY = 86_400_000;
const now = new Date("2026-11-24T15:00:00.000Z");
const done = (id: string): WorkoutLike => ({ id, status: "Completed", type: "Strength" });
const ago = (ms: number) => new Date(now.getTime() - ms);

test("first workout right after the onboarding paywall is skipped, not stacked", () => {
  const afterIntro = markMomentShown({ ...EMPTY_MOMENTS }, "intro", ago(2 * 3_600_000));
  const finished = done("w1");
  assert.equal(planFirstWorkout({ state: afterIntro, isPremium: false, finished, history: [finished], now }), "skip");
  const skipped = markMomentSkipped(afterIntro, "first-workout", now);
  assert.equal(skipped.lastAutoAt, afterIntro.lastAutoAt, "skipping doesn't restart the cooldown");
  assert.equal(planFirstWorkout({ state: skipped, isPremium: false, finished, history: [finished], now }), null);
  const dayLater = markMomentShown({ ...EMPTY_MOMENTS }, "intro", ago(DAY));
  assert.equal(planFirstWorkout({ state: dayLater, isPremium: false, finished, history: [finished], now }), "show");
  assert.equal(planFirstWorkout({ state: dayLater, isPremium: true, finished, history: [finished], now }), null);
});

test("week one still respects the cooldown after a skipped first workout", () => {
  const state = markMomentSkipped(markMomentShown({ ...EMPTY_MOMENTS }, "intro", ago(3_600_000)), "first-workout", now);
  const base = { isPremium: false, signupAt: ago(8 * DAY).toISOString(), history: [done("w1")], busy: false };
  assert.equal(shouldShowWeekOne({ ...base, state, now }), false);
  assert.equal(shouldShowWeekOne({ ...base, state, now: new Date(now.getTime() + DAY) }), true);
});

test("closing offer: once, not Premium, only when configured, never chained", () => {
  const base = { state: { ...EMPTY_MOMENTS }, isPremium: false, offerAvailable: true, source: "manual" };
  assert.equal(shouldShowClosingOffer(base), true);
  assert.equal(shouldShowClosingOffer({ ...base, isPremium: true }), false);
  assert.equal(shouldShowClosingOffer({ ...base, offerAvailable: false }), false);
  assert.equal(shouldShowClosingOffer({ ...base, source: "closing-offer" }), false);
  const shown = markMomentShown(base.state, "closing-offer", now);
  assert.equal(shown.closingOfferAt, now.toISOString());
  assert.equal(shouldShowClosingOffer({ ...base, state: shown }), false);
});

const pkg = (id: string, packageType: string, price: number) => ({
  identifier: `$rc_${packageType.toLowerCase()}`,
  packageType,
  product: { identifier: id, price, priceString: `$${price}` },
});
const regular = [pkg("zync_premium_yearly", "ANNUAL", 99.99), pkg("zync_premium_monthly", "MONTHLY", 12.99)];

test("closing offer package is hidden unless a cheaper real product is configured", () => {
  const offering = (packages: ReturnType<typeof pkg>[], metadata: Record<string, unknown> = {}) => ({
    [CLOSING_OFFERING_ID]: { identifier: CLOSING_OFFERING_ID, metadata, availablePackages: packages },
  });
  const offer = pkg("zync_premium_yearly_offer", "ANNUAL", 59.99);
  assert.equal(pickClosingPackage({ all: offering([offer]), regular })?.product.identifier, "zync_premium_yearly_offer");
  assert.equal(pickClosingPackage({ all: null, regular }), null);
  assert.equal(pickClosingPackage({ all: {}, regular }), null);
  assert.equal(pickClosingPackage({ all: offering([]), regular }), null);
  assert.equal(pickClosingPackage({ all: offering([offer], { enabled: false }), regular }), null);
  assert.equal(pickClosingPackage({ all: offering([pkg("zync_premium_yearly", "ANNUAL", 99.99)]), regular }), null);
  assert.equal(pickClosingPackage({ all: offering([pkg("zync_premium_yearly_offer", "ANNUAL", 129.99)]), regular }), null);
  assert.equal(closingSavingsPct(59.99, 99.99), 40);
  assert.equal(closingSavingsPct(99.99, 99.99), 0);
  assert.equal(closingSavingsPct(59.99, null), 0);
});

test("trial timeline only for eligible free trials; reminder only if we can send it", () => {
  const trial = introOfferFor({ price: 0, priceString: "$0", cycles: 1, periodUnit: "WEEK", periodNumberOfUnits: 1 }, "eligible");
  assert.deepEqual(trialTimeline(trial, "available"), [
    { kind: "today", day: 1 },
    { kind: "reminder", day: 5 },
    { kind: "charge", day: 7 },
  ]);
  assert.deepEqual(trialTimeline(trial, "denied")?.map((s) => s.kind), ["today", "heads-up", "charge"]);
  const ineligible = introOfferFor({ price: 0, priceString: "$0", cycles: 1, periodUnit: "WEEK", periodNumberOfUnits: 1 }, "ineligible");
  assert.equal(trialTimeline(ineligible, "available"), null);
  assert.equal(trialTimeline(null, "available"), null);
  const paidIntro = introOfferFor({ price: 2.99, priceString: "$2.99", cycles: 1, periodUnit: "MONTH", periodNumberOfUnits: 1 }, "eligible");
  assert.equal(trialTimeline(paidIntro, "available"), null);
  const threeDay = introOfferFor({ price: 0, priceString: "$0", cycles: 1, periodUnit: "DAY", periodNumberOfUnits: 3 }, "eligible");
  assert.deepEqual(trialTimeline(threeDay, "available")?.map((s) => s.kind), ["today", "charge"]);
});

test("trial reminder fires 2 days before the real trial end", () => {
  const ends = new Date(now.getTime() + 7 * DAY);
  assert.equal(trialReminderDate(ends, now)?.toISOString(), new Date(now.getTime() + 5 * DAY).toISOString());
  assert.equal(trialReminderDate(new Date(now.getTime() + DAY), now), null);
  assert.equal(trialReminderDate(null, now), null);
});

const tt = (key: string, o?: Record<string, unknown>) => `${key}${o ? JSON.stringify(o) : ""}`;

test("plan-building steps come from the athlete's real answers", () => {
  const steps = planBuildSteps(
    {
      goalLabel: "Hipertrofia",
      levelLabel: "Intermedio",
      equipmentLabels: ["Gimnasio completo", "Mancuernas"],
      sessionMinutes: 45,
      dayTitles: ["Empuje", "Tirón", "Pierna"],
    },
    tt,
  );
  assert.equal(steps.length, 5);
  assert.match(steps[0]!, /Hipertrofia/);
  assert.match(steps[2]!, /Gimnasio completo · Mancuernas/);
  assert.match(steps[4]!, /Empuje · Tirón · Pierna/);
  const sparse = planBuildSteps({ goalLabel: null, levelLabel: null, equipmentLabels: [], sessionMinutes: null, dayTitles: [] }, tt);
  assert.deepEqual(sparse, ["planBuild.stepSplitPending"]);
});

test("plan-building runs 3–5 s, waits for a slow plan, Premium skips the paywall", () => {
  assert.equal(planBuildDuration(1), MIN_TOTAL_MS);
  assert.ok(planBuildDuration(5) >= 3_000 && planBuildDuration(5) <= 5_000);
  const at = (elapsedMs: number, planLoading = false, isPremium = false) =>
    planBuildNext({ elapsedMs, stepCount: 5, planLoading, isPremium });
  assert.equal(at(1_000), "wait");
  assert.equal(at(5_000), "paywall");
  assert.equal(at(5_000, true), "wait");
  assert.equal(at(MAX_WAIT_MS, true), "paywall");
  assert.equal(at(5_000, false, true), "home");
  assert.equal(isPaywallMoment("plan-ready"), true);
  assert.equal(isPaywallMoment("photo-scan"), true);
  assert.equal(isPaywallMoment("closing-offer"), false);
  assert.equal(isPaywallMoment("coach-limit"), true);
});

test("new ES/EN copy exists and is translated", () => {
  const get = (tree: unknown, key: string) =>
    key.split(".").reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], tree);
  const keys = [
    "planBuild.title",
    "planBuild.stepGoal",
    "paywall.planReadyTitle",
    "paywall.coachLimitKicker",
    "paywall.coachLimitHeroTitle",
    "paywall.coachLimitAccent",
    "paywall.coachLimitSubhead",
    "paywall.planReadySubhead",
    "paywall.photoTitle",
    "paywall.timelineToday",
    "paywall.timelineReminderBody",
    "paywall.timelineHeadsUpBody",
    "paywall.timelineChargeBody",
    "offer.title",
    "offer.cta",
    "offer.onlyOnce",
    "fuel.takePhoto",
    "fuel.choosePhoto",
    "fuel.photoEstimateLabel",
    "notify.trialEndsTitle",
  ];
  for (const key of keys) {
    const a = get(en, key);
    const b = get(es, key);
    assert.equal(typeof a, "string", `en ${key}`);
    assert.equal(typeof b, "string", `es ${key}`);
    assert.notEqual(a, b, `es ${key} translated`);
  }
  assert.equal(get(es, "planBuild.title"), "Construyendo tu plan…");
  assert.equal(get(es, "fuel.photoEstimateLabel"), "estimación aproximada");
  assert.equal(get(es, "paywall.timelineToday"), "Hoy");
  assert.equal(get(es, "paywall.feature5"), "Escaneo de comidas con IA: toma una foto y estima calorías y macros");
  assert.equal(get(es, "fuel.photoDailyLimit"), "Llegaste al límite de escaneos de hoy. Vuelve mañana.");
  assert.equal(get(en, "fuel.photoLater"), undefined, "old 'photo coming soon' copy is gone");
});
