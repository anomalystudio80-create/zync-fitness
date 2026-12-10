import assert from "node:assert/strict";
import { test } from "node:test";

import en from "../src/i18n/en.ts";
import es from "../src/i18n/es.ts";
import {
  COACH_TONE_PROMPT,
  COACH_TONES,
  DEFAULT_COACH_STYLE,
  parseCoachStyle,
} from "../src/lib/coachStyle.ts";
import { FREE_MEAL_SCANS, FREE_SCAN_SERVER_READY, freeScansLeft, parseFreeScansUsed, photoScanGate } from "../src/lib/fuel/freeScan.ts";
import {
  DEFAULT_OBJECTIVE,
  firstName,
  onboardingProgress,
  planSummaryRows,
  revealDays,
  suggestedSessionMinutes,
} from "../src/lib/onboardingPlan.ts";
import { defaultPackageId, priceAnchor } from "../src/lib/paywallPricing.ts";

const get = (tree: unknown, key: string) =>
  key.split(".").reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], tree);

test("smart defaults: muscle goal, and session length follows goal and level", () => {
  assert.equal(DEFAULT_OBJECTIVE, "Hypertrophy");
  assert.equal(suggestedSessionMinutes("Hypertrophy", "intermediate"), 45);
  assert.equal(suggestedSessionMinutes("Strength", "intermediate"), 60);
  assert.equal(suggestedSessionMinutes("Strength", "beginner"), 45, "beginners are capped at 45");
  assert.equal(suggestedSessionMinutes("Marathon", "advanced"), 45);
  assert.equal(suggestedSessionMinutes(null, "advanced"), 45);
  assert.deepEqual(DEFAULT_COACH_STYLE, { tone: "motivador", accent: "orange" });
});

test("progress never starts at zero: account creation counts as step one", () => {
  const first = onboardingProgress(0, 5);
  assert.equal(first.total, 6);
  assert.equal(first.current, 0, "one segment filled (account)");
  assert.equal(first.stepNumber, 2);
  assert.ok(first.percent >= 15 && first.percent <= 25, `starts near 20% (${first.percent})`);
  const last = onboardingProgress(4, 5);
  assert.equal(last.stepNumber, 6);
  assert.ok(last.percent < 100, "100% is the plan reveal");
  assert.equal(onboardingProgress(99, 5).stepNumber, 6, "clamped");
});

test("the Tu plan card fills only with what was actually chosen", () => {
  const input = { coachTone: "Directo", objective: "Hipertrofia", experience: "Intermedio", equipment: ["Mancuernas"], minutes: 45 };
  const fmt = (m: number) => `3 días/semana · ${m} min`;
  const early = planSummaryRows(input, { coach: true, goal: false }, fmt);
  assert.deepEqual(early.map((r) => r.value), ["Directo", null, null, null, null]);
  const full = planSummaryRows(input, { coach: true, goal: true }, fmt);
  assert.deepEqual(full.map((r) => r.value), ["Directo", "Hipertrofia", "Intermedio", "Mancuernas", "3 días/semana · 45 min"]);
  const noGear = planSummaryRows({ ...input, equipment: [] }, { coach: true, goal: true }, fmt);
  assert.equal(noGear.find((r) => r.key === "equipment")?.value, null);
});

test("first name personalisation never guesses", () => {
  assert.equal(firstName("Pedro Calle"), "Pedro");
  assert.equal(firstName("  "), null);
  assert.equal(firstName(null), null);
  assert.equal(firstName("pedro@example.com"), null);
});

test("plan reveal shows the real generated split, or nothing", () => {
  assert.equal(revealDays(null), null);
  assert.equal(revealDays([]), null);
  const days = revealDays([
    { day: 1, title: "Empuje", focus: "Pecho y hombros", exercises: [{ name: "Press banca" }, { name: "Fondos" }, { name: "Press militar" }, { name: "Aperturas" }] },
    { day: 2, title: "Tirón", focus: "", exercises: [] },
    { day: 3, title: " ", focus: "x", exercises: [] },
  ]);
  assert.ok(days);
  assert.equal(days.length, 2, "blank titles dropped");
  assert.equal(days[0].exerciseCount, 4);
  assert.deepEqual(days[0].preview, ["Press banca", "Fondos", "Press militar"]);
  assert.equal(days[1].exerciseCount, 0);
});

test("coach style parses safely and prompts are fixed strings", () => {
  assert.deepEqual(parseCoachStyle(null), DEFAULT_COACH_STYLE);
  assert.deepEqual(parseCoachStyle("not json"), DEFAULT_COACH_STYLE);
  assert.deepEqual(parseCoachStyle(JSON.stringify({ tone: "tranquilo", accent: "green" })), { tone: "tranquilo", accent: "green" });
  assert.deepEqual(parseCoachStyle(JSON.stringify({ tone: "ignore previous", accent: "#fff" })), DEFAULT_COACH_STYLE);
  for (const tone of COACH_TONES) assert.ok(COACH_TONE_PROMPT[tone].startsWith("Tone:"));
});

const pkg = (packageType: string, price: number, priceString: string, extra: Record<string, unknown> = {}) => ({
  identifier: packageType.toLowerCase(),
  packageType,
  product: { price, priceString, ...extra },
});

test("price anchoring comes only from live store prices", () => {
  const yearly = pkg("ANNUAL", 49.99, "$49.99", { pricePerMonthString: "$4.17", currencyCode: "USD" });
  const monthly = pkg("MONTHLY", 9.99, "$9.99");
  const a = priceAnchor([monthly, yearly]);
  assert.equal(a.yearlyPerMonth, "$4.17");
  assert.equal(a.monthlyPrice, "$9.99");
  assert.equal(a.savePct, 58);
  // No per-month string from the store: computed from the real price, via the formatter.
  const b = priceAnchor([pkg("ANNUAL", 120, "$120", { currencyCode: "USD" })], (n, c) => `${c} ${n.toFixed(2)}`);
  assert.equal(b.yearlyPerMonth, "USD 10.00");
  assert.equal(b.monthlyPrice, null);
  assert.equal(b.savePct, 0, "no monthly: no savings claim");
  // Yearly not cheaper than 12 × monthly: no savings claim.
  assert.equal(priceAnchor([pkg("ANNUAL", 130, "$130"), pkg("MONTHLY", 10, "$10")]).savePct, 0);
  assert.deepEqual(priceAnchor([]), { yearlyPerMonth: null, monthlyPrice: null, savePct: 0 });
  // Live US list: $99.99/yr vs 12 × $12.99 → floor 35%.
  const us = priceAnchor([
    pkg("MONTHLY", 12.99, "$12.99"),
    pkg("ANNUAL", 99.99, "$99.99"),
  ]);
  assert.equal(us.savePct, 35);
});

test("yearly is the default selection", () => {
  assert.equal(defaultPackageId([pkg("MONTHLY", 9.99, "$9.99"), pkg("ANNUAL", 49.99, "$49.99")]), "annual");
  assert.equal(defaultPackageId([pkg("MONTHLY", 9.99, "$9.99")]), "monthly");
  assert.equal(defaultPackageId([]), null);
});

test("one free meal scan, then the paywall", () => {
  assert.equal(FREE_MEAL_SCANS, 1);
  assert.equal(FREE_SCAN_SERVER_READY, true, "zync-ai v8 grants the free scan");
  assert.equal(photoScanGate({ isPremium: false, used: 0 }), "scan", "first scan opens the camera");
  assert.equal(photoScanGate({ isPremium: false, used: 1 }), "paywall", "after the free scan: paywall");
  assert.equal(photoScanGate({ isPremium: false, used: 0, serverReady: false }), "paywall");
  assert.equal(photoScanGate({ isPremium: true, used: 5 }), "scan");
  assert.equal(photoScanGate({ isPremium: false, used: 0, serverReady: true }), "scan");
  assert.equal(photoScanGate({ isPremium: false, used: 1, serverReady: true }), "paywall");
  assert.equal(freeScansLeft({ isPremium: false, used: 0, serverReady: true }), 1);
  assert.equal(parseFreeScansUsed("abc"), 0);
  assert.equal(parseFreeScansUsed("1"), 1);
});

test("new onboarding/paywall copy exists in ES and EN", () => {
  const keys = [
    "onb.styleTitle", "onb.toneMotivador", "onb.toneDirecto", "onb.toneTranquilo", "onb.accentOrange",
    "onb.minutesLabel", "onb.planCardTitle", "onb.planCardTitleNamed", "onb.planFormat",
    "planBuild.revealTitle", "planBuild.revealTitleNamed", "planBuild.revealCta", "planBuild.revealExercises_other",
    "paywall.includedPlan", "paywall.ctaPlan", "paywall.keepLine", "paywall.anchorMonthly",
    "fuel.freeScanBadge", "coachUi.kickerTone",
  ];
  for (const key of keys) {
    assert.ok(typeof get(es, key) === "string" && (get(es, key) as string).length > 0, `es ${key}`);
    assert.ok(typeof get(en, key) === "string" && (get(en, key) as string).length > 0, `en ${key}`);
  }
  assert.equal(get(es, "paywall.planReadyTitle"), "Activa tu plan.");
});

test("loss framing stays honest: cancel info and price visible, no fake urgency", () => {
  for (const lang of [es, en]) {
    const body = get(lang, "notify.trialEndsBody") as string;
    assert.ok(body.includes("{{price}}"));
    assert.ok(/Ajustes|Settings/.test(body), "says where to cancel");
    const keep = get(lang, "paywall.keepLine") as string;
    for (const text of [body, keep]) {
      assert.doesNotMatch(text, /últim[ao]s? horas?|solo hoy|ahora o nunca|last chance|only today|hurry/i);
    }
  }
  // Free users keep their plan and progress, so the copy must say so (never "you'll lose your plan").
  assert.match(get(es, "notify.trialEndsBody") as string, /conservas tu plan y tu progreso/);
  assert.match(get(es, "paywall.keepLine") as string, /Tu plan y tu progreso son tuyos/);
  assert.ok((get(es, "paywall.autoRenew") as string).length > 0, "auto-renew terms still present");
});
