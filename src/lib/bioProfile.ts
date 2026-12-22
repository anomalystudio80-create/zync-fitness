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
  parseTrainingProtocol,
} from "@/services/aiCoach";
import type { BiologicalSex, ExperienceLevel, Objective } from "@/types/database";
import { t } from "@/i18n";

/** Endurance is stored as the existing Marathon objective. */
export function primaryGoalToObjective(goal: PrimaryGoal): Objective {
  if (goal === "Endurance") return "Marathon";
  return goal;
}

export function objectiveToPrimaryGoal(objective: Objective): PrimaryGoal {
  if (objective === "Strength") return "Strength";
  if (objective === "Marathon") return "Endurance";
  return "Hypertrophy";
}

export function fitnessLevelToExperience(level: FitnessLevel): ExperienceLevel {
  return level;
}

export function experienceToFitnessLevel(
  experience: ExperienceLevel,
): FitnessLevel {
  return experience;
}

export function resolveBioProfile(
  biologicalSex: unknown,
  objective: Objective | null | undefined,
  experience: ExperienceLevel | null | undefined,
  prefsSex?: unknown,
  prefsGoal?: unknown,
  prefsLevel?: unknown,
): BioProfile | null {
  const sex = isBiologicalSex(prefsSex)
    ? prefsSex
    : isBiologicalSex(biologicalSex)
      ? biologicalSex
      : null;
  const goal = isPrimaryGoal(prefsGoal)
    ? prefsGoal
    : objective
      ? objectiveToPrimaryGoal(objective)
      : null;
  const level = isFitnessLevel(prefsLevel)
    ? prefsLevel
    : experience
      ? experienceToFitnessLevel(experience)
      : null;
  if (!sex || !goal || !level) return null;
  return { biologicalSex: sex, primaryGoal: goal, fitnessLevel: level };
}

/**
 * Cold-start bio + cached protocol. A null profile row must still apply
 * device-local prefs so BioProfileGate does not flash or trap the athlete
 * before hydration finishes.
 */
export function hydrateBioState(input: {
  hasSession: boolean;
  profile: {
    biological_sex?: unknown;
    objective?: Objective | null;
    experience?: ExperienceLevel | null;
  } | null;
  prefs: {
    biologicalSex?: unknown;
    primaryGoal?: unknown;
    fitnessLevel?: unknown;
    trainingProtocol?: TrainingProtocol | null;
  };
}): { bio: BioProfile | null; protocol: TrainingProtocol | null } {
  if (!input.hasSession) return { bio: null, protocol: null };
  const bio = resolveBioProfile(
    input.profile?.biological_sex,
    input.profile?.objective,
    input.profile?.experience,
    input.prefs.biologicalSex,
    input.prefs.primaryGoal,
    input.prefs.fitnessLevel,
  );
  return { bio, protocol: input.prefs.trainingProtocol ?? null };
}

export function parseStoredProtocol(value: unknown): TrainingProtocol | null {
  if (!value) return null;
  try {
    const raw = typeof value === "string" ? value : JSON.stringify(value);
    return parseTrainingProtocol(raw);
  } catch {
    return null;
  }
}

export function sexLabel(sex: BiologicalSex): string {
  return sex === "male" ? t("labels.sex.male") : t("labels.sex.female");
}
