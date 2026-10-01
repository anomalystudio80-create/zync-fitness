import { MaterialCommunityIcons } from "@expo/vector-icons";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { Modal, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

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
import { ZYNC } from "@/lib/theme";
import { fetchWorkoutsInRange } from "@/services/database";
import type { UserProfile, WorkoutWithExercises } from "@/types/database";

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
  const byDate = useMemo(() => indexByDate(workouts), [workouts]);

  useEffect(() => {
    if (!open || !userId) {
      setWorkouts([]);
      return;
    }
    const from = dates[0]!;
    const to = dates[dates.length - 1]!;
    void fetchWorkoutsInRange(userId, from, to).then(setWorkouts);
  }, [dates, open, userId]);

  const tint =
    view.status === "checked-in"
      ? ZYNC.orange
      : view.status === "due"
        ? ZYNC.ember
        : ZYNC.ghost;

  const sheet = (
    <Pressable
      accessibilityLabel="Dismiss streak calendar"
      onPress={onClose}
      style={styles.overlay}
    >
      <Pressable
        onPress={(event) => event.stopPropagation()}
        className="rounded-t-3xl border-t border-line bg-obsidian px-5 pt-4"
        style={{ paddingBottom: Math.max(insets.bottom, 16) + 8 }}
      >
        <View className="mb-4 items-center">
          <View className="h-1 w-10 rounded-full bg-line" />
        </View>

        <View className="flex-row items-center gap-3">
          <View style={[styles.flame, { backgroundColor: `${tint}26` }]}>
            <MaterialCommunityIcons name="fire" size={22} color={tint} />
          </View>
          <View className="min-w-0 flex-1">
            <Label style={styles.kicker}>Streak</Label>
            <Heading style={styles.title}>{view.count} day streak</Heading>
            <Body style={styles.hint}>{view.hint}</Body>
          </View>
        </View>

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
          <LegendSwatch color={ZYNC.ember} label="Train" />
          <LegendSwatch color={ZYNC.steel} label="Rest" />
          <LegendSwatch color={ZYNC.orange} label="Today" />
        </View>
      </Pressable>
    </Pressable>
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
  overlay: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(18,19,26,0.88)",
    ...(Platform.OS === "web"
      ? {
          position: "fixed" as const,
          top: 0,
          right: 0,
          bottom: 0,
          left: 0,
          zIndex: 1000,
        }
      : null),
  },
  flame: {
    height: 44,
    width: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 16,
  },
  kicker: {
    fontSize: 10,
    letterSpacing: 1.4,
  },
  title: {
    marginTop: 2,
    fontSize: 22,
  },
  hint: {
    marginTop: 2,
    fontSize: 12,
    color: ZYNC.ghost,
  },
  cell: {
    width: "14.2857%",
    alignItems: "center",
    paddingVertical: 4,
  },
  dow: {
    fontSize: 9,
    letterSpacing: 1,
  },
  dayHit: {
    height: 32,
    width: 32,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 999,
  },
  dayToday: {
    borderWidth: 1,
    borderColor: ZYNC.orange,
  },
  dayNumber: {
    ...TYPE.satoshiBold,
    fontSize: 11,
    color: ZYNC.ink,
  },
  dayMuted: {
    color: ZYNC.ghost,
    opacity: 0.45,
  },
  legend: {
    fontSize: 10,
    letterSpacing: 1,
  },
});
