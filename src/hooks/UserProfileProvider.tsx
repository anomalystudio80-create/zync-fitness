import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { useAuth } from "@/hooks/useAuth";
import {
  fitnessLevelToExperience,
  primaryGoalToObjective,
  resolveBioProfile,
} from "@/lib/bioProfile";
import { normalizeEquipment } from "@/lib/profilePrefs";
import {
  AiCoachError,
  fallbackTrainingProtocol,
  generateTrainingProtocol,
  isBioProfileComplete,
  isBiologicalSex,
  type BioProfile,
  type TrainingProtocol,
} from "@/services/aiCoach";
import { resolveCurrentSession } from "@/services/authSession";
import type { ProfileDraft } from "@/services/backendTypes";
import { fetchProfile, saveProfile } from "@/services/database";
import {
  PENDING_ONBOARDING_ID,
  readLocalPrefs,
  writeLocalPrefs,
} from "@/services/localPrefs";
import { t } from "@/i18n";

type ProtocolStatus = "idle" | "loading" | "error";

type UserProfileContextValue = {
  bio: BioProfile | null;
  protocol: TrainingProtocol | null;
  protocolStatus: ProtocolStatus;
  protocolError: string | null;
  isComplete: boolean;
  saveBioProfile: (
    next: BioProfile,
    extras?: Partial<ProfileDraft>,
  ) => Promise<void>;
};

const UserProfileContext = createContext<UserProfileContextValue | null>(null);

/**
 * Biological profile + cached 3-day protocol. Nested under Auth so onboarding
 * and the tab screens share one store.
 */
export function UserProfileProvider({ children }: { children: ReactNode }) {
  const { session, profile, refreshProfile } = useAuth();
  const [bio, setBio] = useState<BioProfile | null>(null);
  const [protocol, setProtocol] = useState<TrainingProtocol | null>(null);
  const [protocolStatus, setProtocolStatus] = useState<ProtocolStatus>("idle");
  const [protocolError, setProtocolError] = useState<string | null>(null);

  const hydrate = useCallback(async () => {
    if (!session || !profile) {
      setBio(null);
      setProtocol(null);
      setProtocolStatus("idle");
      return;
    }
    const prefs = await readLocalPrefs(session.userId);
    const next = resolveBioProfile(
      profile.biological_sex,
      profile.objective,
      profile.experience,
      prefs.biologicalSex,
      prefs.primaryGoal,
      prefs.fitnessLevel,
    );
    setBio(next);
    if (next && !prefs.trainingProtocol) {
      const fallback = fallbackTrainingProtocol(next, profile.equipment);
      await writeLocalPrefs(session.userId, { trainingProtocol: fallback });
      setProtocol(fallback);
    } else {
      setProtocol(prefs.trainingProtocol);
    }
  }, [profile, session]);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  const saveBioProfile = useCallback(
    async (next: BioProfile, extras: Partial<ProfileDraft> = {}) => {
      const active = await resolveCurrentSession(session);
      const userId = active?.userId ?? PENDING_ONBOARDING_ID;
      const row =
        active && (profile?.id === active.userId ? profile : null)
          ? profile
          : active
            ? await fetchProfile(active.userId)
            : null;

      const storedSex = isBiologicalSex(row?.biological_sex)
        ? row.biological_sex
        : null;
      const sex = storedSex ?? next.biologicalSex;
      const locked = storedSex !== null;
      const bio: BioProfile = { ...next, biologicalSex: sex };

      const draft: ProfileDraft = {
        objective: extras.objective ?? primaryGoalToObjective(bio.primaryGoal),
        ...(locked ? {} : { biological_sex: sex }),
        age: extras.age !== undefined ? extras.age : row?.age ?? null,
        weight_kg:
          extras.weight_kg !== undefined ? extras.weight_kg : row?.weight_kg ?? null,
        height_cm:
          extras.height_cm !== undefined ? extras.height_cm : row?.height_cm ?? null,
        display_name:
          extras.display_name !== undefined
            ? extras.display_name
            : row?.display_name ?? null,
        experience: extras.experience ?? fitnessLevelToExperience(bio.fitnessLevel),
        equipment: extras.equipment ?? row?.equipment,
        session_minutes: extras.session_minutes ?? row?.session_minutes,
      };

      setProtocolStatus("loading");
      setProtocolError(null);

      try {
        if (active) {
          await saveProfile(active.userId, draft);
        }
      } catch (error) {
        setProtocolStatus("idle");
        throw error instanceof Error ? error : new Error(t("bioGate.saveError"));
      }

      await writeLocalPrefs(userId, {
        biologicalSex: sex,
        primaryGoal: bio.primaryGoal,
        fitnessLevel: bio.fitnessLevel,
      });
      setBio(bio);
      if (active) {
        await refreshProfile();
      }

      const gear = normalizeEquipment(draft.equipment);
      try {
        const generated = await generateTrainingProtocol(bio, gear);
        await writeLocalPrefs(userId, { trainingProtocol: generated });
        setProtocol(generated);
        setProtocolStatus("idle");
      } catch (error) {
        const fallback = protocol ?? fallbackTrainingProtocol(bio, gear);
        await writeLocalPrefs(userId, { trainingProtocol: fallback });
        setProtocol(fallback);
        setProtocolStatus("error");
        setProtocolError(
          error instanceof AiCoachError
            ? error.message
            : error instanceof Error
              ? error.message
              : t("errors.protocol"),
        );
      }
    },
    [profile, protocol, refreshProfile, session],
  );

  const value = useMemo<UserProfileContextValue>(
    () => ({
      bio,
      protocol,
      protocolStatus,
      protocolError,
      isComplete: isBioProfileComplete(bio),
      saveBioProfile,
    }),
    [bio, protocol, protocolError, protocolStatus, saveBioProfile],
  );

  return (
    <UserProfileContext.Provider value={value}>
      {children}
    </UserProfileContext.Provider>
  );
}

export function useUserProfile(): UserProfileContextValue {
  const context = useContext(UserProfileContext);
  if (!context) {
    throw new Error("useUserProfile must be used inside a <UserProfileProvider>");
  }
  return context;
}
