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
  /** Yearly vs 12 × monthly, rounded down; 0 when unknown or not cheaper. */
  savePct: number;
};

export type MoneyFormat = (amount: number, currencyCode: string) => string | null;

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
    const pct = Math.floor((1 - yearly.price / (monthly.price * 12)) * 100);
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
