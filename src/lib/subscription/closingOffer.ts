/**
 * One-time offer shown when someone closes the paywall. The discount is a real
 * App Store product that Pedro configures; nothing is priced in code.
 *
 * App Store Connect: auto-renewable subscription `zync_premium_yearly_offer`
 * in the same subscription group as Premium, priced below the regular yearly.
 * RevenueCat: attach it to the "premium" entitlement and create the offering
 * `zync_closing_offer` with one Annual package pointing at it. Optional
 * offering metadata `{ "enabled": false }` hides it without an app release.
 *
 * Hidden (returns null) unless that offering exists, has a paid annual
 * package, and is cheaper than the current yearly package.
 */
export const CLOSING_OFFERING_ID = "zync_closing_offer";

type ProductLike = { identifier: string; price: number; priceString: string };
type PackageLike = { identifier: string; packageType: string; product: ProductLike };
type OfferingLike<P extends PackageLike = PackageLike> = {
  identifier: string;
  metadata?: Record<string, unknown> | null;
  availablePackages: readonly P[];
};

export function pickClosingPackage<P extends PackageLike>(input: {
  all: Record<string, OfferingLike<P>> | null | undefined;
  regular: readonly PackageLike[];
}): P | null {
  const offering = input.all?.[CLOSING_OFFERING_ID];
  if (!offering || offering.metadata?.enabled === false) return null;
  const pkg =
    offering.availablePackages.find((p) => p.packageType === "ANNUAL") ?? offering.availablePackages[0] ?? null;
  if (!pkg || !(pkg.product.price > 0)) return null;
  const regularYearly = input.regular.find((p) => p.packageType === "ANNUAL");
  if (regularYearly) {
    if (regularYearly.product.identifier === pkg.product.identifier) return null;
    if (!(pkg.product.price < regularYearly.product.price)) return null;
  }
  return pkg;
}

/** Savings vs. the regular yearly price, from real store prices only (0 when unknown). */
export function closingSavingsPct(offerPrice: number, regularYearlyPrice: number | null | undefined): number {
  if (!regularYearlyPrice || !(offerPrice > 0) || offerPrice >= regularYearlyPrice) return 0;
  return Math.floor((1 - offerPrice / regularYearlyPrice) * 100);
}
