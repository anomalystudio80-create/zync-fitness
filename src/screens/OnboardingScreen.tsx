import { router } from "expo-router";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useState, type ComponentProps } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Animated, { FadeIn, FadeInDown, FadeOut } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { PlaceholderAvatar } from "@/components/avatar/PlaceholderAvatar";
import { GradientButton } from "@/components/ui/GradientButton";
import { HeroGlow } from "@/components/ui/HeroGlow";
import { ProgressTrack } from "@/components/ui/ProgressTrack";
import { ONBOARD, SelectCard } from "@/components/onboarding/SelectCard";
import { SexSelectCards } from "@/components/onboarding/SexSelectCards";
import { useAuth } from "@/hooks/useAuth";
import { useSubscription } from "@/lib/subscription";
import { useUserProfile } from "@/hooks/UserProfileProvider";
import {
  objectiveToPrimaryGoal,
  primaryGoalToObjective,
} from "@/lib/bioProfile";
import { TAP_FATIGUE } from "@/lib/fatigue";
import { FONTS } from "@/lib/fonts";
import { OBJECTIVE_META } from "@/lib/objectives";
import {
  DEFAULT_EQUIPMENT,
  DEFAULT_EXPERIENCE,
  EQUIPMENT_LABELS,
  EXPERIENCE_LABELS,
} from "@/lib/profilePrefs";
import { PRIMARY_GOALS } from "@/services/aiCoach";
import { resolveCurrentSession } from "@/services/authSession";
import type { MuscleStateMap } from "@/services/database";
import {
  EQUIPMENT_OPTIONS,
  EXPERIENCE_LEVELS,
  type BiologicalSex,
  type Equipment,
  type ExperienceLevel,
  type MuscleState,
  type Objective,
} from "@/types/database";
import { t, useI18n } from "@/i18n";

const STEP_COUNT = 4;

const PREVIEW_HEAT: Partial<MuscleStateMap> = {
  chest: previewMuscle("chest", TAP_FATIGUE.SORE),
  triceps: previewMuscle("triceps", 78),
  shoulders: previewMuscle("shoulders", 64),
  quads: previewMuscle("quads", 22),
  core: previewMuscle("core", 18),
  biceps: previewMuscle("biceps", 28),
};

/**
 * First-run calibration. Goal / experience / equipment land on the Profile
 * row so Today and Coach open already tuned.
 */
export function OnboardingScreen() {
  useI18n();
  const insets = useSafeAreaInsets();
  const { session, profile, refreshProfile, markOnboarded, adoptSession } = useAuth();
  const { saveBioProfile, protocolStatus, protocolError } = useUserProfile();
  const { markIntroPaywallPending } = useSubscription();

  const [step, setStep] = useState(0);
  const [sex, setSex] = useState<BiologicalSex | null>(
    profile?.biological_sex ?? null,
  );
  const [objective, setObjective] = useState<Objective | null>(
    profile && profile.age !== null ? profile.objective : null,
  );
  const [experience, setExperience] = useState<ExperienceLevel>(
    profile?.experience ?? DEFAULT_EXPERIENCE,
  );
  const [equipment, setEquipment] = useState<Equipment[]>(
    profile?.equipment?.length ? profile.equipment : [...DEFAULT_EQUIPMENT],
  );
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const lockedSex = profile?.biological_sex ?? null;
  const chosenSex = lockedSex ?? sex;

  const canAdvance =
    step === 2
      ? chosenSex !== null
      : step < 3 || (objective !== null && equipment.length > 0);

  const busy = saving || protocolStatus === "loading";

  const startTraining = async () => {
    if (!objective || !chosenSex) return;

    setSaving(true);
    setSaveError(null);
    try {
      const resolved = await resolveCurrentSession(session);
      if (resolved) {
        await adoptSession(resolved);
      }

      await saveBioProfile(
        {
          biologicalSex: chosenSex,
          primaryGoal: objectiveToPrimaryGoal(objective),
          fitnessLevel: experience,
        },
        {
          objective,
          age: profile?.age ?? null,
          weight_kg: profile?.weight_kg ?? null,
          height_cm: profile?.height_cm ?? null,
          display_name: profile?.display_name ?? null,
          experience,
          equipment,
          session_minutes: profile?.session_minutes,
        },
      );

      const active = resolved ?? session;
      // Show the paywall once, right after the first AI plan lands.
      await markIntroPaywallPending();
      await markOnboarded(active?.userId);
      if (active) {
        await refreshProfile();
      }
      router.replace("/(tabs)");
    } catch (error) {
      setSaveError(
        error instanceof Error ? error.message : t("profile.saveError"),
      );
    } finally {
      setSaving(false);
    }
  };

  const advance = () => {
    if (step < STEP_COUNT - 1) {
      setStep(step + 1);
      return;
    }
    void startTraining();
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <HeroGlow height={360 + insets.top} variant="subtle" focusY={0.3} />
      <View style={styles.chrome}>
        <View style={styles.navRow}>
          {step > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("onb.goBack")}
              onPress={() => setStep(step - 1)}
              style={styles.back}
            >
              <MaterialCommunityIcons
                name="chevron-left"
                size={26}
                color={ONBOARD.ghost}
              />
            </Pressable>
          ) : (
            <View style={styles.back} />
          )}
          <Text style={styles.stepIndex}>
            {t("onb.stepOf", { step: step + 1, total: STEP_COUNT })}
          </Text>
          <View style={styles.back} />
        </View>
        <View style={styles.track}>
          <ProgressTrack total={STEP_COUNT} current={step} />
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Animated.View
          key={step}
          entering={FadeIn.duration(380)}
          exiting={FadeOut.duration(160)}
        >
          {step === 0 ? <WelcomeStep sex={sex} /> : null}
          {step === 1 ? <CoachStep /> : null}
          {step === 2 ? (
            <SexStep sex={chosenSex} onSex={setSex} locked={lockedSex !== null} />
          ) : null}
          {step === 3 ? (
            <GoalStep
              objective={objective}
              experience={experience}
              equipment={equipment}
              onObjective={setObjective}
              onExperience={setExperience}
              onEquipment={(option) =>
                setEquipment((current) => toggleEquipment(current, option))
              }
            />
          ) : null}
        </Animated.View>

        {saveError || protocolError ? (
          <Text style={styles.error}>{saveError ?? protocolError}</Text>
        ) : null}
      </ScrollView>

      <View style={styles.footer}>
        <GradientButton
          label={step === STEP_COUNT - 1 ? t("onb.startTraining") : t("onb.continue")}
          icon="arrow-right"
          disabled={!canAdvance}
          loading={busy}
          onPress={advance}
        />
      </View>
    </View>
  );
}

function WelcomeStep({ sex }: { sex: BiologicalSex | null }) {
  return (
    <View>
      <StepHeading
        title={t("onb.welcomeTitle")}
        subtitle={t("onb.welcomeSub")}
      />
      <Animated.View entering={FadeInDown.delay(80).duration(520)}>
        <SelectCard>
          <PlaceholderAvatar
            states={PREVIEW_HEAT}
            facing="front"
            compact
            sex={sex ?? "male"}
          />
          <View style={styles.previewCaption}>
            <View style={styles.previewDot} />
            <Text style={styles.previewLabel}>
              {t("onb.previewCaption")}
            </Text>
          </View>
        </SelectCard>
      </Animated.View>
    </View>
  );
}

function CoachStep() {
  return (
    <View>
      <StepHeading
        title={t("onb.coachTitle")}
        subtitle={t("onb.coachSub")}
      />
      <View style={styles.stack}>
        <CoachPoint
          icon="fire"
          title={t("onb.p1Title")}
          text={t("onb.p1Text")}
        />
        <CoachPoint
          icon="sync"
          title={t("onb.p2Title")}
          text={t("onb.p2Text")}
        />
        <CoachPoint
          icon="calendar-check"
          title={t("onb.p3Title")}
          text={t("onb.p3Text")}
        />
      </View>
    </View>
  );
}

function SexStep({
  sex,
  onSex,
  locked,
}: {
  sex: BiologicalSex | null;
  onSex: (value: BiologicalSex) => void;
  locked: boolean;
}) {
  return (
    <View>
      <StepHeading
        title={t("onb.sexTitle")}
        subtitle={
          locked
            ? t("onb.sexLocked")
            : t("onb.sexOpen")
        }
      />
      <SexSelectCards value={sex} onChange={onSex} locked={locked} />
    </View>
  );
}

function GoalStep({
  objective,
  experience,
  equipment,
  onObjective,
  onExperience,
  onEquipment,
}: {
  objective: Objective | null;
  experience: ExperienceLevel;
  equipment: Equipment[];
  onObjective: (value: Objective) => void;
  onExperience: (value: ExperienceLevel) => void;
  onEquipment: (value: Equipment) => void;
}) {
  return (
    <View>
      <StepHeading
        title={t("onb.goalTitle")}
        subtitle={t("onb.goalSub")}
      />

      <Text style={styles.sectionLabel}>{t("profile.goal")}</Text>
      <View style={styles.stack} accessibilityRole="radiogroup">
        {PRIMARY_GOALS.map((option) => {
          const mapped = primaryGoalToObjective(option);
          const meta = OBJECTIVE_META[mapped];
          const selected = objective === mapped;
          return (
            <SelectCard
              key={option}
              selected={selected}
              accent="orange"
              accessibilityRole="radio"
              accessibilityLabel={`${meta.label}. ${meta.tagline}`}
              onPress={() => onObjective(mapped)}
            >
              <View style={styles.goalRow}>
                <View
                  style={[
                    styles.sexMark,
                    {
                      backgroundColor: selected
                        ? "rgba(255,92,0,0.16)"
                        : "rgba(255,255,255,0.05)",
                    },
                  ]}
                >
                  <MaterialCommunityIcons
                    name={meta.icon}
                    size={22}
                    color={selected ? ONBOARD.orange : ONBOARD.ghost}
                  />
                </View>
                <View style={styles.goalCopy}>
                  <Text style={styles.cardTitle}>{meta.label}</Text>
                  <Text style={styles.cardBody}>{meta.tagline}</Text>
                </View>
              </View>
            </SelectCard>
          );
        })}
      </View>

      <Text style={[styles.sectionLabel, styles.sectionSpaced]}>{t("profile.experience")}</Text>
      <View style={styles.pills}>
        {EXPERIENCE_LEVELS.map((level) => (
          <SelectCard
            key={level}
            compact
            selected={experience === level}
            accent="orange"
            onPress={() => onExperience(level)}
            accessibilityLabel={EXPERIENCE_LABELS[level]}
          >
            <Text
              style={[
                styles.pillLabel,
                experience === level && styles.pillLabelOn,
              ]}
            >
              {EXPERIENCE_LABELS[level].toUpperCase()}
            </Text>
          </SelectCard>
        ))}
      </View>

      <Text style={[styles.sectionLabel, styles.sectionSpaced]}>{t("profile.equipment")}</Text>
      <View style={styles.pills}>
        {EQUIPMENT_OPTIONS.map((option) => {
          const selected = equipment.includes(option);
          return (
            <SelectCard
              key={option}
              compact
              selected={selected}
              accent="orange"
              onPress={() => onEquipment(option)}
              accessibilityLabel={EQUIPMENT_LABELS[option]}
            >
              <Text style={[styles.pillLabel, selected && styles.pillLabelOn]}>
                {EQUIPMENT_LABELS[option].toUpperCase()}
              </Text>
            </SelectCard>
          );
        })}
      </View>
    </View>
  );
}

function StepHeading({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <View style={styles.heading}>
      <Text style={styles.title}>{title.toUpperCase()}</Text>
      <Text style={styles.subtitle}>{subtitle}</Text>
    </View>
  );
}

function CoachPoint({
  icon,
  title,
  text,
}: {
  icon: ComponentProps<typeof MaterialCommunityIcons>["name"];
  title: string;
  text: string;
}) {
  return (
    <SelectCard>
      <View style={styles.coachRow}>
        <View style={styles.sexMark}>
          <MaterialCommunityIcons name={icon} size={18} color={ONBOARD.orange} />
        </View>
        <View style={styles.goalCopy}>
          <Text style={styles.cardTitle}>{title}</Text>
          <Text style={styles.cardBody}>{text}</Text>
        </View>
      </View>
    </SelectCard>
  );
}

function toggleEquipment(current: Equipment[], option: Equipment): Equipment[] {
  if (current.includes(option)) {
    if (current.length === 1) return current;
    return current.filter((item) => item !== option);
  }
  return [...current, option];
}

function previewMuscle(
  muscle_group: MuscleState["muscle_group"],
  fatigue_level: number,
): MuscleState {
  return {
    id: `preview-${muscle_group}`,
    user_id: "preview",
    muscle_group,
    fatigue_level,
    growth_level: 1,
    last_updated: new Date().toISOString(),
  };
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: ONBOARD.obsidian,
  },
  chrome: {
    paddingHorizontal: 24,
    paddingTop: 8,
  },
  navRow: {
    height: 40,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  back: {
    height: 40,
    width: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  stepIndex: {
    fontFamily: FONTS.satoshiBold,
    fontSize: 11,
    letterSpacing: 1.4,
    textTransform: "uppercase",
    color: ONBOARD.orange,
    fontWeight: "700",
  },
  track: {
    marginTop: 10,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 24,
    paddingTop: 28,
    paddingBottom: 24,
  },
  heading: {
    marginBottom: 22,
  },
  title: {
    fontFamily: FONTS.clashBold,
    fontSize: 30,
    lineHeight: 36,
    letterSpacing: -0.2,
    color: ONBOARD.ink,
    fontWeight: "700",
  },
  subtitle: {
    marginTop: 8,
    fontFamily: FONTS.satoshiMedium,
    fontSize: 15,
    lineHeight: 22,
    color: ONBOARD.ghost,
    fontWeight: "500",
  },
  stack: {
    gap: 12,
  },
  sectionLabel: {
    marginBottom: 10,
    fontFamily: FONTS.satoshiBold,
    fontSize: 10,
    letterSpacing: 1.4,
    textTransform: "uppercase",
    color: ONBOARD.ghost,
    fontWeight: "700",
  },
  sectionSpaced: {
    marginTop: 22,
  },
  sexMark: {
    height: 44,
    width: 44,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,92,0,0.12)",
  },
  cardTitle: {
    fontFamily: FONTS.satoshiBold,
    fontSize: 16,
    color: ONBOARD.ink,
    fontWeight: "700",
  },
  cardBody: {
    marginTop: 4,
    fontFamily: FONTS.satoshiMedium,
    fontSize: 12,
    lineHeight: 17,
    color: ONBOARD.ghost,
    fontWeight: "500",
  },
  goalRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  goalCopy: {
    flex: 1,
  },
  coachRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
  },
  pills: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  pillLabel: {
    fontFamily: FONTS.satoshiBold,
    fontSize: 11,
    letterSpacing: 0.8,
    color: ONBOARD.ghost,
    fontWeight: "700",
  },
  pillLabelOn: {
    color: ONBOARD.orange,
  },
  previewCaption: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingBottom: 4,
    paddingTop: 4,
  },
  previewDot: {
    height: 6,
    width: 6,
    borderRadius: 3,
    backgroundColor: ONBOARD.ember,
  },
  previewLabel: {
    fontFamily: FONTS.satoshiBold,
    fontSize: 11,
    letterSpacing: 0.8,
    textTransform: "uppercase",
    color: ONBOARD.ghost,
    fontWeight: "700",
  },
  error: {
    marginTop: 20,
    overflow: "hidden",
    borderRadius: 16,
    backgroundColor: "rgba(255,69,58,0.12)",
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontFamily: FONTS.satoshiMedium,
    fontSize: 13,
    color: ONBOARD.ember,
    fontWeight: "500",
  },
  footer: {
    paddingHorizontal: 24,
    paddingTop: 14,
    paddingBottom: 8,
  },
});
