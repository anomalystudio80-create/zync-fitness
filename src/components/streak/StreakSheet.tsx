import { MaterialCommunityIcons } from "@expo/vector-icons";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { Modal, Platform, StyleSheet, View } from "react-native";
import { Text } from "@/components/ui/ScaledText";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { LinearGradient } from "expo-linear-gradient";

import { PRIMARY_GRADIENT } from "@/components/ui/GradientButton";
import { SHEET_KICKER, SHEET_TITLE, SheetChrome } from "@/components/ui/SheetChrome";
import { ErrorState, Skeleton } from "@/components/ui/StateViews";
import { Body, Heading, Label } from "@/components/ui/Typography";
import {
  dayNumber,
  isFuture,
  streakGrid,
  sundayWeekdayLetters,
  today,
} from "@/lib/dates";
import { TYPE } from "@/lib/fonts";
import { indexByDate } from "@/lib/progress";
import { describeStreak } from "@/lib/streaks";
import { UI, ZYNC } from "@/lib/theme";
import { fetchWorkoutsInRange } from "@/services/database";
import type { UserProfile, WorkoutWithExercises } from "@/types/database";
import { t } from "@/i18n";

const WEEKDAYS = sundayWeekdayLetters();

export function StreakSheet({
  open,
  profile,
  userId,
  onClose,
}: {
  open: boolean;
  profile: UserProfile | null;
  userId: string | null;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const view = describeStreak(profile);
  const dates = useMemo(() => streakGrid(), []);
  const [workouts, setWorkouts] = useState<WorkoutWithExercises[]>([]);
  const [gridState, setGridState] = useState<"loading" | "ready" | "error">("loading");
  const byDate = useMemo(() => indexByDate(workouts), [workouts]);

  useEffect(() => {
    if (!open || !userId) {
      setWorkouts([]);
      setGridState("loading");
      return;
    }
    const from = dates[0]!;
    const to = dates[dates.length - 1]!;
    setGridState("loading");
    let live = true;
    void fetchWorkoutsInRange(userId, from, to).then(
      (rows) => {
        if (!live) return;
        setWorkouts(rows);
        setGridState("ready");
      },
      () => {
        if (live) setGridState("error");
      },
    );
    return () => {
      live = false;
    };
  }, [dates, open, userId]);

  const sheet = (
    <SheetChrome dismissLabel={t("streak.dismiss")} onDismiss={onClose} bottomInset={insets.bottom}>
        <View className="flex-row items-center gap-3">
          <View style={styles.flameGlow}>
            <LinearGradient colors={PRIMARY_GRADIENT} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.flame}>
              <MaterialCommunityIcons name="fire" size={26} color={ZYNC.ink} />
            </LinearGradient>
          </View>
          <View className="min-w-0 flex-1">
            <Text style={styles.kicker}>{t("streak.label")}</Text>
            <Heading style={styles.title} maxFontSizeMultiplier={1.2}>
              {t("streak.dayStreak", { count: view.count })}
            </Heading>
            <Body style={styles.hint}>{view.hint}</Body>
          </View>
        </View>

        {gridState === "error" ? (
          <ErrorState compact style={{ marginTop: 18 }} onRetry={() => {
            if (!userId) return;
            setGridState("loading");
            void fetchWorkoutsInRange(userId, dates[0]!, dates[dates.length - 1]!).then(
              (rows) => { setWorkouts(rows); setGridState("ready"); },
              () => setGridState("error"),
            );
          }} />
        ) : gridState === "loading" ? (
          <View style={{ marginTop: 18, gap: 10 }}>
            <View className="flex-row justify-between">
              {WEEKDAYS.map((letter, index) => (
                <Skeleton key={`${letter}-${index}`} height={12} width={28} radius={6} />
              ))}
            </View>
            <Skeleton height={160} radius={16} />
          </View>
        ) : (
        <View>
        <View className="mt-5 flex-row">
          {WEEKDAYS.map((letter, index) => (
            <View key={`${letter}-${index}`} style={styles.cell}>
              <Label style={styles.dow}>{letter}</Label>
            </View>
          ))}
        </View>

        <View className="flex-row flex-wrap">
          {dates.map((date) => {
            const workout = byDate.get(date) ?? null;
            const checkedIn = workout?.status === "Completed";
            const rest = checkedIn && workout?.type === "Active Recovery";
            const upcoming = isFuture(date);
            const isToday = date === today();
            const mark = rest ? ZYNC.steel : ZYNC.ember;

            return (
              <View key={date} style={styles.cell}>
                <View
                  style={[
                    styles.dayHit,
                    isToday && styles.dayToday,
                    checkedIn && { backgroundColor: `${mark}26` },
                  ]}
                >
                  {checkedIn ? (
                    <MaterialCommunityIcons
                      name="check"
                      size={14}
                      color={mark}
                    />
                  ) : (
                    <Text
                      style={[
                        styles.dayNumber,
                        upcoming && styles.dayMuted,
                      ]}
                    >
                      {dayNumber(date)}
                    </Text>
                  )}
                </View>
              </View>
            );
          })}
        </View>

        <View className="mt-4 flex-row gap-4">
          <LegendSwatch color={ZYNC.ember} label={t("streak.train")} />
          <LegendSwatch color={ZYNC.steel} label={t("streak.rest")} />
          <LegendSwatch color={ZYNC.orange} label={t("tabs.today")} />
        </View>
        </View>
        )}
    </SheetChrome>
  );

  if (Platform.OS === "web") {
    return open ? <WebPortal>{sheet}</WebPortal> : null;
  }

  return (
    <Modal
      visible={open}
      transparent
      animationType="slide"
      presentationStyle="overFullScreen"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      {sheet}
    </Modal>
  );
}

function LegendSwatch({ color, label }: { color: string; label: string }) {
  return (
    <View className="flex-row items-center gap-1.5">
      <View className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: color }} />
      <Label style={styles.legend}>{label}</Label>
    </View>
  );
}

function WebPortal({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState<Element | null>(null);

  useEffect(() => {
    setTarget(document.body);
  }, []);

  if (!target) return null;

  const { createPortal } = require("react-dom") as {
    createPortal: (node: ReactNode, container: Element) => ReactNode;
  };
  return createPortal(children, target) as ReactNode;
}

const styles = StyleSheet.create({
  flameGlow: {
    borderRadius: 22,
    shadowColor: ZYNC.orange,
    shadowOpacity: 0.5,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 4 },
  },
  flame: {
    height: 52,
    width: 52,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 22,
  },
  kicker: SHEET_KICKER,
  title: { ...SHEET_TITLE, marginTop: 2 },
  hint: { marginTop: 4, fontSize: 13, lineHeight: 18, color: ZYNC.ghost },
  cell: { width: "14.2857%", alignItems: "center", paddingVertical: 5 },
  dow: { fontSize: 10, letterSpacing: 0.6, color: UI.muted },
  dayHit: {
    height: 36,
    width: 36,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 999,
  },
  dayToday: { borderWidth: 1.5, borderColor: ZYNC.orange, backgroundColor: UI.orangeTint },
  dayNumber: { ...TYPE.satoshiBold, fontSize: 12, color: ZYNC.ink },
  dayMuted: { color: UI.muted, opacity: 0.7 },
  legend: { fontSize: 11, letterSpacing: 0.4, color: ZYNC.ghost },
});
