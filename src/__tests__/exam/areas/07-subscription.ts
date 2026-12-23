import {
  addRoutine,
  emptyRoutinesState,
  generateRoutineFromSplit,
  getActiveRoutine,
  onPremiumDowngrade,
} from "@/lib/routines";
import { expect, type ExamArea } from "../harness.ts";
import { excerpt, readSrc } from "../source.ts";

export const subscriptionArea: ExamArea = {
  id: "7",
  name: "Subscription / RevenueCat Gating",
  checks: [
    {
      id: "7.1",
      name: "Genuine downgrade keeps saved routines and clears activeRoutineId",
      run() {
        let state = emptyRoutinesState();
        const seed = generateRoutineFromSplit({
          kind: "ppl_3",
          trainingDays: 3,
          sessionMinutes: 45,
          equipment: ["dumbbells"],
        });
        state = addRoutine(state, seed, true);
        expect(getActiveRoutine(state)?.id === seed.id, "seed was not activated");
        const down = onPremiumDowngrade(state);
        expect(down.activeRoutineId == null, "downgrade left an active routine");
        expect(down.routines.length === 1 && down.routines[0]!.id === seed.id, "downgrade deleted saved routines");
      },
    },
    {
      id: "7.2",
      name: "isPremium is false until RevenueCat customer info arrives (cold start)",
      run() {
        const provider = readSrc("src/lib/subscription/index.tsx");
        expect(/const \[isLoading, setIsLoading\] = useState\(isEnabled\)/.test(provider), "isLoading does not start true when RC is enabled");
        expect(
          /resolveIsPremium\(/.test(provider) && /fallbackPremium/.test(provider) && /hasPremium\(info\)/.test(provider),
          "isPremium formula changed — update this check",
        );
        expect(
          /const \[info, setInfo\] = useState<CustomerInfo \| null>\(null\)/.test(provider),
          "info no longer starts null",
        );
        // With info === null and fallbackPremium false, hasPremium(null) is false
        // so isPremium is false the entire time isLoading is true. That's the
        // cold-start hazard RoutinesProvider must ignore.
      },
    },
    {
      id: "7.3",
      name: "RoutinesProvider must not run onPremiumDowngrade while RevenueCat isLoading",
      run() {
        const provider = readSrc("src/hooks/RoutinesProvider.tsx");
        expect(/useSubscription\(\)/.test(provider), "RoutinesProvider dropped useSubscription");
        expect(/onPremiumDowngrade/.test(provider), "RoutinesProvider dropped onPremiumDowngrade");

        const hook = excerpt("src/hooks/RoutinesProvider.tsx", /export function RoutinesProvider/, /const refresh = /);
        const readsLoading = /isLoading/.test(hook);
        expect(
          readsLoading,
          "RoutinesProvider destructures isPremium only. On a cold start isLoading===true and isPremium===false, so refresh() persists onPremiumDowngrade and wipes activeRoutineId before RevenueCat returns.",
        );

        const refresh = excerpt("src/hooks/RoutinesProvider.tsx", /const refresh = useCallback/, /useEffect\(\(\) => \{/);
        const gated =
          /isLoading/.test(refresh) ||
          /if \(isLoading\)/.test(provider);
        const premature =
          /shouldApplyPremiumDowngrade\(/.test(refresh) &&
          /writeRoutinesState\(userId, onPremiumDowngrade\(next\)\)/.test(refresh);
        expect(premature, "downgrade write is gone — update this check");
        expect(
          /isLoading:\s*subscriptionLoading/.test(refresh) || /isLoading/.test(refresh),
          "shouldApplyPremiumDowngrade must see RevenueCat isLoading",
        );
        expect(
          gated,
          "refresh() writes onPremiumDowngrade whenever !isPremium, with no isLoading guard. That persist is destructive: when RC later reports premium, the store is already wiped.",
        );
      },
    },
    {
      id: "7.4",
      name: "Paywall / intro wait on isLoading; genuine !isPremium after load still downgrades",
      run() {
        const tabs = readSrc("app/(tabs)/_layout.tsx");
        expect(/isLoading/.test(tabs) && /takeIntroPaywall/.test(tabs), "intro paywall does not wait for isLoading");

        const refresh = excerpt("src/hooks/RoutinesProvider.tsx", /const refresh = useCallback/, /useEffect\(\(\) => \{/);
        expect(
          /onPremiumDowngrade/.test(refresh),
          "there is no genuine downgrade path once isLoading is false && !isPremium",
        );
      },
    },
    {
      id: "7.5",
      name: "CustomRoutinePaywallScreen surfaces StoreKit error alerts (PR #17)",
      run() {
        const custom = readSrc("src/screens/CustomRoutinePaywallScreen.tsx");
        const main = readSrc("src/screens/PaywallScreen.tsx");
        expect(/Alert\.alert\(t\("paywall\.errorTitle"\)/.test(main), "PaywallScreen dropped the error alert");
        expect(/Alert\.alert\(t\("paywall\.errorTitle"\)/.test(custom), "custom-routine paywall dropped the error alert");
        expect(/purchase_failed/.test(custom) && /restore_failed/.test(custom), "custom paywall does not handle StoreKit failures");
        expect(/paywall\.restoredTitle/.test(custom), "custom paywall dropped restore success");
        expect(/paywall\.nothingTitle/.test(custom), "custom paywall dropped empty-restore copy");
        const errorAlerts = custom.match(/Alert\.alert\(t\("paywall\.errorTitle"\)/g) ?? [];
        expect(errorAlerts.length >= 2, "purchase and restore failures both need an error alert");
        expect(/errorTitle: "La compra falló"/.test(readSrc("src/i18n/es.ts")), "ES paywall error title drifted");
      },
    },
  ],
};
