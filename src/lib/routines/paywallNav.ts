import { router } from "expo-router";

import { trackPaywallEvent } from "@/lib/paywallEvents";

import { CUSTOM_ROUTINE_MOMENT } from "./gating";
import type { SplitKind } from "./types";

/** Dedicated custom-routine paywall (visually distinct from Coach paywall). */
export function openCustomRoutinePaywall(input: {
  source: string;
  kind?: SplitKind | null;
}): void {
  trackPaywallEvent("custom_routine_locked", {
    source: input.source,
    ...(input.kind ? { kind: input.kind } : {}),
  });
  router.push({
    pathname: "/paywall-custom-routine",
    params: {
      moment: CUSTOM_ROUTINE_MOMENT,
      ...(input.kind ? { kind: input.kind } : {}),
    },
  });
}
