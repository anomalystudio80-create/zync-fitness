import { useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";

import { ONBOARD } from "@/components/onboarding/SelectCard";
import { BioSexChips } from "@/components/ui/BioSexChips";
import { Button } from "@/components/ui/Button";
import { ObjectiveOption } from "@/components/ui/ObjectiveOption";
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

/**
 * Blocks Today/Coach until biological sex, goal, and level are stored.
 * Returning installs from before this field existed land here.
 */
export function BioProfileGate() {
  const { bio, isComplete, protocolStatus, protocolError, saveBioProfile } =
    useUserProfile();
  const [sex, setSex] = useState<BiologicalSex | null>(bio?.biologicalSex ?? null);
  const [goal, setGoal] = useState(bio?.primaryGoal ?? null);
  const [level, setLevel] = useState<ExperienceLevel>(
    bio?.fitnessLevel ?? "intermediate",
  );
  const [error, setError] = useState<string | null>(null);

  if (isComplete) return null;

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
          : "Could not save your training profile.",
      );
    }
  };

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent>
      <View style={styles.overlay}>
        <View style={styles.card}>
          <Text style={styles.kicker}>Profile</Text>
          <Text style={styles.title}>Finish your athlete profile</Text>
          <Text style={styles.body}>
            The coach needs biological sex, a primary goal, and your training
            level before it can write a protocol. This is for programming, not
            a medical assessment.
          </Text>

          <Text style={styles.section}>Biological sex</Text>
          <BioSexChips value={sex} onChange={setSex} />

          <Text style={styles.section}>Primary goal</Text>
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

          <Text style={styles.section}>Fitness level</Text>
          <View className="flex-row flex-wrap gap-2">
            {EXPERIENCE_LEVELS.map((option) => {
              const selected = level === option;
              return (
                <Pressable
                  key={option}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => setLevel(option)}
                  className={`rounded-full border px-3.5 py-2 ${
                    selected
                      ? "border-orange/60 bg-orange/15"
                      : "border-line bg-surface"
                  }`}
                >
                  <Text
                    style={[styles.chip, selected && styles.chipOn]}
                    className="uppercase"
                  >
                    {EXPERIENCE_LABELS[option]}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {error || protocolError ? (
            <Text style={styles.error}>{error ?? protocolError}</Text>
          ) : null}

          <Button
            label="Generate my protocol"
            onPress={() => void save()}
            disabled={!canSave}
            loading={protocolStatus === "loading"}
            className="mt-6"
          />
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
    backgroundColor: ONBOARD.surface,
    borderColor: ONBOARD.line,
    borderWidth: 1,
    borderRadius: 24,
    paddingHorizontal: 20,
    paddingVertical: 24,
  },
  kicker: {
    fontFamily: FONTS.clashBold,
    fontSize: 11,
    letterSpacing: 1.4,
    textTransform: "uppercase",
    color: ONBOARD.ghost,
    fontWeight: "700",
  },
  title: {
    marginTop: 6,
    fontFamily: FONTS.clashBold,
    fontSize: 22,
    lineHeight: 28,
    letterSpacing: 0.4,
    color: ONBOARD.ink,
    fontWeight: "700",
    textTransform: "uppercase",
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
    fontFamily: FONTS.clashBold,
    fontSize: 11,
    letterSpacing: 1.4,
    textTransform: "uppercase",
    color: ONBOARD.ghost,
    fontWeight: "700",
  },
  chip: {
    fontFamily: FONTS.satoshiBold,
    fontSize: 12,
    letterSpacing: 0.8,
    color: ONBOARD.ghost,
    fontWeight: "700",
  },
  chipOn: {
    color: ONBOARD.ember,
  },
  error: {
    marginTop: 16,
    fontFamily: FONTS.satoshiMedium,
    fontSize: 13,
    color: ONBOARD.ember,
    fontWeight: "500",
  },
});
