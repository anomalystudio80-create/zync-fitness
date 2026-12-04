import assert from "node:assert/strict";
import { test } from "node:test";

import {
  AUTO_COOLDOWN_HOURS,
  EMPTY_MOMENTS,
  markMomentShown,
  momentStorageKey,
  parseMomentState,
  shouldShowFirstWorkout,
  shouldShowWeekOne,
  type MomentState,
  type WorkoutLike,
} from "../src/lib/paywallMoments.ts";
import { introOfferFor, introStatusFromCode } from "../src/lib/subscription/trial.ts";

const DAY = 86_400_000;
const now = new Date("2026-11-23T15:00:00.000Z");
const daysAgo = (n: number) => new Date(now.getTime() - n * DAY).toISOString();
const done = (id: string, type = "Strength"): WorkoutLike => ({ id, status: "Completed", type });
const planned = (id: string): WorkoutLike => ({ id, status: "Pending", type: "Strength" });
const fresh = (): MomentState => ({ ...EMPTY_MOMENTS });

test("first-workout: shows after the first completed training session", () => {
  const finished = done("w1");
  assert.equal(
    shouldShowFirstWorkout({ state: fresh(), isPremium: false, finished, history: [finished, planned("w2")] }),
    true,
  );
});

test("first-workout: not when another training session was already completed", () => {
  const finished = done("w2");
  assert.equal(
    shouldShowFirstWorkout({ state: fresh(), isPremium: false, finished, history: [finished, done("w1")] }),
    false,
  );
});

test("first-workout: earlier recovery days don't count as a first workout", () => {
  const finished = done("w2");
  const history = [finished, done("r1", "Active Recovery")];
  assert.equal(shouldShowFirstWorkout({ state: fresh(), isPremium: false, finished, history }), true);
});

test("first-workout: never for a recovery session, Premium, or once shown", () => {
  const recovery = done("r1", "Active Recovery");
  assert.equal(shouldShowFirstWorkout({ state: fresh(), isPremium: false, finished: recovery, history: [recovery] }), false);
  const finished = done("w1");
  assert.equal(shouldShowFirstWorkout({ state: fresh(), isPremium: true, finished, history: [finished] }), false);
  const shown = markMomentShown(fresh(), "first-workout", now);
  assert.equal(shouldShowFirstWorkout({ state: shown, isPremium: false, finished, history: [finished] }), false);
  assert.equal(shouldShowFirstWorkout({ state: fresh(), isPremium: false, finished: null, history: [] }), false);
});

const weekOne = (over: Partial<Parameters<typeof shouldShowWeekOne>[0]> = {}) =>
  shouldShowWeekOne({
    state: fresh(),
    isPremium: false,
    signupAt: daysAgo(7),
    history: [done("w1")],
    now,
    busy: false,
    ...over,
  });

test("week-one: shows 7 days after sign-up with at least one completed session", () => {
  assert.equal(weekOne(), true);
  assert.equal(weekOne({ signupAt: daysAgo(30) }), true);
});

test("week-one: waits for day 7 and for a completed training session", () => {
  assert.equal(weekOne({ signupAt: daysAgo(6.9) }), false);
  assert.equal(weekOne({ history: [] }), false);
  assert.equal(weekOne({ history: [planned("w1"), done("r1", "Active Recovery")] }), false);
  assert.equal(weekOne({ signupAt: null }), false);
  assert.equal(weekOne({ signupAt: "not a date" }), false);
});

test("week-one: never for Premium, while busy, or once shown", () => {
  assert.equal(weekOne({ isPremium: true }), false);
  assert.equal(weekOne({ busy: true }), false);
  assert.equal(weekOne({ state: markMomentShown(fresh(), "week-one", new Date(now.getTime() - 3 * DAY)) }), false);
});

test("week-one: spaced from another automatic paywall by the cooldown", () => {
  const justNow = markMomentShown(fresh(), "first-workout", new Date(now.getTime() - 60_000));
  assert.equal(weekOne({ state: justNow }), false);
  const later = markMomentShown(fresh(), "intro", new Date(now.getTime() - (AUTO_COOLDOWN_HOURS + 1) * 3_600_000));
  assert.equal(weekOne({ state: later }), true);
});

test("moment state: persisted round-trip, per user, tolerant of bad data", () => {
  const shown = markMomentShown(fresh(), "first-workout", now);
  assert.deepEqual(parseMomentState(JSON.stringify(shown)), shown);
  assert.equal(shown.firstWorkoutAt, now.toISOString());
  assert.equal(shown.lastAutoAt, now.toISOString());
  assert.equal(shown.weekOneAt, null);
  assert.deepEqual(parseMomentState(null), EMPTY_MOMENTS);
  assert.deepEqual(parseMomentState("{oops"), EMPTY_MOMENTS);
  assert.deepEqual(parseMomentState('{"weekOneAt": 5}'), EMPTY_MOMENTS);
  assert.notEqual(momentStorageKey("a"), momentStorageKey("b"));
  const intro = markMomentShown(shown, "intro", new Date(now.getTime() + DAY));
  assert.equal(intro.firstWorkoutAt, shown.firstWorkoutAt);
  assert.notEqual(intro.lastAutoAt, shown.lastAutoAt);
});

const weekTrial = { price: 0, priceString: "$0.00", cycles: 1, periodUnit: "WEEK", periodNumberOfUnits: 1 };

test("trial: shown only when StoreKit says the user is eligible", () => {
  assert.deepEqual(introOfferFor(weekTrial, "eligible"), { free: true, count: 7, unit: "DAY", priceString: "$0.00" });
  assert.equal(introOfferFor(weekTrial, "ineligible"), null);
  assert.equal(introOfferFor(weekTrial, "unknown"), null);
  assert.equal(introOfferFor(weekTrial, "none"), null);
  assert.equal(introOfferFor(null, "eligible"), null);
});

test("trial: day-based trials and paid intro offers", () => {
  const days = introOfferFor({ ...weekTrial, periodUnit: "DAY", periodNumberOfUnits: 7 }, "eligible");
  assert.deepEqual(days, { free: true, count: 7, unit: "DAY", priceString: "$0.00" });
  const paid = introOfferFor({ price: 2.99, priceString: "$2.99", cycles: 1, periodUnit: "MONTH", periodNumberOfUnits: 1 }, "eligible");
  assert.deepEqual(paid, { free: false, count: 1, unit: "MONTH", priceString: "$2.99" });
});

test("trial: RevenueCat eligibility codes", () => {
  assert.equal(introStatusFromCode(2), "eligible");
  assert.equal(introStatusFromCode(1), "ineligible");
  assert.equal(introStatusFromCode(3), "none");
  assert.equal(introStatusFromCode(0), "unknown");
  assert.equal(introStatusFromCode(undefined), "unknown");
});
