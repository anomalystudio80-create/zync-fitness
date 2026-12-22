import type { UserProfile } from "@/types/database";
import { expect, type ExamArea } from "../harness.ts";
import { excerpt, readSrc } from "../source.ts";

/** Mirrors `isProfileComplete` in src/services/database.ts without importing the backend switch. */
function isProfileComplete(profile: UserProfile | null): boolean {
  return Boolean(profile && profile.age !== null && profile.weight_kg !== null);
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
        expect(isProfileComplete(profile({})), "age+weight profile should be complete");
        expect(!isProfileComplete(profile({ age: null })), "missing age must be incomplete");
        expect(!isProfileComplete(profile({ weight_kg: null })), "missing weight must be incomplete");
        expect(!isProfileComplete(null), "null profile must be incomplete");
        expect(
          /profile && profile\.age !== null && profile\.weight_kg !== null/.test(
            readSrc("src/services/database.ts"),
          ),
          "isProfileComplete in database.ts no longer keys off age + weight_kg",
        );

        const sync = excerpt("src/hooks/useAuth.tsx", /const syncOnboarding = /, /\/\/ Restore a persisted session/);
        expect(/flag === null/.test(sync), "syncOnboarding no longer treats a missing local flag as first launch on this device");
        expect(/isProfileComplete\(nextProfile\)/.test(sync), "returning device does not adopt the server profile completeness");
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
        const setsSessionBeforeProfile = /setSession\(restored\)/.test(bootstrap) && /loadProfile/.test(bootstrap);
        expect(setsSessionBeforeProfile, "bootstrap no longer restores the session before loadProfile");
        const catchSetsOnboarded = /catch \(bootstrapError\)[\s\S]{0,200}setOnboarded/.test(bootstrap);
        expect(
          catchSetsOnboarded,
          "If loadProfile throws after setSession(restored), onboarded stays null. status is 'loading' whenever session is set and onboarded is null, so SplashScreen never yields to retry/error.",
        );

        const status = excerpt("src/hooks/useAuth.tsx", /const status: AuthStatus =/, /return \{/);
        const hang =
          /onboarded === null/.test(status) &&
          /\? "loading"/.test(status);
        expect(hang, "status machine no longer maps onboarded=null to loading — update this check");
        // Desired: hang is false. Current: hang is true, so the expect(catchSetsOnboarded) above fails first.
        expect(
          !hang || catchSetsOnboarded,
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
        expect(/loadProfile/.test(listener), "onAuthStateChange dropped loadProfile");
        expect(
          /syncOnboarding/.test(listener),
          "onAuthStateChange loads the profile but never calls syncOnboarding, so a restored session on a new device can sit at onboarded=null (Splash) until bootstrap finishes — and never recover if bootstrap already failed.",
        );
      },
    },
  ],
};
