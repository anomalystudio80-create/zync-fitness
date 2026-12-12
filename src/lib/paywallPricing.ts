/**
 * Price anchoring for every paywall, from live store prices only (pure).
 * Displayed amounts always come from RevenueCat `priceString` / `pricePerMonthString`
 * when offerings load. Numeric math uses `product.price` from the same offering.
 * USD list prices exist only for screenshot / offline previews.
 */

export type ProductLike = {
  price: number;
  priceString: string;
  pricePerMonthString?: string | null;
  currencyCode?: string | null;
};

export type PackageLike = { identifier: string; packageType: string; product: ProductLike };

export type PriceAnchor = {
  /** Yearly price expressed per month, localized (store string or Intl). */
  yearlyPerMonth: string | null;
  /** The monthly plan's localized priceString (never a hardcoded USD). */
  monthlyPrice: string | null;
  /** Yearly vs 12 × monthly, floored whole percent; 0 when unknown or not cheaper. */
  savePct: number;
};

export type MoneyFormat = (amount: number, currencyCode: string) => string | null;

/** Preview-only catalogs — never shown when real offerings exist. */
export type PreviewMarket = "US" | "CO" | "EU" | "AE";

export const PREVIEW_MARKETS: Record<
  PreviewMarket,
  { monthly: ProductLike; yearly: ProductLike }
> = {
  US: {
    monthly: { price: 12.99, priceString: "$12.99", currencyCode: "USD" },
    yearly: { price: 99.99, priceString: "$99.99", currencyCode: "USD" },
  },
  CO: {
    monthly: { price: 49_900, priceString: "COP 49.900", currencyCode: "COP" },
    yearly: { price: 299_900, priceString: "COP 299.900", currencyCode: "COP" },
  },
  EU: {
    monthly: { price: 14.99, priceString: "€14.99", currencyCode: "EUR" },
    yearly: { price: 99.99, priceString: "€99.99", currencyCode: "EUR" },
  },
  AE: {
    monthly: { price: 49.99, priceString: "AED 49.99", currencyCode: "AED" },
    yearly: { price: 399.99, priceString: "AED 399.99", currencyCode: "AED" },
  },
};

/** @deprecated Prefer PREVIEW_MARKETS.US — kept for existing preview imports. */
export const ZYNC_US_LIST = {
  monthly: { price: PREVIEW_MARKETS.US.monthly.price, priceString: PREVIEW_MARKETS.US.monthly.priceString },
  yearly: { price: PREVIEW_MARKETS.US.yearly.price, priceString: PREVIEW_MARKETS.US.yearly.priceString },
} as const;

/** Mock packages for screenshots / offline only. */
export function previewOfferPackages(market: PreviewMarket = "US"): PackageLike[] {
  const row = PREVIEW_MARKETS[market] ?? PREVIEW_MARKETS.US;
  return [
    {
      identifier: `preview_monthly_${market}`,
      packageType: "MONTHLY",
      product: { ...row.monthly },
    },
    {
      identifier: `preview_yearly_${market}`,
      packageType: "ANNUAL",
      product: { ...row.yearly },
    },
  ];
}

/**
 * Savings badge math: floor(1 - yearly / (monthly × 12)) as a whole percent.
 * Returns 0 when either price is missing or yearly is not cheaper.
 */
export function savingsPct(yearlyPrice: number, monthlyPrice: number): number {
  if (!(yearlyPrice > 0) || !(monthlyPrice > 0)) return 0;
  const pct = Math.floor((1 - yearlyPrice / (monthlyPrice * 12)) * 100);
  return pct > 0 ? pct : 0;
}

export function priceAnchor(packages: readonly PackageLike[], format?: MoneyFormat): PriceAnchor {
  const yearly = packages.find((p) => p.packageType === "ANNUAL")?.product ?? null;
  const monthly = packages.find((p) => p.packageType === "MONTHLY")?.product ?? null;

  let yearlyPerMonth: string | null = null;
  if (yearly && yearly.price > 0) {
    const fromStore = yearly.pricePerMonthString?.trim();
    if (fromStore) {
      yearlyPerMonth = tidyCurrencyGap(fromStore);
    } else if (format && yearly.currencyCode) {
      yearlyPerMonth = format(yearly.price / 12, yearly.currencyCode);
    }
  }

  return {
    yearlyPerMonth,
    monthlyPrice: monthly && monthly.price > 0 ? tidyCurrencyGap(monthly.priceString) : null,
    savePct: yearly && monthly ? savingsPct(yearly.price, monthly.price) : 0,
  };
}

/** Yearly stays the default selection; else the first package. */
export function defaultPackageId(packages: readonly PackageLike[]): string | null {
  return (packages.find((p) => p.packageType === "ANNUAL") ?? packages[0])?.identifier ?? null;
}

/**
 * Collapse "$ 24.992" → "$24.992" (and NBSP variants). Keeps "COP 24.992"
 * because letter currency codes stay spaced.
 */
export function tidyCurrencyGap(formatted: string): string {
  return formatted.replace(/([^\p{L}\d\s])[\u00a0\s]+(?=[\d])/gu, "$1");
}

/**
 * Intl currency formatter using the currency's ISO fraction digits
 * (COP → 0 decimals, USD/EUR/AED → 2). Null if the runtime can't format it.
 */
export const intlMoney: MoneyFormat = (amount, currencyCode) => {
  try {
    return tidyCurrencyGap(
      new Intl.NumberFormat(undefined, {
        style: "currency",
        currency: currencyCode,
        currencyDisplay: "narrowSymbol",
      }).format(amount),
    );
  } catch {
    return null;
  }
};

/** Optional locale-pinned formatter for tests / previews. */
export function intlMoneyForLocale(locale: string): MoneyFormat {
  return (amount, currencyCode) => {
    try {
      return tidyCurrencyGap(
        new Intl.NumberFormat(locale, {
          style: "currency",
          currency: currencyCode,
          currencyDisplay: "narrowSymbol",
        }).format(amount),
      );
    } catch {
      return null;
    }
  };
}

export function isPreviewMarket(value: string | undefined | null): value is PreviewMarket {
  return value === "US" || value === "CO" || value === "EU" || value === "AE";
}
