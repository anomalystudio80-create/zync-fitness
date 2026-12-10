/**
 * Price anchoring for the paywall, from live store prices only (pure).
 * Nothing here is hardcoded: if a price is missing, the line is hidden.
 */
type ProductLike = {
  price: number;
  priceString: string;
  pricePerMonthString?: string | null;
  currencyCode?: string | null;
};
type PackageLike = { identifier: string; packageType: string; product: ProductLike };

export type PriceAnchor = {
  /** Yearly price expressed per month, e.g. "$4,17". */
  yearlyPerMonth: string | null;
  /** The monthly plan's price string, shown next to the yearly one. */
  monthlyPrice: string | null;
  /** Yearly vs 12 × monthly, nearest percent; 0 when unknown or not cheaper. */
  savePct: number;
};

export type MoneyFormat = (amount: number, currencyCode: string) => string | null;

/** US store list prices — only for screenshots / offline fallbacks, never invent other numbers. */
export const ZYNC_US_LIST = {
  monthly: { price: 12.99, priceString: "$12.99" },
  yearly: { price: 99.99, priceString: "$99.99" },
} as const;

/** Mock packages matching live US offerings (for previews when RevenueCat is offline). */
export function previewOfferPackages(): PackageLike[] {
  return [
    {
      identifier: "preview_monthly",
      packageType: "MONTHLY",
      product: {
        price: ZYNC_US_LIST.monthly.price,
        priceString: ZYNC_US_LIST.monthly.priceString,
        currencyCode: "USD",
      },
    },
    {
      identifier: "preview_yearly",
      packageType: "ANNUAL",
      product: {
        price: ZYNC_US_LIST.yearly.price,
        priceString: ZYNC_US_LIST.yearly.priceString,
        currencyCode: "USD",
      },
    },
  ];
}

export function priceAnchor(packages: readonly PackageLike[], format?: MoneyFormat): PriceAnchor {
  const yearly = packages.find((p) => p.packageType === "ANNUAL")?.product ?? null;
  const monthly = packages.find((p) => p.packageType === "MONTHLY")?.product ?? null;
  let yearlyPerMonth: string | null = null;
  if (yearly && yearly.price > 0) {
    yearlyPerMonth = yearly.pricePerMonthString || null;
    if (!yearlyPerMonth && format && yearly.currencyCode) {
      yearlyPerMonth = format(yearly.price / 12, yearly.currencyCode);
    }
  }
  let savePct = 0;
  if (yearly && monthly && yearly.price > 0 && monthly.price > 0) {
    const pct = Math.round((1 - yearly.price / (monthly.price * 12)) * 100);
    savePct = pct > 0 ? pct : 0;
  }
  return {
    yearlyPerMonth,
    monthlyPrice: monthly && monthly.price > 0 ? monthly.priceString : null,
    savePct,
  };
}

/** Yearly stays the default selection; else the first package. */
export function defaultPackageId(packages: readonly PackageLike[]): string | null {
  return (packages.find((p) => p.packageType === "ANNUAL") ?? packages[0])?.identifier ?? null;
}

/** Intl currency formatter; null if the runtime can't format it. */
export const intlMoney: MoneyFormat = (amount, currencyCode) => {
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency: currencyCode }).format(amount);
  } catch {
    return null;
  }
};
