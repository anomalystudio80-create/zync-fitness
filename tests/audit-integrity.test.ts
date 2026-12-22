import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

import i18n from "../src/i18n/index.ts";
import {
  shouldAllowLockedWorkoutDelete,
  isPrivilegedWorkoutDeleteRole,
} from "../src/lib/accountDelete.ts";
import {
  deriveOnboardedFromProfile,
  resolveAuthStatus,
} from "../src/lib/authStatus.ts";
import { applyCalorieCorrection } from "../src/lib/fuel/parseMealText.ts";
import { photoEstimateToFoods } from "../src/lib/fuel/photoFoods.ts";
import { parseMealEstimate } from "../src/lib/fuel/mealScan.ts";
import { fuelDraftsFromFoods } from "../src/lib/fuel/saveMeal.ts";
import { entrySourceForFood } from "../src/lib/fuel/totals.ts";
import {
  collectConfirmedSets,
  finishLogsForExercises,
  foldConfirmedSets,
  type SetDraft,
} from "../src/lib/ghostSets.ts";
import {
  isUniqueSetConflictError,
  workoutSetConflictKey,
} from "../src/lib/muscleIntelligence/index.ts";
import {
  persistLoggedExercises,
  sessionFinishErrorMessage,
} from "../src/lib/persistWorkoutLogs.ts";
import { shouldApplyPremiumDowngrade } from "../src/lib/routines/index.ts";
import { stimulusPatches } from "../src/lib/stimulus.ts";
import {
  parseLastKnownPremium,
  resolveIsPremium,
  serializeLastKnownPremium,
} from "../src/lib/subscription/premiumState.ts";
import { isBioProfileComplete, isProfileComplete } from "../src/lib/profileComplete.ts";
import { DEMO_USER_ID, mockBackend } from "../src/services/mockBackend.ts";
import type { UserProfile } from "../src/types/database.ts";
import { lift } from "./fixtures.ts";

const root = path.resolve(import.meta.dirname, "..");
const read = (file: string) => readFileSync(path.join(root, file), "utf8");

const ACCOUNT_DELETE_SQL =
  "supabase/migrations/20261221004000_allow_account_delete_cascade_on_workouts.sql";

const bioProfile = (patch: Partial<UserProfile> = {}): UserProfile => ({
  id: "user-1",
  objective: "Hypertrophy",
  biological_sex: "male",
  weight_kg: null,
  height_cm: null,
  age: null,
  display_name: "Ana",
  experience: "intermediate",
  equipment: ["dumbbells"],
  session_minutes: 45,
  current_streak: 0,
  last_streak_date: null,
  created_at: "2026-12-01T00:00:00.000Z",
  ...patch,
});

function draft(patch: Partial<SetDraft> & Pick<SetDraft, "confirmed">): SetDraft {
  return {
    reps: patch.reps ?? 8,
    weightKg: patch.weightKg ?? 60,
    confirmed: patch.confirmed,
    rir: patch.rir,
    side: patch.side,
  };
}

// --- 1. confirm_workout_sets failures must not mark Completed ---------------

test("1. persistLoggedExercises throws on confirm failure and treats unique conflicts as success", async () => {
  const log = { id: "ex-bench", sets: 1, reps: 8, weight_used: 50, time_minutes: null };
  const rows = [{ workout_exercise_id: "ex-bench", set_index: 1, reps: 8, weight_kg: 50 }];

  await assert.rejects(
    () =>
      persistLoggedExercises([log], rows, {
        writeSummary: async () => lift({ id: "ex-bench", exercise_name: "Bench" }),
        writeSets: async () => {
          throw new Error("Failed to save sets: confirm_workout_sets down");
        },
      }),
    /Failed to save sets/,
  );

  const unique = Object.assign(new Error("duplicate key value violates unique constraint"), {
    code: "23505",
  });
  assert.equal(isUniqueSetConflictError(unique), true);
  const updated = await persistLoggedExercises([log], rows, {
    writeSummary: async () => lift({ id: "ex-bench", exercise_name: "Bench", sets: 1 }),
    writeSets: async () => {
      throw unique;
    },
  });
  assert.equal(updated[0]?.sets, 1);
  assert.equal(
    workoutSetConflictKey({ workout_exercise_id: "ex-1", set_index: 1, side: null }),
    workoutSetConflictKey({ workout_exercise_id: "ex-1", set_index: 1, side: "" }),
  );
});

test("1. finishSession does not mark Completed when confirm_workout_sets fails", async () => {
  const sessionSrc = read("src/services/sessionLog.ts");
  const persistAt = sessionSrc.indexOf("await persistLogs");
  const completeAt = sessionSrc.indexOf('status: "Completed"');
  assert.ok(persistAt >= 0 && completeAt > persistAt);
  assert.doesNotMatch(sessionSrc, /best-effort per-set/);
  const persistSrc = read("src/lib/persistWorkoutLogs.ts");
  assert.match(persistSrc, /throw error/);
  assert.doesNotMatch(persistSrc, /must not fail the\s+session/);

  await mockBackend.reset();
  const created = await mockBackend.createWorkout(DEMO_USER_ID, {
    type: "Workout",
    date: "2099-09-01",
    exercises: [
      {
        exercise_name: "Bench press",
        sets: 3,
        reps: 8,
        weight_used: 60,
        target_muscles: ["chest"],
      },
    ],
  });
  const row = {
    workout_exercise_id: created.exercises[0]!.id,
    set_index: 1,
    reps: 8,
    weight_kg: 60,
    set_type: "working" as const,
    source: "player" as const,
    confirmation_state: "confirmed" as const,
    confirmed_by: "player" as const,
    value_origin: "typed" as const,
  };
  await mockBackend.insertWorkoutSets(DEMO_USER_ID, created.id, [row]);
  await mockBackend.insertWorkoutSets(DEMO_USER_ID, created.id, [row]);
  const sets = await mockBackend.getWorkoutSets(created.id);
  assert.equal(sets.filter((set) => set.set_index === 1).length, 1);
  const still = await mockBackend.getWorkoutForDate(DEMO_USER_ID, "2099-09-01");
  assert.equal(still?.status, "Pending");

  await i18n.changeLanguage("es");
  assert.match(
    sessionFinishErrorMessage(new Error("Failed to save sets: confirm_workout_sets")),
    /no se marcó como completado/i,
  );
  await i18n.changeLanguage("en");
});

test("1. supabase insertWorkoutSetRows treats unique conflicts as idempotent", () => {
  const live = read("src/services/supabaseBackend.ts");
  assert.match(live, /isUniqueSetConflictError/);
  const sql = read("supabase/migrations/20261221003000_harden_workout_lock_and_unilateral_sets.sql");
  assert.match(sql, /on conflict \(workout_exercise_id, set_index, \(coalesce\(side, ''\)\)\) do nothing/);
});

// --- 2. skipped exercises never fabricate volume -----------------------------

test("2. skipped lifts are 0 volume and never sent as confirmed sets", () => {
  const bench = lift({ id: "ex-bench", exercise_name: "Bench press", sets: 3, reps: 8, weight_used: 60 });
  const row = lift({ id: "ex-row", exercise_name: "Barbell Row", sets: 3, reps: 8, weight_used: 70, target_muscles: ["back"] });
  const logs = finishLogsForExercises({
    exercises: [bench, row],
    setsByExercise: {
      "ex-bench": [draft({ confirmed: true }), draft({ confirmed: true }), draft({ confirmed: false })],
      "ex-row": [draft({ confirmed: false }), draft({ confirmed: false }), draft({ confirmed: false })],
    },
    ghosts: {
      "ex-bench": { reps: 8, weightKg: 60 },
      "ex-row": { reps: 8, weightKg: 70 },
    },
  });
  assert.equal(logs[0]?.sets, 2);
  assert.equal(logs[1]?.sets, 0);
  assert.equal(logs[1]?.reps, null);
  assert.equal(logs[1]?.weight_used, null);

  const confirmed = collectConfirmedSets(
    [bench, row],
    {
      "ex-bench": [draft({ confirmed: true }), draft({ confirmed: false })],
      "ex-row": [draft({ confirmed: false })],
    },
  );
  assert.equal(confirmed.every((set) => set.workout_exercise_id !== "ex-row"), true);
  assert.equal(confirmed.length, 1);

  const skipped = foldConfirmedSets(row, [draft({ confirmed: false })], { reps: 8, weightKg: 70 });
  const patches = stimulusPatches(
    [],
    { type: "Workout", exercises: [{ ...row, sets: skipped.sets, reps: skipped.reps, weight_used: skipped.weight_used }] },
    [],
  );
  assert.equal(patches.length, 0);
});

test("2. player and card finish paths use finishLogsForExercises / foldConfirmedSets zeros", () => {
  const player = read("src/components/session/WorkoutPlayer.tsx");
  const card = read("src/components/session/ActiveSessionCard.tsx");
  assert.match(player, /finishLogsForExercises/);
  assert.match(player, /sessionFinishErrorMessage/);
  assert.match(card, /foldConfirmedSets/);
  assert.match(card, /sessionFinishErrorMessage/);
});

// --- 3. RoutinesProvider must wait for RevenueCat ----------------------------

test("3. onPremiumDowngrade is skipped while subscription is loading and last-known Premium is kept", () => {
  assert.equal(
    shouldApplyPremiumDowngrade({ isPremium: false, isLoading: true, activeRoutineId: "r1" }),
    false,
  );
  assert.equal(
    shouldApplyPremiumDowngrade({
      isPremium: false,
      isLoading: false,
      fetchFailed: true,
      activeRoutineId: "r1",
    }),
    false,
  );
  assert.equal(
    shouldApplyPremiumDowngrade({ isPremium: false, isLoading: false, activeRoutineId: "r1" }),
    true,
  );
  assert.equal(
    shouldApplyPremiumDowngrade({ isPremium: true, isLoading: false, activeRoutineId: "r1" }),
    false,
  );

  assert.equal(serializeLastKnownPremium(true), "1");
  assert.equal(parseLastKnownPremium("1"), true);
  assert.equal(parseLastKnownPremium("0"), false);
  assert.equal(
    resolveIsPremium({
      fallbackPremium: false,
      fetchedPremium: null,
      lastKnownPremium: true,
      fetchFailed: true,
    }),
    true,
  );
  assert.equal(
    resolveIsPremium({
      fallbackPremium: false,
      fetchedPremium: false,
      lastKnownPremium: true,
      fetchFailed: false,
    }),
    false,
  );

  const routines = read("src/hooks/RoutinesProvider.tsx");
  assert.match(routines, /subscriptionLoading/);
  assert.match(routines, /fetchFailed/);
  assert.match(routines, /shouldApplyPremiumDowngrade/);
  const sub = read("src/lib/subscription/index.tsx");
  assert.match(sub, /lastKnownPremium/);
  assert.match(sub, /fetchFailed/);
  assert.match(sub, /resolveIsPremium/);
});

// --- 4. Account-delete cascade on locked workouts ----------------------------

test("4. local-only SQL allows account-delete cascade and still blocks authenticated DELETE", () => {
  assert.match(ACCOUNT_DELETE_SQL, /20261221004000_allow_account_delete_cascade_on_workouts/);
  const sql = read(ACCOUNT_DELETE_SQL);
  assert.match(sql, /NOT APPLIED LIVE/);
  assert.doesNotMatch(sql, /ALREADY APPLIED LIVE/);
  assert.match(sql, /create or replace function public\.touch_workout_lock\(\)/);
  assert.match(sql, /not exists \(select 1 from public\.users where id = old\.user_id\)/);
  assert.match(sql, /service_role/);
  assert.match(sql, /postgres/);
  assert.match(sql, /AS-64: completed workouts cannot be modified or deleted/);
  assert.match(sql, /authenticated/);

  assert.equal(
    shouldAllowLockedWorkoutDelete({
      status: "Completed",
      lockedAt: "2026-12-21T18:00:00.000Z",
      parentUserExists: true,
      role: "authenticated",
    }),
    false,
  );
  assert.equal(
    shouldAllowLockedWorkoutDelete({
      status: "Completed",
      lockedAt: "2026-12-21T18:00:00.000Z",
      parentUserExists: false,
      role: "authenticated",
    }),
    true,
  );
  assert.equal(
    shouldAllowLockedWorkoutDelete({
      status: "Completed",
      lockedAt: "2026-12-21T18:00:00.000Z",
      parentUserExists: true,
      role: "service_role",
    }),
    true,
  );
  assert.equal(
    shouldAllowLockedWorkoutDelete({
      status: "Pending",
      lockedAt: null,
      parentUserExists: true,
      role: "authenticated",
    }),
    true,
  );
  assert.equal(isPrivilegedWorkoutDeleteRole("anon"), false);
  assert.equal(isPrivilegedWorkoutDeleteRole("postgres"), true);

  const deleteFn = read("supabase/functions/delete-account/index.ts");
  assert.match(deleteFn, /admin\.auth\.admin\.deleteUser/);
});

// --- 5. Photo calorie edit keeps source photo; meal insert is all-or-nothing --

test("5. calorie correction on a photo meal keeps source photo and drafts batch", () => {
  const foods = photoEstimateToFoods(
    parseMealEstimate({
      items: [{ name: "Arepa", portion: "1 unidad", kcal: 220, protein_g: 5, carbs_g: 30, fat_g: 8 }],
    })!,
  );
  assert.equal(foods[0]!.photoOrigin, true);
  const edited = applyCalorieCorrection(foods[0]!, 300);
  assert.equal(edited.certainty, "corrected");
  assert.equal(entrySourceForFood(edited, "text"), "photo");

  const drafts = fuelDraftsFromFoods({
    foods: [edited, { ...edited, name: "Cafe", calories: 5 }],
    source: "text",
    slot: "lunch",
    date: "2026-12-22",
  });
  assert.equal(drafts.length, 2);
  assert.equal(drafts[0]?.source, "photo");
  assert.equal(drafts[1]?.source, "photo");

  const fuel = read("app/(tabs)/fuel.tsx");
  assert.match(fuel, /addFuelEntries/);
  assert.match(fuel, /fuelDraftsFromFoods/);
  assert.match(fuel, /fuel\.saveError/);
  assert.doesNotMatch(fuel, /for \(const food of foods\)/);
  const live = read("src/services/supabaseBackend.ts");
  assert.match(live, /async addFuelEntries/);
  assert.match(live, /\.insert\(\s*drafts\.map/);
});

// --- 6. Valid session + failed fetchProfile cannot stick on splash -----------

test("6. session && onboarded === null surfaces profileError and always hydrates on auth change", () => {
  assert.equal(
    resolveAuthStatus({
      isResolving: false,
      hasSession: true,
      onboarded: null,
      profileError: true,
    }),
    "profileError",
  );
  assert.equal(
    resolveAuthStatus({
      isResolving: true,
      hasSession: true,
      onboarded: null,
      profileError: false,
    }),
    "loading",
  );
  assert.equal(
    resolveAuthStatus({
      isResolving: false,
      hasSession: true,
      onboarded: true,
      profileError: false,
    }),
    "ready",
  );

  const auth = read("src/hooks/useAuth.tsx");
  assert.match(auth, /hydrateSession/);
  assert.match(auth, /onAuthStateChange/);
  assert.match(auth, /syncOnboarding/);
  assert.match(auth, /retryProfile/);
  const layout = read("app/_layout.tsx");
  assert.match(layout, /status === "profileError"/);
  assert.match(layout, /retryProfile/);
  assert.match(layout, /signOut/);
  const splash = read("src/screens/SplashScreen.tsx");
  assert.match(splash, /onRetry/);
  assert.match(splash, /onSignOut/);
});

// --- 7. Reinstall derives onboarding from bio fields; saveProfile must succeed

test("7. onboarding completion uses bio fields and waits for saveProfile", () => {
  const complete = bioProfile();
  assert.equal(isBioProfileComplete(complete), true);
  assert.equal(isProfileComplete(complete), true);
  assert.equal(
    isProfileComplete(bioProfile({ biological_sex: null, age: 28, weight_kg: 72 })),
    false,
  );
  assert.equal(deriveOnboardedFromProfile(null, complete), true);
  assert.equal(deriveOnboardedFromProfile(null, bioProfile({ biological_sex: null })), false);
  assert.equal(deriveOnboardedFromProfile(false, complete), false, "replay onboarding wins");

  const provider = read("src/hooks/UserProfileProvider.tsx");
  assert.match(provider, /await saveProfile\(active\.userId, draft\)/);
  assert.doesNotMatch(provider, /catch \{\s*\/\/ Profile row may not exist yet/);
  assert.doesNotMatch(provider, /hasOnboarded: true/);
  const onboarding = read("src/screens/OnboardingScreen.tsx");
  const saveAt = onboarding.indexOf("await saveBioProfile");
  const markAt = onboarding.indexOf("await markOnboarded");
  const paywallAt = onboarding.indexOf("await markIntroPaywallPending");
  assert.ok(saveAt >= 0 && markAt > saveAt);
  assert.ok(paywallAt > markAt);
  const auth = read("src/hooks/useAuth.tsx");
  assert.match(auth, /deriveOnboardedFromProfile/);
});
