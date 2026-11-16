import type {
  BiologicalSex,
  Equipment,
  ExperienceLevel,
  SessionMinutes,
  UserProfile,
} from "@/types/database";
import {
  BIOLOGICAL_SEXES,
  EQUIPMENT_OPTIONS,
  EXPERIENCE_LEVELS,
  SESSION_MINUTES,
} from "@/types/database";
import { t } from "@/i18n";

export const DEFAULT_EXPERIENCE: ExperienceLevel = "intermediate";
export const DEFAULT_EQUIPMENT: Equipment[] = [...EQUIPMENT_OPTIONS];
export const DEFAULT_SESSION_MINUTES: SessionMinutes = 45;

export const EXPERIENCE_LABELS: Record<ExperienceLevel, string> = {
  get beginner() { return t("labels.experience.beginner"); },
  get intermediate() { return t("labels.experience.intermediate"); },
  get advanced() { return t("labels.experience.advanced"); },
};

export const EQUIPMENT_LABELS: Record<Equipment, string> = {
  get full_gym() { return t("labels.equipment.full_gym"); },
  get dumbbells() { return t("labels.equipment.dumbbells"); },
  get bodyweight() { return t("labels.equipment.bodyweight"); },
};

export function isBiologicalSex(value: unknown): value is BiologicalSex {
  return (
    typeof value === "string" &&
    (BIOLOGICAL_SEXES as readonly string[]).includes(value)
  );
}

export function isExperienceLevel(value: unknown): value is ExperienceLevel {
  return (
    typeof value === "string" &&
    (EXPERIENCE_LEVELS as readonly string[]).includes(value)
  );
}

export function isSessionMinutes(value: unknown): value is SessionMinutes {
  return typeof value === "number" && (SESSION_MINUTES as readonly number[]).includes(value);
}

export function normalizeEquipment(value: unknown): Equipment[] {
  if (!Array.isArray(value)) return [...DEFAULT_EQUIPMENT];
  const allowed = new Set<string>(EQUIPMENT_OPTIONS);
  const next = value.filter(
    (entry): entry is Equipment => typeof entry === "string" && allowed.has(entry),
  );
  return next.length > 0 ? next : [...DEFAULT_EQUIPMENT];
}

/**
 * Older mock JSON (and a live row before the prefs migration) may omit the
 * new columns. Fill defaults so every screen can treat them as required.
 */
export function hydrateProfile(row: UserProfile): UserProfile {
  return {
    ...row,
    display_name: row.display_name ?? null,
    biological_sex: isBiologicalSex(row.biological_sex)
      ? row.biological_sex
      : null,
    experience: isExperienceLevel(row.experience)
      ? row.experience
      : DEFAULT_EXPERIENCE,
    equipment: normalizeEquipment(row.equipment),
    session_minutes: isSessionMinutes(row.session_minutes)
      ? row.session_minutes
      : DEFAULT_SESSION_MINUTES,
  };
}
