import assert from "node:assert/strict";
import { test } from "node:test";

import {
  intlMoneyForLocale,
  PREVIEW_MARKETS,
  previewOfferPackages,
  priceAnchor,
  savingsPct,
  tidyCurrencyGap,
} from "../src/lib/paywallPricing.ts";

const pkg = (
  packageType: string,
  price: number,
  priceString: string,
  extra: Record<string, unknown> = {},
) => ({
  identifier: packageType.toLowerCase(),
  packageType,
  product: { price, priceString, ...extra },
});

test("savingsPct floors whole percents from store numeric prices", () => {
  // US $12.99 / $99.99 → 35%
  assert.equal(savingsPct(99.99, 12.99), 35);
  // Colombia COP 49.900 / 299.900 → 49%
  assert.equal(savingsPct(299_900, 49_900), 49);
  // Spain / most EU €14.99 / €99.99 → 44%
  assert.equal(savingsPct(99.99, 14.99), 44);
  // UAE AED 49.99 / 399.99 → 33%
  assert.equal(savingsPct(399.99, 49.99), 33);

  assert.equal(savingsPct(0, 12.99), 0);
  assert.equal(savingsPct(99.99, 0), 0);
  assert.equal(savingsPct(155.88, 12.99), 0, "not cheaper than 12× monthly");
});

test("priceAnchor uses localized priceString and floored savings", () => {
  for (const market of ["US", "CO", "EU", "AE"] as const) {
    const row = PREVIEW_MARKETS[market];
    const anchor = priceAnchor([
      pkg("MONTHLY", row.monthly.price, row.monthly.priceString, {
        currencyCode: row.monthly.currencyCode,
      }),
      pkg("ANNUAL", row.yearly.price, row.yearly.priceString, {
        currencyCode: row.yearly.currencyCode,
      }),
    ]);
    assert.equal(anchor.monthlyPrice, row.monthly.priceString, market);
    assert.equal(anchor.savePct, savingsPct(row.yearly.price, row.monthly.price), market);
    assert.ok(anchor.savePct > 0, market);
  }

  assert.equal(
    priceAnchor([pkg("ANNUAL", 99.99, "$99.99", { currencyCode: "USD" })]).savePct,
    0,
    "hide badge when monthly is missing",
  );
  assert.equal(
    priceAnchor([pkg("MONTHLY", 12.99, "$12.99", { currencyCode: "USD" })]).savePct,
    0,
    "hide badge when yearly is missing",
  );
});

test("yearly per-month prefers RevenueCat pricePerMonthString", () => {
  const anchor = priceAnchor([
    pkg("MONTHLY", 49_900, "COP 49.900", { currencyCode: "COP" }),
    pkg("ANNUAL", 299_900, "COP 299.900", {
      currencyCode: "COP",
      pricePerMonthString: "COP 24.992",
    }),
  ]);
  assert.equal(anchor.yearlyPerMonth, "COP 24.992");
  assert.equal(anchor.savePct, 49);
});

test("tidyCurrencyGap collapses symbol gaps but keeps letter codes", () => {
  assert.equal(tidyCurrencyGap("$ 24.992"), "$24.992");
  assert.equal(tidyCurrencyGap("$\u00a024.992"), "$24.992");
  assert.equal(tidyCurrencyGap("€ 14,99"), "€14,99");
  assert.equal(tidyCurrencyGap("COP 24.992"), "COP 24.992");
  assert.equal(tidyCurrencyGap("COP 24.992"), "COP 24.992");
});

test("yearly per-month falls back to Intl with COP zero decimals", () => {
  const format = intlMoneyForLocale("es-CO");
  const anchor = priceAnchor(
    [
      pkg("MONTHLY", 49_900, "COP 49.900", { currencyCode: "COP" }),
      pkg("ANNUAL", 299_900, "COP 299.900", { currencyCode: "COP" }),
    ],
    format,
  );
  assert.ok(anchor.yearlyPerMonth, "formats per-month");
  // 299900/12 ≈ 24991.67 → COP rounds to a whole peso string with no fraction digits.
  // narrowSymbol in es-CO often yields "$24.992" (no space after $).
  assert.match(anchor.yearlyPerMonth!, /24\.?991|24\.?992/);
  assert.doesNotMatch(anchor.yearlyPerMonth!, /\$\s/);
  assert.equal(anchor.monthlyPrice, "COP 49.900");
});

test("previewOfferPackages stay preview-only and match market catalogs", () => {
  const co = previewOfferPackages("CO");
  assert.equal(co.length, 2);
  assert.equal(co.find((p) => p.packageType === "ANNUAL")?.product.priceString, "COP 299.900");
  assert.equal(priceAnchor(co).savePct, 49);

  const us = previewOfferPackages("US");
  assert.equal(us.find((p) => p.packageType === "ANNUAL")?.product.priceString, "$99.99");
  assert.equal(priceAnchor(us).savePct, 35);
});
