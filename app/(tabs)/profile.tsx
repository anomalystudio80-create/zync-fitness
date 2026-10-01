import { router } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { Button } from "@/components/ui/Button";
import { MetricField } from "@/components/ui/MetricField";
import { ObjectiveOption } from "@/components/ui/ObjectiveOption";
import { Screen } from "@/components/ui/Screen";
import { Body, Heading, Label } from "@/components/ui/Typography";
import { useTodayBoard } from "@/hooks/TodayBoardProvider";
import { useAuth } from "@/hooks/useAuth";
import { useUserProfile } from "@/hooks/UserProfileProvider";
import { TRAINING_DISCLAIMER } from "@/content/legal";
import { confirmDestructive } from "@/lib/confirm";
import { objectiveToPrimaryGoal, sexLabel } from "@/lib/bioProfile";
import { FONTS, TYPE } from "@/lib/fonts";
import { inProfileRange, PROFILE_LIMITS } from "@/lib/profileLimits";
import {
  DEFAULT_EQUIPMENT,
  DEFAULT_EXPERIENCE,
  DEFAULT_SESSION_MINUTES,
  EQUIPMENT_LABELS,
  EXPERIENCE_LABELS,
} from "@/lib/profilePrefs";
import { ZYNC } from "@/lib/theme";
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

export default function ProfileScreen() {
  const { session, profile, refreshProfile, signOut, isMock, replayOnboarding } =
    useAuth();
  const { resetDemo: resetBoard } = useTodayBoard();
  const { saveBioProfile, protocolStatus, protocolError } = useUserProfile();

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
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [replaying, setReplaying] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!session) return;
    void readLocalPrefs(session.userId).then((prefs) => {
      setUnit(prefs.weightUnit);
    });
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

  const metricsValid = useMemo(
    () =>
      inProfileRange(age, PROFILE_LIMITS.age) &&
      inProfileRange(weight, PROFILE_LIMITS.weight) &&
      inProfileRange(height, PROFILE_LIMITS.height) &&
      equipment.length > 0,
    [age, equipment.length, height, weight],
  );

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
    if (!session || !metricsValid || !dirty) return;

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
          : "Could not save your profile.",
      );
    } finally {
      setSaving(false);
    }
  };

  const resetDemo = () => {
    confirmDestructive(
      "Reset demo data",
      "Restore the seeded profile, fatigue heatmap, queued today session, and workout history. This only affects the offline demo.",
      "Reset",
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
                : "Could not reset the demo.",
            );
          } finally {
            setResetting(false);
          }
        })();
      },
    );
  };

  return (
    <Screen edges={{ bottom: false }}>
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          className="flex-1"
          contentContainerStyle={{ paddingBottom: 28 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View className="px-5 pt-1">
            <Label style={{ fontSize: 11, letterSpacing: 1.6 }}>Profile</Label>
            <Heading style={{ fontSize: 22, letterSpacing: 0.3 }}>You</Heading>
            {session?.email ? (
              <Body style={{ marginTop: 4, fontSize: 13, color: ZYNC.ghost }}>
                {session.email}
              </Body>
            ) : null}

            <Label style={{ marginBottom: 12, marginTop: 24, fontSize: 11, letterSpacing: 1.4 }}>
              Name
            </Label>
            <View className="rounded-2xl border border-line bg-surface px-5 py-4">
              <TextInput
                value={name}
                onChangeText={(value) => {
                  setName(value);
                  setSaved(false);
                }}
                placeholder="What should the coach call you?"
                placeholderTextColor={ZYNC.ghost}
                selectionColor={ZYNC.orange}
                autoCapitalize="words"
                autoCorrect={false}
                accessibilityLabel="Display name"
                style={[TYPE.satoshiBold, { outlineStyle: "none", fontSize: 18, color: ZYNC.ink } as never]}
              />
            </View>

            <Text style={styles.sexHeading}>Biological sex</Text>
            <View className="rounded-2xl border border-line bg-surface px-5 py-4">
              <Text
                style={[
                  TYPE.satoshiBold,
                  { fontSize: 18, color: ZYNC.ink },
                ]}
              >
                {profile?.biological_sex
                  ? sexLabel(profile.biological_sex)
                  : "Set when you create your account"}
              </Text>
            </View>

            <Label style={{ marginBottom: 8, marginTop: 24, fontSize: 11, letterSpacing: 1.4 }}>
              Goal
            </Label>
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

            <Label style={{ marginBottom: 12, marginTop: 24, fontSize: 11, letterSpacing: 1.4 }}>
              Experience
            </Label>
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

            <Label style={{ marginBottom: 12, marginTop: 24, fontSize: 11, letterSpacing: 1.4 }}>
              Equipment
            </Label>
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

            <Label style={{ marginBottom: 12, marginTop: 24, fontSize: 11, letterSpacing: 1.4 }}>
              Session length
            </Label>
            <View className="flex-row flex-wrap gap-2">
              {SESSION_MINUTES.map((option) => (
                <Chip
                  key={option}
                  label={`${option} min`}
                  selected={minutes === option}
                  onPress={() => {
                    setMinutes(option);
                    setSaved(false);
                  }}
                />
              ))}
            </View>

            <Label style={{ marginBottom: 12, marginTop: 24, fontSize: 11, letterSpacing: 1.4 }}>
              Metrics
            </Label>
            <View className="mb-3 flex-row gap-2">
              {(["kg", "lbs"] as const).map((option) => (
                <Chip
                  key={option}
                  label={option.toUpperCase()}
                  selected={unit === option}
                  onPress={() => {
                    setUnit(option);
                    if (session) {
                      void writeLocalPrefs(session.userId, { weightUnit: option });
                    }
                  }}
                />
              ))}
            </View>
            <View className="gap-4">
              <MetricField
                label="Age"
                unit="years"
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
                label="Weight"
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
                label="Height"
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

            {error || protocolError ? (
              <Text style={[TYPE.satoshi, { marginTop: 16, fontSize: 14, color: ZYNC.ember }]}>
                {error ?? protocolError}
              </Text>
            ) : null}

            <Button
              label={saved && !dirty ? "Saved" : "Save changes"}
              className="mt-5"
              onPress={() => void save()}
              disabled={!dirty || !metricsValid}
              loading={saving || protocolStatus === "loading"}
            />

            <View className="mt-6">
              <Button
                label="Replay onboarding"
                variant="secondary"
                onPress={() => {
                  setReplaying(true);
                  void replayOnboarding().finally(() => setReplaying(false));
                }}
                loading={replaying}
              />
              <Body style={{ marginTop: 8, paddingHorizontal: 4, fontSize: 12, color: ZYNC.ghost }}>
                Shows the welcome flow again. Your workouts and heatmap stay put.
              </Body>
            </View>

            {isMock ? (
              <View className="mt-6">
                <Button
                  label="Reset demo data"
                  variant="secondary"
                  onPress={resetDemo}
                  loading={resetting}
                />
                <Body style={{ marginTop: 8, paddingHorizontal: 4, fontSize: 12, color: ZYNC.ghost }}>
                  Restores the seeded heatmap, streak, and workout history.
                </Body>
              </View>
            ) : null}

            <View className="mt-8">
              <Body style={{ fontSize: 13, lineHeight: 18, color: ZYNC.ghost }}>
                {TRAINING_DISCLAIMER}
              </Body>
              <View className="mt-3 flex-row gap-4">
                <Pressable
                  accessibilityRole="link"
                  accessibilityLabel="Privacy policy"
                  onPress={() => router.push("/privacy")}
                  className="py-2 active:opacity-70"
                >
                  <Text style={styles.legalLink}>Privacy</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="link"
                  accessibilityLabel="Terms"
                  onPress={() => router.push("/terms")}
                  className="py-2 active:opacity-70"
                >
                  <Text style={styles.legalLink}>Terms</Text>
                </Pressable>
              </View>
              <Button
                label="Sign out"
                variant="ghost"
                onPress={() => void signOut()}
                className="mt-4"
              />
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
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
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      className={`rounded-full border px-3.5 py-2 ${
        selected
          ? "border-orange/60 bg-orange/15"
          : "border-line bg-surface"
      }`}
    >
      <Text
        style={[
          TYPE.satoshiBold,
          {
            fontSize: 12,
            letterSpacing: 0.8,
            textTransform: "uppercase",
            color: selected ? ZYNC.orange : ZYNC.ghost,
          },
        ]}
      >
        {label}
      </Text>
    </Pressable>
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
  legalLink: {
    fontFamily: FONTS.satoshiBold,
    fontSize: 15,
    color: ZYNC.steel,
    fontWeight: "700",
  },
  sexHeading: {
    marginTop: 24,
    marginBottom: 10,
    fontFamily: FONTS.clashBold,
    fontSize: 11,
    letterSpacing: 1.4,
    textTransform: "uppercase",
    color: ZYNC.ghost,
    fontWeight: "700",
  },
});
