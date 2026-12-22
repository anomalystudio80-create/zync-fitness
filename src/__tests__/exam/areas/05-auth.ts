import { profileSaveAllowed } from "@/lib/profileLimits";
import type { UserProfile } from "@/types/database";
import { expect, type ExamArea } from "../harness.ts";
import { excerpt, readSrc } from "../source.ts";

/** Mirrors `isProfileComplete` in src/lib/profileComplete.ts (bio fields from onboarding). */
function isProfileComplete(profile: UserProfile | null): boolean {
  return Boolean(profile && profile.biological_sex && profile.objective && profile.experience);
}

const AUTH_FIX =
  "No open PR on this base yet — splash hang / saveProfile swallow live in useAuth + UserProfileProvider.";

function profile(patch: Partial<UserProfile>): UserProfile {
  return {
    id: "u1",
    objective: "Hypertrophy",
    biological_sex: "male",
    age: 28,
    weight_kg: 80,
    height_cm: 178,
    display_name: "Pedro",
    experience: "intermediate",
    equipment: ["full_gym"],
    session_minutes: 45,
    current_streak: 0,
    last_streak_date: null,
    created_at: "2026-12-22T00:00:00.000Z",
    ...patch,
  };
}

export const authArea: ExamArea = {
  id: "5",
  name: "Auth & Onboarding (Fresh Install, Reinstall, Network Failure)",
  checks: [
    {
      id: "5.1",
      name: "Fresh sign-up marks local hasOnboarded false so the welcome flow runs",
      run() {
        const signUp = excerpt("src/hooks/useAuth.tsx", /signUp: \(email, password\)/, /signInWithApple:/);
        expect(
          /hasOnboarded:\s*false/.test(signUp),
          "signUp does not write hasOnboarded: false before the welcome flow",
        );
      },
    },
    {
      id: "5.2",
      name: "saveProfile failure during onboarding does not mark the athlete onboarded",
      knownIssue: AUTH_FIX,
      run() {
        const save = excerpt(
          "src/hooks/UserProfileProvider.tsx",
          /if \(active\) \{/,
          /await writeLocalPrefs\(userId, \{/,
        );
        const swallows =
          /await saveProfile/.test(save) && /catch \{/.test(save);
        expect(
          !swallows,
          "saveBioProfile catches saveProfile errors and continues. writeLocalPrefs({ hasOnboarded: true }) and OnboardingScreen.markOnboarded still run, so a network failure completes onboarding with a local-only profile.",
        );
        const onboarding = excerpt(
          "src/screens/OnboardingScreen.tsx",
          /const startTraining = async/,
          /const advance =/,
        );
        expect(/saveBioProfile/.test(onboarding), "startTraining no longer calls saveBioProfile");
        expect(/markOnboarded/.test(onboarding), "startTraining no longer calls markOnboarded");
      },
    },
    {
      id: "5.3",
      name: "Reinstall with a complete server profile skips onboarding",
      run() {
        expect(isProfileComplete(profile({})), "bio profile should be complete");
        expect(!isProfileComplete(profile({ biological_sex: null })), "missing biological_sex must be incomplete");
        expect(!isProfileComplete(profile({ objective: undefined as never })), "missing objective must be incomplete");
        expect(!isProfileComplete(null), "null profile must be incomplete");
        expect(
          /biological_sex/.test(readSrc("src/lib/profileComplete.ts")) &&
            /isBioProfileComplete/.test(readSrc("src/lib/profileComplete.ts")),
          "isProfileComplete no longer keys off onboarding bio fields (sex, objective, experience)",
        );
        expect(
          isProfileComplete(profile({ age: null, weight_kg: null })),
          "age and weight are Profile-only and must not block a reinstall skip",
        );

        const sync = excerpt("src/hooks/useAuth.tsx", /const syncOnboarding = /, /\/\/ Restore a persisted session/);
        expect(
          /hasOnboarded === null/.test(sync),
          "syncOnboarding no longer treats a missing local flag as first launch on this device",
        );
        expect(
          /deriveOnboardedFromProfile/.test(sync),
          "returning device does not adopt the server profile completeness",
        );
      },
    },
    {
      id: "5.4",
      name: "Already-onboarded reinstall does not re-trigger the intro paywall",
      run() {
        const sub = readSrc("src/lib/subscription/index.tsx");
        expect(/INTRO_PENDING_KEY = "zync.paywall.introPending"/.test(sub), "intro paywall flag is not device-local AsyncStorage");
        expect(/markIntroPaywallPending/.test(sub) && /takeIntroPaywall/.test(sub), "intro paywall helpers missing");

        const onboarding = readSrc("src/screens/OnboardingScreen.tsx");
        expect(/markIntroPaywallPending/.test(onboarding), "intro paywall is not armed from onboarding");

        const tabs = excerpt("app/(tabs)/_layout.tsx", /useEffect\(\(\) => \{/, /return \(/);
        expect(/isLoading/.test(tabs) && /takeIntroPaywall/.test(tabs), "tabs must wait for RevenueCat isLoading before taking the intro paywall");

        const sync = excerpt("src/hooks/useAuth.tsx", /const syncOnboarding = /, /\/\/ Restore a persisted session/);
        expect(
          !/markIntroPaywallPending/.test(sync),
          "syncOnboarding re-arms the intro paywall for returning users",
        );
      },
    },
    {
      id: "5.5",
      name: "Profile fetch failure after a valid session restore does not hang on SplashScreen",
      knownIssue: AUTH_FIX,
      run() {
        const bootstrap = excerpt("src/hooks/useAuth.tsx", /const bootstrap = async/, /void bootstrap\(\)/);
        expect(/hydrateSession\(restored\)/.test(bootstrap), "bootstrap no longer restores the session before loadProfile");

        const hydrate = excerpt("src/hooks/useAuth.tsx", /const hydrateSession = /, /\/\/ Restore a persisted session/);
        const setsSessionBeforeProfile = /setSession\(next\)/.test(hydrate) && /loadProfile/.test(hydrate);
        expect(setsSessionBeforeProfile, "hydrateSession must setSession before loadProfile");
        expect(
          /catch \(hydrateError\)/.test(hydrate) && /setProfileError/.test(hydrate),
          "If loadProfile throws after setSession, onboarded stays null. status is 'loading' whenever session is set and onboarded is null, so SplashScreen never yields to retry/error.",
        );
        expect(/retryProfile/.test(readSrc("src/hooks/useAuth.tsx")), "no retryProfile after a failed fetch");

        const status = excerpt("src/lib/authStatus.ts", /export function resolveAuthStatus/, /export function deriveOnboardedFromProfile/);
        expect(/profileError/.test(status), "status machine dropped the profileError recovery path");
        expect(
          /onboarded === true/.test(status) && /"loading"/.test(status),
          "status machine no longer maps onboarded=null to loading — update this check",
        );
        expect(
          /profileError && !input\.isResolving/.test(status),
          "session + onboarded=null still maps to loading with no recovery path after getProfile throws",
        );
      },
    },
    {
      id: "5.6",
      name: "Auth-state changes re-sync onboarding (not just loadProfile)",
      knownIssue: AUTH_FIX,
      run() {
        const listener = excerpt(
          "src/hooks/useAuth.tsx",
          /backend\.onAuthStateChange/,
          /return \(\) => \{/,
        );
        expect(/hydrateSession/.test(listener), "onAuthStateChange dropped loadProfile");
        const hydrate = excerpt("src/hooks/useAuth.tsx", /const hydrateSession = /, /\/\/ Restore a persisted session/);
        expect(/loadProfile/.test(hydrate), "hydrateSession dropped loadProfile");
        expect(
          /syncOnboarding/.test(hydrate),
          "onAuthStateChange loads the profile but never calls syncOnboarding, so a restored session on a new device can sit at onboarded=null (Splash) until bootstrap finishes — and never recover if bootstrap already failed.",
        );
      },
    },
    {
      id: "5.7",
      name: "Profile Save allows blank age/weight/height; BioProfileGate waits and has Cerrar sesión (PR #17)",
      run() {
        expect(
          profileSaveAllowed({ dirty: true, equipmentCount: 1, age: null, weight: null, height: null }),
          "blank metrics must still allow saving name/goal/equipment",
        );
        expect(
          !profileSaveAllowed({ dirty: false, equipmentCount: 1, age: null, weight: null, height: null }),
          "clean form should not enable Save",
        );
        expect(
          !profileSaveAllowed({ dirty: true, equipmentCount: 1, age: 9, weight: null, height: null }),
          "out-of-range age must still block save",
        );
        const profileSrc = readSrc("app/(tabs)/profile.tsx");
        expect(/profileSaveAllowed/.test(profileSrc), "Profile dropped profileSaveAllowed");
        expect(/disabled=\{!canSave\}/.test(profileSrc), "Save is not gated on canSave");
        expect(!/disabled=\{!dirty \|\| !metricsValid\}/.test(profileSrc), "Save still requires filled metrics");

        const provider = readSrc("src/hooks/UserProfileProvider.tsx");
        expect(/hydrateBioState/.test(provider), "UserProfileProvider dropped hydrateBioState");
        expect(
          /hydrated: !session \|\| hydratedFor === session\.userId/.test(provider),
          "bio hydration flag is gone",
        );
        const gate = readSrc("src/components/BioProfileGate.tsx");
        expect(/if \(!hydrated \|\| isComplete\) return null/.test(gate), "BioProfileGate does not wait for hydration");
        expect(/profile\.signOut/.test(gate) && /void signOut\(\)/.test(gate), "BioProfileGate has no sign-out");
        expect(/Cerrar sesión/.test(readSrc("src/i18n/es.ts")), "ES sign-out copy is not Cerrar sesión");
      },
    },
  ],
};
