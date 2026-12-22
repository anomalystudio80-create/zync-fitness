import { router } from "expo-router";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useState, type ComponentProps } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { Text } from "@/components/ui/ScaledText";
import Animated, { FadeIn, FadeInDown, FadeOut } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { PlaceholderAvatar } from "@/components/avatar/PlaceholderAvatar";
import { CoachAvatar } from "@/components/chat/CoachAvatar";
import { GradientButton } from "@/components/ui/GradientButton";
import { HeroGlow } from "@/components/ui/HeroGlow";
import { ProgressTrack } from "@/components/ui/ProgressTrack";
import { InlineError } from "@/components/ui/StateViews";
import { ONBOARD, SelectCard } from "@/components/onboarding/SelectCard";
import { SexSelectCards } from "@/components/onboarding/SexSelectCards";
import { useAuth } from "@/hooks/useAuth";
import { trackPaywallEvent } from "@/lib/paywallEvents";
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
  COACH_ACCENT_GRADIENT,
  COACH_ACCENT_LABEL_KEY,
  COACH_ACCENTS,
  COACH_TONE_BODY_KEY,
  COACH_TONE_LABEL_KEY,
  COACH_TONES,
  DEFAULT_COACH_STYLE,
  type CoachAccent,
  type CoachTone,
} from "@/lib/coachStyle";
import {
  DEFAULT_OBJECTIVE,
  firstName,
  onboardingProgress,
  planSummaryRows,
  suggestedSessionMinutes,
  type PlanSummaryRow,
} from "@/lib/onboardingPlan";
import { saveCoachStyle } from "@/services/deviceStores";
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
  SESSION_MINUTES,
  type SessionMinutes,
  type BiologicalSex,
  type Equipment,
  type ExperienceLevel,
  type MuscleState,
  type Objective,
} from "@/types/database";
import { t, useI18n } from "@/i18n";

/** Welcome · how it adapts · your coach · biological sex · build your plan. */
const STEP_COUNT = 5;
const STEP_STYLE = 2;
const STEP_SEX = 3;
const STEP_GOAL = 4;

const ROW_LABEL: Record<PlanSummaryRow["key"], string> = {
  coach: "onb.planRowCoach",
  goal: "onb.planRowGoal",
  level: "onb.planRowLevel",
  equipment: "onb.planRowEquipment",
  format: "onb.planRowFormat",
};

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
    // Smart default: pre-selected, still changeable.
    profile && profile.age !== null ? profile.objective : DEFAULT_OBJECTIVE,
  );
  const [coachTone, setCoachTone] = useState<CoachTone>(DEFAULT_COACH_STYLE.tone);
  const [coachAccent, setCoachAccent] = useState<CoachAccent>(DEFAULT_COACH_STYLE.accent);
  // Session length follows goal + level until the athlete picks one.
  const [pickedMinutes, setPickedMinutes] = useState<SessionMinutes | null>(
    profile && profile.age !== null && profile.session_minutes ? profile.session_minutes : null,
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

  const suggestedMinutes = suggestedSessionMinutes(objective, experience);
  const minutes: SessionMinutes = pickedMinutes ?? suggestedMinutes;
  const progress = onboardingProgress(step, STEP_COUNT);
  const name = firstName(profile?.display_name);
  const planRows = planSummaryRows(
    {
      coachTone: t(COACH_TONE_LABEL_KEY[coachTone]),
      objective: objective ? OBJECTIVE_META[objective]?.label ?? null : null,
      experience: EXPERIENCE_LABELS[experience] ?? null,
      equipment: equipment.map((item) => EQUIPMENT_LABELS[item]).filter(Boolean),
      minutes,
    },
    { coach: step >= STEP_STYLE, goal: step >= STEP_GOAL },
    (value) => t("onb.planFormat", { minutes: value }),
  );

  const canAdvance =
    step === STEP_SEX
      ? chosenSex !== null
      : step < STEP_GOAL || (objective !== null && equipment.length > 0);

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
          session_minutes: minutes,
        },
      );
      await saveCoachStyle({ tone: coachTone, accent: coachAccent });

      const active = resolved ?? session;
      if (!active?.userId) {
        throw new Error(t("bioGate.saveError"));
      }
      // Only after the profile upsert succeeds: skip onboarding on reinstall
      // and show the intro paywall once.
      await markOnboarded(active.userId);
      await markIntroPaywallPending();
      trackPaywallEvent("onboarding_completed", { objective, equipment: equipment.length });
      if (active) {
        await refreshProfile();
      }
      router.replace("/(tabs)");
    } catch (error) {
      setSaveError(
        error instanceof Error ? error.message : t("bioGate.saveError"),
      );
    } finally {
      setSaving(false);
    }
  };

  const advance = () => {
    trackPaywallEvent("onboarding_step_completed", { step: step + 1, total: STEP_COUNT });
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
              style={({ pressed }) => [styles.back, styles.backGlass, pressed && { opacity: 0.7 }]}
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
            {t("onb.stepOf", { step: progress.stepNumber, total: progress.total })}
          </Text>
          <View style={styles.back} />
        </View>
        <View style={styles.track}>
          {/* Account creation counts as step one, so progress never starts at zero. */}
          <ProgressTrack total={progress.total} current={progress.current} now={progress.stepNumber} />
        </View>
      </View>

      {/* Lifts the step and the Continue button above the keyboard (body-metric fields on small iPhones). */}
      <KeyboardAvoidingView
        style={styles.keyboard}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        showsVerticalScrollIndicator={false}
      >
        <Animated.View
          key={step}
          entering={FadeIn.duration(380)}
          exiting={FadeOut.duration(160)}
        >
          {step === 0 ? <WelcomeStep sex={sex} /> : null}
          {step === 1 ? <CoachStep /> : null}
          {step === STEP_STYLE ? (
            <StyleStep tone={coachTone} accent={coachAccent} onTone={setCoachTone} onAccent={setCoachAccent} />
          ) : null}
          {step === STEP_SEX ? (
            <SexStep sex={chosenSex} onSex={setSex} locked={lockedSex !== null} />
          ) : null}
          {step === STEP_GOAL ? (
            <GoalStep
              objective={objective}
              experience={experience}
              equipment={equipment}
              minutes={minutes}
              minutesSuggested={pickedMinutes === null}
              onMinutes={setPickedMinutes}
              onObjective={setObjective}
              onExperience={setExperience}
              onEquipment={(option) =>
                setEquipment((current) => toggleEquipment(current, option))
              }
            />
          ) : null}
        </Animated.View>

        {saveError || protocolError ? (
          <InlineError message={(saveError ?? protocolError) as string} style={{ marginTop: 20 }} />
        ) : null}
      </ScrollView>

      <View style={styles.footer}>
        {step >= STEP_STYLE ? <PlanCard rows={planRows} name={name} /> : null}
        <GradientButton
          label={step === STEP_COUNT - 1 ? t("onb.startTraining") : t("onb.continue")}
          icon="arrow-right"
          disabled={!canAdvance}
          loading={busy}
          onPress={advance}
        />
      </View>
      </KeyboardAvoidingView>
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
  minutes,
  minutesSuggested,
  onMinutes,
  onObjective,
  onExperience,
  onEquipment,
}: {
  objective: Objective | null;
  experience: ExperienceLevel;
  equipment: Equipment[];
  minutes: SessionMinutes;
  minutesSuggested: boolean;
  onMinutes: (value: SessionMinutes) => void;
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
              {EXPERIENCE_LABELS[level]}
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
                {EQUIPMENT_LABELS[option]}
              </Text>
            </SelectCard>
          );
        })}
      </View>

      <Text style={[styles.sectionLabel, styles.sectionSpaced]}>{t("onb.minutesLabel")}</Text>
      <View style={styles.pills} accessibilityRole="radiogroup">
        {SESSION_MINUTES.map((option) => (
          <SelectCard
            key={option}
            compact
            selected={minutes === option}
            accent="orange"
            accessibilityRole="radio"
            onPress={() => onMinutes(option)}
            accessibilityLabel={t("onb.minutesOption", { minutes: option })}
          >
            <Text style={[styles.pillLabel, minutes === option && styles.pillLabelOn]}>
              {t("onb.minutesOption", { minutes: option })}
            </Text>
          </SelectCard>
        ))}
      </View>
      {minutesSuggested ? <Text style={styles.hintLine}>{t("onb.minutesSuggested")}</Text> : null}
    </View>
  );
}

function StyleStep({
  tone,
  accent,
  onTone,
  onAccent,
}: {
  tone: CoachTone;
  accent: CoachAccent;
  onTone: (value: CoachTone) => void;
  onAccent: (value: CoachAccent) => void;
}) {
  return (
    <View>
      <StepHeading title={t("onb.styleTitle")} subtitle={t("onb.styleSub")} />
      <Text style={styles.sectionLabel}>{t("onb.toneLabel")}</Text>
      <View style={styles.stack} accessibilityRole="radiogroup">
        {COACH_TONES.map((option) => (
          <SelectCard
            key={option}
            selected={tone === option}
            accent="orange"
            accessibilityRole="radio"
            accessibilityLabel={`${t(COACH_TONE_LABEL_KEY[option])}. ${t(COACH_TONE_BODY_KEY[option])}`}
            onPress={() => onTone(option)}
          >
            <View style={styles.goalRow}>
              <CoachAvatar size={40} accent={accent} />
              <View style={styles.goalCopy}>
                <Text style={styles.cardTitle}>{t(COACH_TONE_LABEL_KEY[option])}</Text>
                <Text style={styles.cardBody}>{t(COACH_TONE_BODY_KEY[option])}</Text>
              </View>
            </View>
          </SelectCard>
        ))}
      </View>

      <Text style={[styles.sectionLabel, styles.sectionSpaced]}>{t("onb.accentLabel")}</Text>
      <View style={styles.pills} accessibilityRole="radiogroup">
        {COACH_ACCENTS.map((option) => (
          <SelectCard
            key={option}
            compact
            selected={accent === option}
            accent="orange"
            accessibilityRole="radio"
            onPress={() => onAccent(option)}
            accessibilityLabel={t(COACH_ACCENT_LABEL_KEY[option])}
          >
            <View style={styles.swatchRow}>
              <View style={[styles.swatch, { backgroundColor: COACH_ACCENT_GRADIENT[option][1] }]} />
              <Text style={[styles.pillLabel, accent === option && styles.pillLabelOn]}>
                {t(COACH_ACCENT_LABEL_KEY[option])}
              </Text>
            </View>
          </SelectCard>
        ))}
      </View>
    </View>
  );
}

/** Live "Tu plan" card: fills in from the athlete's real answers as they go. */
function PlanCard({ rows, name }: { rows: PlanSummaryRow[]; name: string | null }) {
  const filled = rows.filter((row) => row.value).length;
  return (
    <Animated.View
      entering={FadeInDown.duration(320)}
      style={styles.planCard}
      accessible
      accessibilityLabel={`${name ? t("onb.planCardTitleNamed", { name }) : t("onb.planCardTitle")}. ${rows
        .map((row) => `${t(ROW_LABEL[row.key])}: ${row.value ?? t("onb.planCardPending")}`)
        .join(". ")}`}
    >
      <View style={styles.planHead}>
        <MaterialCommunityIcons name="clipboard-check-outline" size={14} color={ONBOARD.orange} />
        <Text style={styles.planTitle} numberOfLines={1}>
          {name ? t("onb.planCardTitleNamed", { name }) : t("onb.planCardTitle")}
        </Text>
        <Text style={styles.planCount}>
          {filled}/{rows.length}
        </Text>
      </View>
      <View style={styles.planChips}>
        {rows.map((row) => (
          <View key={row.key} style={[styles.planChip, row.value ? styles.planChipOn : null]}>
            <Text style={styles.planChipLabel}>{t(ROW_LABEL[row.key])}</Text>
            <Text style={[styles.planChipValue, !row.value && styles.planChipPending]} numberOfLines={1}>
              {row.value ?? t("onb.planCardPending")}
            </Text>
          </View>
        ))}
      </View>
    </Animated.View>
  );
}

function StepHeading({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <View style={styles.heading}>
      <Text accessibilityRole="header" style={styles.title}>{title}</Text>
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
  backGlass: {
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
    backgroundColor: "rgba(255,255,255,0.07)",
  },
  stepIndex: {
    fontFamily: FONTS.satoshiMedium,
    fontSize: 13,
    letterSpacing: 0.2,
    color: ONBOARD.ghost,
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
    fontSize: 32,
    lineHeight: 36,
    letterSpacing: -0.9,
    color: ONBOARD.ink,
  },
  subtitle: {
    marginTop: 8,
    fontFamily: FONTS.satoshiMedium,
    fontSize: 15,
    lineHeight: 22,
    color: ONBOARD.ghost,
  },
  stack: {
    gap: 12,
  },
  sectionLabel: {
    marginBottom: 10,
    fontFamily: FONTS.satoshiBold,
    fontSize: 11,
    letterSpacing: 1.4,
    textTransform: "uppercase",
    color: ONBOARD.ghost,
  },
  sectionSpaced: {
    marginTop: 22,
  },
  sexMark: {
    height: 44,
    width: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,92,0,0.12)",
  },
  cardTitle: {
    fontFamily: FONTS.satoshiBold,
    fontSize: 16,
    color: ONBOARD.ink,
  },
  cardBody: {
    marginTop: 4,
    fontFamily: FONTS.satoshiMedium,
    fontSize: 12,
    lineHeight: 17,
    color: ONBOARD.ghost,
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
    fontSize: 14,
    letterSpacing: 0.1,
    color: ONBOARD.ghost,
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
  },
  keyboard: { flex: 1 },
  hintLine: {
    marginTop: 8,
    fontFamily: FONTS.satoshiMedium,
    fontSize: 12,
    color: ONBOARD.ghost,
  },
  swatchRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  swatch: { width: 14, height: 14, borderRadius: 7 },
  planCard: {
    marginBottom: 12,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(255,92,0,0.30)",
    backgroundColor: "rgba(255,92,0,0.06)",
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  planHead: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 8 },
  planTitle: {
    flex: 1,
    fontFamily: FONTS.satoshiBold,
    fontSize: 12,
    letterSpacing: 1.2,
    textTransform: "uppercase",
    color: ONBOARD.ink,
  },
  planCount: { fontFamily: FONTS.satoshiBold, fontSize: 12, color: ONBOARD.orange },
  planChips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  planChip: {
    maxWidth: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "rgba(255,255,255,0.16)",
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  planChipOn: { borderStyle: "solid", borderColor: "rgba(255,92,0,0.45)", backgroundColor: "rgba(255,92,0,0.10)" },
  planChipLabel: { fontFamily: FONTS.satoshiMedium, fontSize: 11, color: ONBOARD.ghost },
  planChipValue: { flexShrink: 1, fontFamily: FONTS.satoshiBold, fontSize: 11, color: ONBOARD.ink },
  planChipPending: { color: "rgba(143,155,179,0.7)" },
  footer: {
    paddingHorizontal: 24,
    paddingTop: 14,
    paddingBottom: 8,
  },
});
