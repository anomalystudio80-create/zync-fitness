/**
 * Unauthenticated preview for custom-routines screenshots.
 * ?screen=split|list|editor|exercise|today|locked
 */
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ReadinessPill } from "@/components/today/ReadinessPill";
import { TodayHeader, TodayPickCard, WeekCard } from "@/components/today/TodayHero";
import { Text } from "@/components/ui/ScaledText";
import { GlowCard } from "@/components/ui/GlowCard";
import { GradientButton } from "@/components/ui/GradientButton";
import { Pill } from "@/components/ui/Pill";
import { PageHeader } from "@/components/ui/SectionHeading";
import { Body, Label } from "@/components/ui/Typography";
import { setLanguage, t } from "@/i18n";
import { TYPE } from "@/lib/fonts";
import { generateRoutineFromSplit, SPLIT_OPTIONS } from "@/lib/routines";
import { UI, ZYNC } from "@/lib/theme";
import type { WeekSummary } from "@/lib/weekProgress";

function param(value: string | string[] | undefined, fallback: string): string {
  if (Array.isArray(value)) return value[0] ?? fallback;
  return value ?? fallback;
}

const WEEK: WeekSummary = {
  done: 2,
  target: 4,
  doneBeforeToday: 2,
  completedToday: false,
  kcal: 840,
  activeMinutes: 95,
  days: Array.from({ length: 7 }, (_, index) => ({
    date: `2026-12-0${index + 1}`,
    done: index < 2,
    isToday: index === 1,
    future: index > 1,
  })),
};

export default function RoutinesPreviewScreen() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ screen?: string }>();
  const screen = param(params.screen, "split");
  const [ready, setReady] = useState(false);
  const sample = useMemo(
    () =>
      generateRoutineFromSplit({
        kind: "arnold",
        trainingDays: 3,
        sessionMinutes: 45,
        equipment: ["full_gym"],
        name: "Arnold de Ana",
      }),
    [],
  );

  useEffect(() => {
    void setLanguage("es").finally(() => setReady(true));
  }, []);

  if (!ready) return <View style={[styles.root, { paddingTop: insets.top }]} />;

  return (
    <View style={styles.root} testID="routines-preview">
      <View style={[styles.phone, { paddingTop: Math.max(insets.top, 12) }]}>
        <View style={styles.statusRow}>
          <Text style={styles.statusTime}>9:41</Text>
          <MaterialCommunityIcons name="battery" size={16} color={ZYNC.ink} />
        </View>
        <ScrollView contentContainerStyle={styles.pad}>
          {screen === "split" ? (
            <>
              <PageHeader title={t("routines.splitTitle")} subtitle={t("routines.splitSub")} />
              {SPLIT_OPTIONS.map((row, index) => (
                <View key={row.kind} style={[styles.option, index === 2 && styles.optionOn]}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.optionTitle}>{t(`routines.splits.${row.kind}`)}</Text>
                    <Body style={styles.optionHint}>{t(`routines.splits.${row.kind}Hint`)}</Body>
                  </View>
                  <MaterialCommunityIcons
                    name={index === 2 ? "check-circle" : "circle-outline"}
                    size={22}
                    color={index === 2 ? ZYNC.orange : ZYNC.ghost}
                  />
                </View>
              ))}
              <GradientButton label={t("routines.generateActivate")} style={{ marginTop: 18 }} onPress={() => {}} />
            </>
          ) : null}

          {screen === "list" ? (
            <>
              <PageHeader title={t("routines.listTitle")} />
              <GradientButton label={t("routines.pickSplit")} onPress={() => {}} />
              <GradientButton label={t("routines.createRoutine")} variant="glass" style={{ marginTop: 10 }} onPress={() => {}} />
              <GlowCard style={{ marginTop: 14 }} contentStyle={{ padding: 14 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.name}>{sample.name}</Text>
                    <Body style={styles.meta}>{t("routines.days", { count: sample.days.length })} · {t("routines.active")}</Body>
                  </View>
                  <Pill label={t("routines.active")} tone="orange" />
                </View>
              </GlowCard>
            </>
          ) : null}

          {screen === "editor" || screen === "exercise" ? (
            <>
              <PageHeader title={t("routines.editorTitle")} />
              <Text style={styles.name}>{sample.name}</Text>
              <View style={styles.dayTabs}>
                {sample.days.map((day, index) => (
                  <View key={day.id} style={[styles.dayTab, index === 0 && styles.dayTabOn]}>
                    <Text style={[styles.dayTabText, index === 0 && styles.dayTabTextOn]}>{day.name}</Text>
                  </View>
                ))}
              </View>
              <GlowCard style={{ marginTop: 14 }} contentStyle={{ padding: 14 }}>
                <Text style={styles.dayTitle}>{sample.days[0]!.name}</Text>
                {sample.days[0]!.exercises.map((exercise) => (
                  <View key={exercise.id} style={styles.exRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.exName}>{exercise.name}</Text>
                      <Body style={styles.meta}>
                        {exercise.sets} × {exercise.reps}
                      </Body>
                    </View>
                  </View>
                ))}
              </GlowCard>
              {screen === "exercise" ? (
                <View style={styles.sheet} testID="exercise-sheet-preview">
                  <Text style={styles.dayTitle}>{t("routines.library")}</Text>
                  <Body style={styles.meta}>Incline Dumbbell Press · chest · shoulders</Body>
                  <Label style={{ marginTop: 12 }}>{t("routines.sets")}</Label>
                  <Text style={styles.fakeInput}>3</Text>
                  <Label style={{ marginTop: 10 }}>{t("routines.reps")}</Label>
                  <Text style={styles.fakeInput}>8-12</Text>
                  <GradientButton label={t("routines.saveExercise")} style={{ marginTop: 14 }} onPress={() => {}} />
                </View>
              ) : (
                <GradientButton label={t("routines.addExercise")} style={{ marginTop: 14 }} onPress={() => {}} />
              )}
            </>
          ) : null}

          {screen === "today" ? (
            <>
              <TodayHeader
                greeting="Buenas tardes"
                title="¿Listo, Ana?"
                streak={4}
                checkedIn={false}
                celebrate={false}
                celebrated={false}
                onStreakPress={() => {}}
              />
              <WeekCard summary={WEEK} celebrate={false} />
              <TodayPickCard
                name={sample.days[0]!.name}
                meta="45 min · 220 kcal"
                coachLabel={t("todayHero.talkCoach")}
                onCoach={() => {}}
                primaryLabel={t("todayHero.startWorkout")}
                onPrimary={() => {}}
                readiness={<ReadinessPill score={92} kind="clear" variant="onOrange" onPress={() => {}} />}
              />
              <Body style={[styles.meta, { marginTop: 10 }]}>Rutina activa: {sample.name}</Body>
            </>
          ) : null}

          {screen === "locked" ? (
            <>
              <PageHeader title={t("routines.section")} />
              <GlowCard contentStyle={{ paddingVertical: 4 }}>
                <Pressable style={styles.lockRow}>
                  <MaterialCommunityIcons name="lock-outline" size={22} color={ZYNC.orange} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.optionTitle}>{t("routines.pickSplit")}</Text>
                    <Body style={styles.optionHint}>{t("routines.pickSplitHint")}</Body>
                  </View>
                  <Pill label={t("routines.locked")} tone="orange" />
                </Pressable>
                <Pressable style={[styles.lockRow, styles.lockDivider]}>
                  <MaterialCommunityIcons name="lock-outline" size={22} color={ZYNC.orange} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.optionTitle}>{t("routines.createRoutine")}</Text>
                    <Body style={styles.optionHint}>{t("routines.createRoutineHint")}</Body>
                  </View>
                  <Pill label={t("routines.locked")} tone="orange" />
                </Pressable>
              </GlowCard>
              <View style={styles.paywallCard}>
                <Text style={styles.dayTitle}>{t("paywall.customRoutineTitle")}</Text>
                <Body style={[styles.meta, { marginTop: 8 }]}>{t("paywall.customRoutineAccent")}</Body>
                <Body style={[styles.meta, { marginTop: 6 }]}>{t("paywall.customRoutineSubhead")}</Body>
                <GradientButton label={t("paywall.upgrade")} style={{ marginTop: 16 }} onPress={() => {}} />
              </View>
            </>
          ) : null}
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: ZYNC.obsidian },
  phone: { flex: 1, backgroundColor: ZYNC.obsidian },
  statusRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 22,
    marginBottom: 4,
  },
  statusTime: { ...TYPE.satoshiBold, fontSize: 14, color: ZYNC.ink },
  pad: { paddingHorizontal: 20, paddingBottom: 28 },
  option: {
    marginTop: 10,
    borderRadius: UI.radius.row,
    borderWidth: 1,
    borderColor: UI.cardBorder,
    backgroundColor: ZYNC.surface,
    paddingHorizontal: 14,
    paddingVertical: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  optionOn: { borderColor: UI.orangeLine, backgroundColor: UI.orangeTint },
  optionTitle: { ...TYPE.satoshiBold, fontSize: 16, color: ZYNC.ink },
  optionHint: { marginTop: 4, fontSize: 13, color: ZYNC.ghost },
  name: { ...TYPE.clash, fontSize: 22, color: ZYNC.ink, marginTop: 8 },
  meta: { marginTop: 4, fontSize: 13, color: ZYNC.ghost },
  dayTabs: { marginTop: 14, flexDirection: "row", flexWrap: "wrap", gap: 8 },
  dayTab: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: UI.cardBorder,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: ZYNC.surface,
  },
  dayTabOn: { borderColor: ZYNC.orange, backgroundColor: UI.orangeTint },
  dayTabText: { ...TYPE.satoshiBold, fontSize: 13, color: ZYNC.ghost },
  dayTabTextOn: { color: ZYNC.ink },
  dayTitle: { ...TYPE.clash, fontSize: 22, color: ZYNC.ink },
  exRow: {
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: UI.cardBorder,
  },
  exName: { ...TYPE.satoshiBold, fontSize: 15, color: ZYNC.ink },
  sheet: {
    marginTop: 16,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: UI.orangeLine,
    backgroundColor: ZYNC.surface,
    padding: 16,
  },
  fakeInput: {
    ...TYPE.satoshi,
    marginTop: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: UI.cardBorder,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: ZYNC.ink,
  },
  lockRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 14 },
  lockDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: UI.cardBorder },
  paywallCard: {
    marginTop: 18,
    borderRadius: UI.radius.card,
    borderWidth: 1,
    borderColor: UI.orangeLine,
    backgroundColor: UI.orangeTint,
    padding: 18,
  },
});
