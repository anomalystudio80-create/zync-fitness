import { useEffect, useState } from "react";
import { Modal, Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/ui/ScaledText";

import { ONBOARD } from "@/components/onboarding/SelectCard";
import { BioSexChips } from "@/components/ui/BioSexChips";
import { Button } from "@/components/ui/Button";
import { Pill } from "@/components/ui/Pill";
import { ObjectiveOption } from "@/components/ui/ObjectiveOption";
import { useAuth } from "@/hooks/useAuth";
import { useUserProfile } from "@/hooks/UserProfileProvider";
import { objectiveToPrimaryGoal, primaryGoalToObjective } from "@/lib/bioProfile";
import { FONTS } from "@/lib/fonts";
import { EXPERIENCE_LABELS } from "@/lib/profilePrefs";
import { PRIMARY_GOALS } from "@/services/aiCoach";
import {
  EXPERIENCE_LEVELS,
  type BiologicalSex,
  type ExperienceLevel,
} from "@/types/database";
import { t } from "@/i18n";

/**
 * Blocks Today/Coach until biological sex, goal, and level are stored.
 * Returning installs from before this field existed land here.
 * Hidden until UserProfileProvider finishes hydrate so a null profile
 * never flashes this sheet; local prefs still fill the form. Sign out
 * is always available so nobody can be trapped here.
 */
export function BioProfileGate() {
  const { signOut } = useAuth();
  const { bio, isComplete, hydrated, protocolStatus, protocolError, saveBioProfile } =
    useUserProfile();
  const [sex, setSex] = useState<BiologicalSex | null>(bio?.biologicalSex ?? null);
  const [goal, setGoal] = useState(bio?.primaryGoal ?? null);
  const [level, setLevel] = useState<ExperienceLevel>(
    bio?.fitnessLevel ?? "intermediate",
  );
  const [error, setError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    if (!hydrated || !bio) return;
    setSex((current) => current ?? bio.biologicalSex);
    setGoal((current) => current ?? bio.primaryGoal);
    setLevel((current) => current ?? bio.fitnessLevel);
  }, [bio, hydrated]);

  if (!hydrated || isComplete) return null;

  const canSave = sex !== null && goal !== null;

  const save = async () => {
    if (!sex || !goal) return;
    setError(null);
    try {
      await saveBioProfile({
        biologicalSex: sex,
        primaryGoal: goal,
        fitnessLevel: level,
      });
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : t("bioGate.saveError"),
      );
    }
  };

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent>
      <View style={styles.overlay}>
        <View style={styles.card}>
          <Pill label={t("profile.label")} tone="orange" icon="account-outline" uppercase />
          <Text style={styles.title}>{t("bioGate.title")}</Text>
          <Text style={styles.body}>
            {t("bioGate.body")}
          </Text>

          <Text style={styles.section}>{t("profile.biologicalSex")}</Text>
          <BioSexChips value={sex} onChange={setSex} />

          <Text style={styles.section}>{t("bioGate.primaryGoal")}</Text>
          <View className="gap-2">
            {PRIMARY_GOALS.map((option) => (
              <ObjectiveOption
                key={option}
                objective={primaryGoalToObjective(option)}
                selected={goal === option}
                onSelect={(next) => setGoal(objectiveToPrimaryGoal(next))}
              />
            ))}
          </View>

          <Text style={styles.section}>{t("bioGate.fitnessLevel")}</Text>
          <View className="flex-row flex-wrap gap-2">
            {EXPERIENCE_LEVELS.map((option) => {
              const selected = level === option;
              return (
                <Pill
                  key={option}
                  label={EXPERIENCE_LABELS[option]}
                  selected={selected}
                  uppercase
                  accessibilityLabel={EXPERIENCE_LABELS[option]}
                  onPress={() => setLevel(option)}
                />
              );
            })}
          </View>

          {error || protocolError ? (
            <Text style={styles.error}>{error ?? protocolError}</Text>
          ) : null}

          <Button
            label={t("bioGate.generate")}
            onPress={() => void save()}
            disabled={!canSave}
            loading={protocolStatus === "loading"}
            className="mt-6"
          />

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("profile.signOut")}
            disabled={signingOut}
            onPress={() => {
              setSigningOut(true);
              void signOut().finally(() => setSigningOut(false));
            }}
            style={({ pressed }) => [styles.signOut, pressed && { opacity: 0.7 }]}
          >
            <Text style={styles.signOutLabel}>{t("profile.signOut")}</Text>
          </Pressable>
          <Text style={styles.signOutHint}>{t("bioGate.signOutHint")}</Text>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: "center",
    backgroundColor: "rgba(18, 19, 26, 0.95)",
    paddingHorizontal: 24,
  },
  card: {
    backgroundColor: "#171821",
    borderColor: "rgba(255,92,0,0.35)",
    borderWidth: 1,
    borderRadius: 28,
    shadowColor: ONBOARD.orange,
    shadowOpacity: 0.25,
    shadowRadius: 28,
    shadowOffset: { width: 0, height: 10 },
    paddingHorizontal: 20,
    paddingVertical: 24,
  },
  title: {
    marginTop: 12,
    fontFamily: FONTS.clashBold,
    fontSize: 26,
    lineHeight: 31,
    color: ONBOARD.ink,
  },
  body: {
    marginTop: 8,
    fontFamily: FONTS.satoshiMedium,
    fontSize: 14,
    lineHeight: 20,
    color: ONBOARD.ghost,
    fontWeight: "500",
  },
  section: {
    marginTop: 22,
    marginBottom: 10,
    fontFamily: FONTS.satoshiBold,
    fontSize: 11,
    letterSpacing: 1.4,
    textTransform: "uppercase",
    color: ONBOARD.ghost,
    fontWeight: "700",
  },
  error: {
    marginTop: 16,
    fontFamily: FONTS.satoshiMedium,
    fontSize: 13,
    color: ONBOARD.ember,
    fontWeight: "500",
  },
  signOut: {
    marginTop: 16,
    alignItems: "center",
    paddingVertical: 10,
  },
  signOutLabel: {
    fontFamily: FONTS.satoshiMedium,
    fontSize: 14,
    color: ONBOARD.ghost,
  },
  signOutHint: {
    marginTop: 2,
    fontFamily: FONTS.satoshiMedium,
    fontSize: 12,
    lineHeight: 16,
    color: ONBOARD.ghost,
    textAlign: "center",
  },
});
