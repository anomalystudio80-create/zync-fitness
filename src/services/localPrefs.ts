import AsyncStorage from "@react-native-async-storage/async-storage";

import { parseStoredProtocol } from "@/lib/bioProfile";
import type { WeightUnit } from "@/lib/units";
import type {
  BioProfile,
  FitnessLevel,
  PrimaryGoal,
  TrainingProtocol,
} from "@/services/aiCoach";
import {
  isBiologicalSex,
  isFitnessLevel,
  isPrimaryGoal,
} from "@/services/aiCoach";
import type { BiologicalSex } from "@/types/database";

export const PENDING_ONBOARDING_ID = "pending-onboarding";

const PREFS_KEY = (userId: string) => `kinetic.localPrefs.v1.${userId}`;

export type LocalPrefs = {
  /** Null means this device has never written the flag — migrate from profile. */
  hasOnboarded: boolean | null;
  weightUnit: WeightUnit;
  biologicalSex: BiologicalSex | null;
  primaryGoal: PrimaryGoal | null;
  fitnessLevel: FitnessLevel | null;
  trainingProtocol: TrainingProtocol | null;
};

const FALLBACK: LocalPrefs = {
  hasOnboarded: null,
  weightUnit: "kg",
  biologicalSex: null,
  primaryGoal: null,
  fitnessLevel: null,
  trainingProtocol: null,
};

/**
 * Device-scoped extras that do not belong on the profile row: the first-run
 * welcome gate, kg/lbs, and the AI sports-science protocol cache.
 */
export async function readLocalPrefs(userId: string): Promise<LocalPrefs> {
  const raw = await AsyncStorage.getItem(PREFS_KEY(userId));
  if (!raw) return { ...FALLBACK };

  try {
    const parsed = JSON.parse(raw) as Partial<LocalPrefs>;
    return {
      hasOnboarded:
        typeof parsed.hasOnboarded === "boolean" ? parsed.hasOnboarded : null,
      weightUnit: parsed.weightUnit === "lbs" ? "lbs" : "kg",
      biologicalSex: isBiologicalSex(parsed.biologicalSex)
        ? parsed.biologicalSex
        : null,
      primaryGoal: isPrimaryGoal(parsed.primaryGoal) ? parsed.primaryGoal : null,
      fitnessLevel: isFitnessLevel(parsed.fitnessLevel)
        ? parsed.fitnessLevel
        : null,
      trainingProtocol: parseStoredProtocol(parsed.trainingProtocol),
    };
  } catch {
    return { ...FALLBACK };
  }
}

export async function writeLocalPrefs(
  userId: string,
  patch: Partial<LocalPrefs>,
): Promise<LocalPrefs> {
  const current = await readLocalPrefs(userId);
  const next: LocalPrefs = {
    hasOnboarded:
      patch.hasOnboarded !== undefined ? patch.hasOnboarded : current.hasOnboarded,
    weightUnit: patch.weightUnit ?? current.weightUnit,
    biologicalSex:
      patch.biologicalSex !== undefined
        ? patch.biologicalSex
        : current.biologicalSex,
    primaryGoal:
      patch.primaryGoal !== undefined ? patch.primaryGoal : current.primaryGoal,
    fitnessLevel:
      patch.fitnessLevel !== undefined
        ? patch.fitnessLevel
        : current.fitnessLevel,
    trainingProtocol:
      patch.trainingProtocol !== undefined
        ? patch.trainingProtocol
        : current.trainingProtocol,
  };
  await AsyncStorage.setItem(PREFS_KEY(userId), JSON.stringify(next));
  return next;
}

/** Move a no-session onboarding draft onto the signed-in user. */
export async function adoptPendingOnboardingPrefs(userId: string): Promise<LocalPrefs> {
  if (userId === PENDING_ONBOARDING_ID) return readLocalPrefs(userId);
  const pending = await readLocalPrefs(PENDING_ONBOARDING_ID);
  const hasDraft =
    pending.hasOnboarded === true ||
    pending.biologicalSex !== null ||
    pending.primaryGoal !== null ||
    pending.fitnessLevel !== null;
  if (!hasDraft) return readLocalPrefs(userId);
  return writeLocalPrefs(userId, {
    hasOnboarded: pending.hasOnboarded ?? true,
    biologicalSex: pending.biologicalSex,
    primaryGoal: pending.primaryGoal,
    fitnessLevel: pending.fitnessLevel,
    trainingProtocol: pending.trainingProtocol,
  });
}

export function bioFromPrefs(prefs: LocalPrefs): BioProfile | null {
  if (
    !prefs.biologicalSex ||
    !prefs.primaryGoal ||
    !prefs.fitnessLevel
  ) {
    return null;
  }
  return {
    biologicalSex: prefs.biologicalSex,
    primaryGoal: prefs.primaryGoal,
    fitnessLevel: prefs.fitnessLevel,
  };
}
