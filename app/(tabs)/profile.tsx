import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { Text, TextInput } from "@/components/ui/ScaledText";

import { LinearGradient } from "expo-linear-gradient";

import { GlowCard } from "@/components/ui/GlowCard";
import { GradientButton, PRIMARY_GRADIENT } from "@/components/ui/GradientButton";
import { IconRow, IconTile } from "@/components/ui/IconRow";
import { Pill } from "@/components/ui/Pill";
import { PageHeader, SectionHeading } from "@/components/ui/SectionHeading";
import { MetricField } from "@/components/ui/MetricField";
import { ObjectiveOption } from "@/components/ui/ObjectiveOption";
import { Screen } from "@/components/ui/Screen";
import { Segmented } from "@/components/ui/Segmented";
import { InlineError } from "@/components/ui/StateViews";
import { Body, Heading, Label } from "@/components/ui/Typography";
import { useTodayBoard } from "@/hooks/TodayBoardProvider";
import { useSplitTheme } from "@/hooks/SplitThemeProvider";
import { useAuth } from "@/hooks/useAuth";
import { useUserProfile } from "@/hooks/UserProfileProvider";
import { trainingDisclaimer } from "@/content/legal";
import { confirmDestructive } from "@/lib/confirm";
import { objectiveToPrimaryGoal, sexLabel } from "@/lib/bioProfile";
import { FONTS, TYPE } from "@/lib/fonts";
import { PROFILE_LIMITS, profileSaveAllowed } from "@/lib/profileLimits";
import {
  DEFAULT_EQUIPMENT,
  DEFAULT_EXPERIENCE,
  DEFAULT_SESSION_MINUTES,
  EQUIPMENT_LABELS,
  EXPERIENCE_LABELS,
} from "@/lib/profilePrefs";
import { UI, ZYNC } from "@/lib/theme";
import { describeStreak } from "@/lib/streaks";
import { kgToLbs, lbsToKg, roundUnit, type WeightUnit } from "@/lib/units";
import { saveProfile } from "@/services/database";
import { readLocalPrefs, writeLocalPrefs } from "@/services/localPrefs";
import {
  EQUIPMENT_OPTIONS,
  EXPERIENCE_LEVELS,
  OBJECTIVES,
  SESSION_MINUTES,
  type Equipment,
  type ExperienceLevel,
  type Objective,
  type SessionMinutes,
} from "@/types/database";
import { useI18n } from "@/i18n";
import type { CalorieVisibilityMode } from "@/lib/nutritionIntelligence/types";
import { readCalorieVisibility, writeCalorieVisibility } from "@/lib/nutritionIntelligence/prefs";
import { openCustomRoutinePaywall } from "@/lib/routines/paywallNav";
import { CreatorCodeSheet } from "@/components/referrals/CreatorCodeSheet";
import { useSubscription } from "@/lib/subscription";

export default function ProfileScreen() {
  const theme = useSplitTheme();
  const { t, language, setLanguage } = useI18n();
  const { session, profile, refreshProfile, signOut, deleteAccount, isMock, replayOnboarding } =
    useAuth();
  const { resetDemo: resetBoard } = useTodayBoard();
  const { saveBioProfile, protocolStatus, protocolError } = useUserProfile();
  const { isPremium, restore, manageSubscription, appliedCreatorCode } = useSubscription();
  const [restoring, setRestoring] = useState(false);
  const [creatorOpen, setCreatorOpen] = useState(false);

  const [name, setName] = useState(profile?.display_name ?? "");
  const [objective, setObjective] = useState<Objective>(
    profile?.objective ?? "General Health",
  );
  const [experience, setExperience] = useState<ExperienceLevel>(
    profile?.experience ?? DEFAULT_EXPERIENCE,
  );
  const [equipment, setEquipment] = useState<Equipment[]>(
    profile?.equipment?.length ? profile.equipment : [...DEFAULT_EQUIPMENT],
  );
  const [minutes, setMinutes] = useState<SessionMinutes>(
    profile?.session_minutes ?? DEFAULT_SESSION_MINUTES,
  );
  const [age, setAge] = useState<number | null>(profile?.age ?? null);
  const [weight, setWeight] = useState<number | null>(
    profile?.weight_kg ?? null,
  );
  const [height, setHeight] = useState<number | null>(
    profile?.height_cm ?? null,
  );
  const [unit, setUnit] = useState<WeightUnit>("kg");
  const [calorieMode, setCalorieMode] = useState<CalorieVisibilityMode>("standard");
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [replaying, setReplaying] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const streakInfo = describeStreak(profile);

  useEffect(() => {
    if (!session) return;
    void readLocalPrefs(session.userId).then((prefs) => {
      setUnit(prefs.weightUnit);
    });
    void readCalorieVisibility(session.userId).then(setCalorieMode);
  }, [session?.userId]);

  useEffect(() => {
    if (!profile) return;
    setName(profile.display_name ?? "");
    setObjective(profile.objective);
    setExperience(profile.experience ?? DEFAULT_EXPERIENCE);
    setEquipment(profile.equipment?.length ? profile.equipment : [...DEFAULT_EQUIPMENT]);
    setMinutes(profile.session_minutes ?? DEFAULT_SESSION_MINUTES);
    setAge(profile.age);
    setWeight(profile.weight_kg);
    setHeight(profile.height_cm);
  }, [
    profile?.id,
    profile?.display_name,
    profile?.objective,
    profile?.experience,
    profile?.equipment,
    profile?.session_minutes,
    profile?.age,
    profile?.weight_kg,
    profile?.height_cm,
  ]);

  const trimmedName = name.trim();
  const storedName = trimmedName.length > 0 ? trimmedName : null;

  const dirty =
    profile !== null &&
    (storedName !== (profile.display_name ?? null) ||
      objective !== profile.objective ||
      experience !== profile.experience ||
      minutes !== profile.session_minutes ||
      age !== profile.age ||
      weight !== profile.weight_kg ||
      height !== profile.height_cm ||
      !sameList(equipment, profile.equipment));

  const canSave = useMemo(
    () =>
      profileSaveAllowed({
        dirty,
        equipmentCount: equipment.length,
        age,
        weight,
        height,
      }),
    [age, dirty, equipment.length, height, weight],
  );

  const weightLimits =
    unit === "lbs"
      ? {
          min: roundUnit(kgToLbs(PROFILE_LIMITS.weight.min), 0),
          max: roundUnit(kgToLbs(PROFILE_LIMITS.weight.max), 0),
        }
      : PROFILE_LIMITS.weight;

  const displayWeight =
    weight === null
      ? null
      : unit === "lbs"
        ? roundUnit(kgToLbs(weight), 1)
        : weight;

  const save = async () => {
    if (!session || !profile || !canSave) return;

    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const draft = {
        objective,
        age,
        weight_kg: weight,
        height_cm: height,
        display_name: storedName,
        experience,
        equipment,
        session_minutes: minutes,
      };
      const bioChanged =
        objective !== profile.objective ||
        experience !== profile.experience ||
        !sameList(equipment, profile.equipment);

      if (bioChanged && profile.biological_sex && !isPremium) {
        // Regenerating the AI plan is Premium.
        Alert.alert(t("paywall.kicker"), t("paywall.regenLocked"), [
          { text: t("paywall.close"), style: "cancel" },
          { text: t("paywall.upgrade"), onPress: () => router.push("/paywall") },
        ]);
        return;
      }
      if (bioChanged && profile.biological_sex) {
        await saveBioProfile(
          {
            biologicalSex: profile.biological_sex,
            primaryGoal: objectiveToPrimaryGoal(objective),
            fitnessLevel: experience,
          },
          draft,
        );
      } else {
        await saveProfile(session.userId, draft);
        await refreshProfile();
      }
      setSaved(true);
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : t("profile.saveError"),
      );
    } finally {
      setSaving(false);
    }
  };

  const resetDemo = () => {
    confirmDestructive(
      t("profile.resetDemoTitle"),
      t("profile.resetDemoBody"),
      t("profile.reset"),
      () => {
        void (async () => {
          setResetting(true);
          setError(null);
          try {
            await resetBoard();
            await refreshProfile();
            setSaved(false);
          } catch (resetError) {
            setError(
              resetError instanceof Error
                ? resetError.message
                : t("profile.resetError"),
            );
          } finally {
            setResetting(false);
          }
        })();
      },
    );
  };

  return (
    <Screen edges={{ bottom: false }} glow="data">
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          className="flex-1"
          contentContainerStyle={{ paddingBottom: 28 }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          showsVerticalScrollIndicator={false}
        >
          <View className="px-5 pt-1">
            <PageHeader kicker={t("profile.label")} title={t("profileUi.title")} />
            {/* Identity hero: avatar, name, email, and a quiet stat strip. */}
            <View style={styles.hero}>
              <LinearGradient
                pointerEvents="none"
                colors={[`${theme.a}29`, "rgba(28,30,38,0)"]}
                start={{ x: 1, y: 0 }}
                end={{ x: 0.3, y: 0.9 }}
                style={StyleSheet.absoluteFill}
              />
              <View style={styles.identity}>
                <LinearGradient
                  colors={[theme.a, theme.b]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={[styles.avatar, { shadowColor: theme.a }]}
                >
                  <Heading style={styles.avatarLetter}>
                    {(profile?.display_name?.trim()?.[0] ?? session?.email?.[0] ?? "Z").toUpperCase()}
                  </Heading>
                </LinearGradient>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Heading numberOfLines={1} style={styles.heroName}>
                    {profile?.display_name?.trim() || t("profile.you")}
                  </Heading>
                  {session?.email ? (
                    <Body numberOfLines={1} style={styles.heroEmail}>
                      {session.email}
                    </Body>
                  ) : null}
                </View>
                {isPremium ? <Pill label={t("profileUi.premium")} tone="orange" icon="check-decagram" /> : null}
              </View>
              <View style={styles.heroStats}>
                <HeroStat value={`${streakInfo.count}`} label={t("profileUi.streak")} icon="fire" />
                <View style={styles.heroDivider} />
                <HeroStat value={t("common.minutes", { count: minutes })} label={t("profileUi.session")} icon="timer-outline" />
                <View style={styles.heroDivider} />
                <HeroStat value={EXPERIENCE_LABELS[experience]} label={t("profileUi.level")} icon="stairs-up" />
              </View>
            </View>

            <SectionHeading label={t("profile.name")} style={{ marginTop: 26 }} />
            <View style={styles.field}>
              <TextInput
                value={name}
                onChangeText={(value) => {
                  setName(value);
                  setSaved(false);
                }}
                placeholder={t("profile.namePlaceholder")}
                placeholderTextColor={ZYNC.ghost}
                selectionColor={theme.a}
                autoCapitalize="words"
                autoCorrect={false}
                accessibilityLabel={t("profile.displayName")}
                style={[TYPE.satoshiBold, { outlineStyle: "none", fontSize: 18, color: ZYNC.ink } as never]}
              />
            </View>

            <SectionHeading label={t("profile.biologicalSex")} style={{ marginTop: 26 }} />
            <View style={styles.field}>
              <Text
                style={[
                  TYPE.satoshiBold,
                  { fontSize: 18, color: ZYNC.ink },
                ]}
              >
                {profile?.biological_sex
                  ? sexLabel(profile.biological_sex)
                  : t("profile.sexUnset")}
              </Text>
            </View>

            <SectionHeading label={t("profile.goal")} style={{ marginTop: 26 }} />
            <View className="gap-2">
              {OBJECTIVES.map((option) => (
                <ObjectiveOption
                  key={option}
                  objective={option}
                  selected={objective === option}
                  onSelect={(next) => {
                    setObjective(next);
                    setSaved(false);
                  }}
                />
              ))}
            </View>

            <SectionHeading label={t("profile.experience")} style={{ marginTop: 26 }} />
            <View className="flex-row flex-wrap gap-2">
              {EXPERIENCE_LEVELS.map((level) => (
                <Chip
                  key={level}
                  label={EXPERIENCE_LABELS[level]}
                  selected={experience === level}
                  onPress={() => {
                    setExperience(level);
                    setSaved(false);
                  }}
                />
              ))}
            </View>

            <SectionHeading label={t("profile.equipment")} style={{ marginTop: 26 }} />
            <View className="flex-row flex-wrap gap-2">
              {EQUIPMENT_OPTIONS.map((option) => {
                const selected = equipment.includes(option);
                return (
                  <Chip
                    key={option}
                    label={EQUIPMENT_LABELS[option]}
                    selected={selected}
                    onPress={() => {
                      setEquipment((current) => toggleEquipment(current, option));
                      setSaved(false);
                    }}
                  />
                );
              })}
            </View>

            <SectionHeading label={t("profile.sessionLength")} style={{ marginTop: 26 }} />
            <View className="flex-row flex-wrap gap-2">
              {SESSION_MINUTES.map((option) => (
                <Chip
                  key={option}
                  label={t("common.minutes", { count: option })}
                  selected={minutes === option}
                  onPress={() => {
                    setMinutes(option);
                    setSaved(false);
                  }}
                />
              ))}
            </View>

            <SectionHeading label={t("profile.metricsOptional")} style={{ marginTop: 26 }} />
            <Body style={{ marginTop: -4, marginBottom: 10, paddingHorizontal: 4, fontSize: 12, lineHeight: 17, color: ZYNC.ghost }}>
              {t("profile.metricsHint")}
            </Body>
            <Segmented
              accessibilityLabel={t("profile.metricsOptional")}
              style={{ marginBottom: 12 }}
              options={[
                { value: "kg", label: "KG" },
                { value: "lbs", label: "LBS" },
              ]}
              value={unit}
              onChange={(option) => {
                setUnit(option);
                if (session) {
                  void writeLocalPrefs(session.userId, { weightUnit: option });
                }
              }}
            />
            <View className="gap-4">
              <MetricField
                label={`${t("profile.age")} (${t("profile.optional")})`}
                unit={t("profile.years")}
                value={age}
                onChange={(value) => {
                  setAge(value);
                  setSaved(false);
                }}
                min={PROFILE_LIMITS.age.min}
                max={PROFILE_LIMITS.age.max}
                stepFrom={30}
                placeholder="30"
              />
              <MetricField
                label={`${t("profile.weight")} (${t("profile.optional")})`}
                unit={unit}
                value={displayWeight}
                onChange={(value) => {
                  setWeight(
                    value === null
                      ? null
                      : unit === "lbs"
                        ? roundUnit(lbsToKg(value), 1)
                        : value,
                  );
                  setSaved(false);
                }}
                min={weightLimits.min}
                max={weightLimits.max}
                step={unit === "lbs" ? 1 : 0.5}
                precision={1}
                stepFrom={unit === "lbs" ? 165 : 75}
                placeholder={unit === "lbs" ? "165" : "75"}
              />
              <MetricField
                label={`${t("profile.height")} (${t("profile.optional")})`}
                unit="cm"
                value={height}
                onChange={(value) => {
                  setHeight(value);
                  setSaved(false);
                }}
                min={PROFILE_LIMITS.height.min}
                max={PROFILE_LIMITS.height.max}
                stepFrom={175}
                placeholder="175"
              />
            </View>

            <SectionHeading label={t("profile.language")} style={{ marginTop: 26 }} />
            <Segmented
              accessibilityLabel={t("profile.language")}
              options={[
                { value: "es", label: "Español" },
                { value: "en", label: "English" },
              ]}
              value={language}
              onChange={(option) => void setLanguage(option)}
            />

            <SectionHeading label={t("nutrition.visibility")} style={{ marginTop: 26 }} />
            <Segmented
              accessibilityLabel={t("nutrition.visibility")}
              options={[
                { value: "standard", label: t("nutrition.visibilityStandard") },
                { value: "macros_only", label: t("nutrition.visibilityMacros") },
                { value: "qualitative", label: t("nutrition.visibilityQualitative") },
              ]}
              value={calorieMode}
              onChange={(option) => {
                setCalorieMode(option);
                if (session) void writeCalorieVisibility(session.userId, option);
              }}
            />
            <Body style={{ marginTop: 8, fontSize: 13, color: ZYNC.ghost }}>{t("nutrition.visibilityHint")}</Body>

            {error || protocolError ? (
              <InlineError message={(error ?? protocolError) as string} style={{ marginTop: 16 }} />
            ) : null}

            <GradientButton
              label={saved && !dirty ? t("profile.saved") : t("profile.saveChanges")}
              leadingIcon={saved && !dirty ? "check" : undefined}
              style={{ marginTop: 22 }}
              onPress={() => void save()}
              disabled={!canSave}
              loading={saving || protocolStatus === "loading"}
            />

            <SectionHeading label={t("routines.section")} style={{ marginTop: 34 }} />
            <GlowCard contentStyle={styles.listCard}>
              <IconRow
                icon="view-grid-outline"
                title={t("routines.pickSplit")}
                subtitle={t("routines.pickSplitHint")}
                chevron
                onPress={() => router.push("/routines/split-picker")}
              />
              <IconRow
                divider
                icon={isPremium ? "dumbbell" : "lock-outline"}
                title={t("routines.createRoutine")}
                subtitle={t("routines.createRoutineHint")}
                chevron
                onPress={() => {
                  if (isPremium) {
                    router.push("/routines");
                    return;
                  }
                  openCustomRoutinePaywall({ source: "profile_create" });
                }}
              />
              <IconRow
                divider
                icon="format-list-bulleted"
                title={t("routines.listTitle")}
                chevron
                onPress={() => router.push("/routines")}
              />
            </GlowCard>

            <SectionHeading label={t("paywall.sectionTitle")} style={{ marginTop: 34 }} />
            <GlowCard accent="orange">
              <View style={styles.premiumRow}>
                <IconTile icon={isPremium ? "check-decagram" : "lightning-bolt"} size={42} />
                <View style={{ flex: 1 }}>
                  <Heading style={{ fontSize: 18, lineHeight: 23 }}>
                    {isPremium ? t("paywall.premiumActive") : t("paywall.kicker")}
                  </Heading>
                  <Body style={{ marginTop: 3, fontSize: 13, lineHeight: 18, color: ZYNC.ghost }}>
                    {isPremium ? t("paywall.manageHint") : t("paywall.subhead")}
                  </Body>
                </View>
              </View>
              {isPremium ? (
                <GradientButton
                  label={t("paywall.manage")}
                  variant="glass"
                  size="md"
                  style={{ marginTop: 14 }}
                  onPress={() => void manageSubscription()}
                />
              ) : (
                <GradientButton
                  label={t("paywall.upgrade")}
                  icon="arrow-right"
                  size="md"
                  style={{ marginTop: 14 }}
                  onPress={() => router.push("/paywall")}
                />
              )}
              <IconRow
                icon="tag-outline"
                tint={ZYNC.ghost}
                title={t("creator.prompt")}
                subtitle={
                  appliedCreatorCode
                    ? t("creator.applied", { code: appliedCreatorCode })
                    : t("creator.entryHint")
                }
                chevron
                onPress={() => setCreatorOpen(true)}
              />
              <IconRow
                divider
                icon="restore"
                tint={ZYNC.ghost}
                title={t("paywall.restore")}
                loading={restoring}
                onPress={() => {
                  setRestoring(true);
                  void restore()
                    .then((ok) =>
                      Alert.alert(
                        ok ? t("paywall.restoredTitle") : t("paywall.nothingTitle"),
                        ok ? t("paywall.restoredBody") : t("paywall.nothingBody"),
                      ),
                    )
                    .catch((err: unknown) =>
                      Alert.alert(t("paywall.errorTitle"), err instanceof Error ? err.message : t("common.tryAgain")),
                    )
                    .finally(() => setRestoring(false));
                }}
              />
            </GlowCard>

            <SectionHeading label={t("profile.accountSection")} style={{ marginTop: 30 }} />
            <GlowCard contentStyle={styles.listCard}>
              <IconRow
                icon="replay"
                tint={ZYNC.steel}
                title={t("profile.replayOnboarding")}
                subtitle={t("profile.replayHint")}
                loading={replaying}
                onPress={() => {
                  setReplaying(true);
                  void replayOnboarding().finally(() => setReplaying(false));
                }}
              />
              {isMock ? (
                <IconRow
                  divider
                  icon="restart"
                  tint={ZYNC.steel}
                  title={t("profile.resetDemoTitle")}
                  subtitle={t("profile.resetDemoHint")}
                  loading={resetting}
                  onPress={resetDemo}
                />
              ) : null}
              <IconRow
                divider
                icon="shield-lock-outline"
                tint={ZYNC.ghost}
                title={t("legal.privacy")}
                accessibilityRole="link"
                accessibilityLabel={t("legal.privacyPolicy")}
                chevron
                onPress={() => router.push("/privacy")}
              />
              <IconRow
                divider
                icon="file-document-outline"
                tint={ZYNC.ghost}
                title={t("legal.terms")}
                accessibilityRole="link"
                accessibilityLabel={t("legal.terms")}
                chevron
                onPress={() => router.push("/terms")}
              />
              <IconRow
                divider
                icon="logout"
                tint={ZYNC.ghost}
                title={t("profile.signOut")}
                onPress={() => void signOut()}
              />
              <IconRow
                divider
                icon="trash-can-outline"
                tint={ZYNC.ember}
                titleColor={ZYNC.ember}
                title={t("profile.deleteAccount")}
                onPress={() =>
                  confirmDestructive(
                    t("profile.deleteTitle"),
                    t("profile.deleteBody"),
                    t("common.delete"),
                    () => {
                      void deleteAccount().catch((err: unknown) =>
                        Alert.alert(
                          t("profile.deleteError"),
                          err instanceof Error ? err.message : t("common.tryAgain"),
                        ),
                      );
                    },
                  )
                }
              />
            </GlowCard>

            <Body style={{ marginTop: 18, paddingHorizontal: 4, fontSize: 12, lineHeight: 17, color: ZYNC.ghost }}>
              {trainingDisclaimer()}
            </Body>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
      <CreatorCodeSheet open={creatorOpen} onClose={() => setCreatorOpen(false)} />
    </Screen>
  );
}

function Chip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return <Pill label={label} selected={selected} onPress={onPress} accessibilityLabel={label} />;
}

function HeroStat({
  value,
  label,
  icon,
}: {
  value: string;
  label: string;
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
}) {
  const theme = useSplitTheme();
  return (
    <View style={{ flex: 1, minWidth: 0, alignItems: "center" }} accessible accessibilityLabel={`${label}: ${value}`}>
      <View className="flex-row items-center gap-1">
        <MaterialCommunityIcons name={icon} size={14} color={theme.hi} />
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={styles.heroStatValue}>
          {value}
        </Text>
      </View>
      <Text numberOfLines={1} style={styles.heroStatLabel}>{label}</Text>
    </View>
  );
}

function toggleEquipment(current: Equipment[], option: Equipment): Equipment[] {
  if (current.includes(option)) {
    if (current.length === 1) return current;
    return current.filter((item) => item !== option);
  }
  return [...current, option];
}

function sameList(a: readonly string[], b: readonly string[] | undefined): boolean {
  const right = b ?? [];
  if (a.length !== right.length) return false;
  const other = new Set(right);
  return a.every((item) => other.has(item));
}

const styles = StyleSheet.create({
  hero: {
    marginTop: 16,
    overflow: "hidden",
    borderRadius: UI.radius.hero,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    backgroundColor: "rgba(28,30,38,0.92)",
    padding: 18,
  },
  heroName: { fontSize: 24, lineHeight: 29, letterSpacing: -0.5 },
  heroEmail: { marginTop: 2, fontSize: 13, color: ZYNC.ghost },
  heroStats: {
    marginTop: 18,
    flexDirection: "row",
    alignItems: "center",
    borderRadius: UI.radius.row,
    backgroundColor: "rgba(6,7,12,0.45)",
    paddingVertical: 12,
    paddingHorizontal: 6,
  },
  heroDivider: { width: StyleSheet.hairlineWidth, alignSelf: "stretch", backgroundColor: UI.glassBorder },
  heroStatValue: { ...TYPE.clash, flexShrink: 1, fontSize: 16, color: ZYNC.ink },
  heroStatLabel: { ...TYPE.satoshi, marginTop: 3, fontSize: 11, color: ZYNC.ghost },
  identity: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    shadowColor: ZYNC.orange,
    shadowOpacity: 0.45,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 4 },
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.3)",
  },
  avatarLetter: {
    fontSize: 26,
    lineHeight: 30,
  },
  field: {
    borderRadius: UI.radius.row,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    backgroundColor: "rgba(28,30,38,0.92)",
    paddingHorizontal: 20,
    paddingVertical: 16,
  },
  premiumRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  listCard: {
    paddingVertical: 4,
    paddingHorizontal: 14,
  },
});
