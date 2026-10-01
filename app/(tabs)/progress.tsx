import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { MonthCalendar, statusMark } from "@/components/progress/MonthCalendar";
import { Screen } from "@/components/ui/Screen";
import { SurfaceCard } from "@/components/ui/SurfaceCard";
import { Body, Heading, Label } from "@/components/ui/Typography";
import { useAuth } from "@/hooks/useAuth";
import { useTodayBoard } from "@/hooks/TodayBoardProvider";
import { useUserProfile } from "@/hooks/UserProfileProvider";
import {
  dayNumber,
  formatSessionDate,
  isPlanableDate,
  isSameMonth,
  monthGrid,
  recentDates,
  startOfMonth,
  today,
  weekdayLetter,
} from "@/lib/dates";
import { formatExerciseVolume } from "@/lib/exerciseLog";
import { FATIGUE } from "@/lib/fatigue";
import { TYPE } from "@/lib/fonts";
import { formatLoadKg, indexByDate, volumeByMuscle } from "@/lib/progress";
import {
  matchingProtocolDay,
  protocolDayMuscles,
  retargetProtocolDraft,
} from "@/lib/protocolSession";
import { describeStreak } from "@/lib/streaks";
import { ZYNC } from "@/lib/theme";
import type { ProtocolDay, TrainingProtocol } from "@/services/aiCoach";
import { createWorkout, fetchWorkoutsInRange } from "@/services/database";
import type { DateString, WorkoutWithExercises } from "@/types/database";

const CALENDAR_DAYS = 7;

export default function ProgressScreen() {
  const { session, profile } = useAuth();
  const { refreshBoard, snapshot } = useTodayBoard();
  const { protocol } = useUserProfile();
  const [expanded, setExpanded] = useState(false);
  const [cursor, setCursor] = useState(() => startOfMonth(today()));
  const [selected, setSelected] = useState<DateString | null>(null);
  const [weekWorkouts, setWeekWorkouts] = useState<WorkoutWithExercises[]>([]);
  const [monthWorkouts, setMonthWorkouts] = useState<WorkoutWithExercises[]>([]);
  const [planning, setPlanning] = useState(false);

  const loadHistory = useCallback(async () => {
    if (!session) {
      setWeekWorkouts([]);
      setMonthWorkouts([]);
      return;
    }
    const week = recentDates(CALENDAR_DAYS);
    const grid = monthGrid(cursor);
    const [weekRows, monthRows] = await Promise.all([
      fetchWorkoutsInRange(session.userId, week[0]!, week[week.length - 1]!),
      fetchWorkoutsInRange(session.userId, grid[0]!, grid[grid.length - 1]!),
    ]);
    setWeekWorkouts(weekRows);
    setMonthWorkouts(monthRows);
  }, [cursor, session]);

  useFocusEffect(
    useCallback(() => {
      void refreshBoard();
      void loadHistory();
    }, [loadHistory, refreshBoard]),
  );

  const weekDates = useMemo(() => recentDates(CALENDAR_DAYS), []);
  const weekByDate = useMemo(() => indexByDate(weekWorkouts), [weekWorkouts]);
  const monthByDate = useMemo(() => indexByDate(monthWorkouts), [monthWorkouts]);

  const scoped = useMemo(() => {
    if (expanded) {
      return monthWorkouts.filter(
        (workout) =>
          workout.status === "Completed" && isSameMonth(workout.date, cursor),
      );
    }
    const week = new Set(weekDates);
    return weekWorkouts.filter(
      (workout) => workout.status === "Completed" && week.has(workout.date),
    );
  }, [cursor, expanded, monthWorkouts, weekDates, weekWorkouts]);

  const selectedWorkout = selected ? (monthByDate.get(selected) ?? null) : null;
  const canPlanSelected =
    Boolean(selected) &&
    isPlanableDate(selected!) &&
    selectedWorkout?.status !== "Completed";
  const restDays = scoped.filter((workout) => workout.type === "Active Recovery").length;
  const trainingDays = scoped.length - restDays;
  const volume = useMemo(() => volumeByMuscle(scoped).slice(0, 6), [scoped]);
  const maxVolume = volume[0]?.sets ?? 0;
  const streak = describeStreak(profile);

  const sessionList = expanded
    ? selected
      ? selectedWorkout
        ? [selectedWorkout]
        : []
      : scoped
    : scoped;

  const planSession = async (day: ProtocolDay) => {
    if (!session || !selected || planning) return;
    setPlanning(true);
    try {
      const avoid =
        snapshot?.states
          .filter((state) => state.fatigue_level > FATIGUE.AI_AVOID)
          .map((state) => state.muscle_group) ?? [];
      await createWorkout(
        session.userId,
        retargetProtocolDraft(day, [], avoid, selected),
      );
      await loadHistory();
      if (selected === today()) await refreshBoard();
    } finally {
      setPlanning(false);
    }
  };

  return (
    <Screen edges={{ bottom: false }}>
      <ScrollView
        className="flex-1 bg-obsidian"
        contentContainerStyle={{ paddingBottom: 28 }}
        showsVerticalScrollIndicator={false}
      >
        <View className="px-5 pt-1">
          <Label style={styles.kicker}>Progress</Label>
          <Heading style={styles.title}>History</Heading>

          <View className="mt-3 flex-row gap-2">
            <StatChip
              label="Streak"
              value={`${streak.count}`}
              hint={streak.badge}
              tint={ZYNC.orange}
            />
            <StatChip
              label="Trained"
              value={`${trainingDays}`}
              hint={expanded ? "this month" : "this week"}
              tint={ZYNC.ember}
            />
            <StatChip
              label="Rest"
              value={`${restDays}`}
              hint="check-ins"
              tint={ZYNC.steel}
            />
          </View>
        </View>

        <View className="mt-4 px-5">
          <SurfaceCard className="px-3.5 py-4">
            {expanded ? (
              <MonthCalendar
                cursor={cursor}
                selected={selected}
                byDate={monthByDate}
                onCursor={(next) => {
                  setCursor(next);
                  setSelected(null);
                }}
                onSelect={(date) =>
                  setSelected((current) => (current === date ? null : date))
                }
                onCollapse={() => {
                  setExpanded(false);
                  setSelected(null);
                  setCursor(startOfMonth(today()));
                }}
              />
            ) : (
              <View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Open month calendar"
                  onPress={() => setExpanded(true)}
                  className="flex-row items-center justify-between"
                >
                  <Label style={styles.section}>Last {CALENDAR_DAYS} days</Label>
                  <View className="flex-row items-center gap-1">
                    <MaterialCommunityIcons
                      name="calendar-month-outline"
                      size={14}
                      color={ZYNC.ghost}
                    />
                    <Body style={{ fontSize: 12, color: ZYNC.ghost }}>Month</Body>
                  </View>
                </Pressable>
                <View className="mt-3 flex-row justify-between">
                  {weekDates.map((date) => (
                    <DayCell
                      key={date}
                      date={date}
                      workout={weekByDate.get(date) ?? null}
                      onPress={() => {
                        setCursor(startOfMonth(date));
                        setSelected(date);
                        setExpanded(true);
                      }}
                    />
                  ))}
                </View>
              </View>
            )}
            <View className="mt-3 flex-row gap-4">
              <LegendSwatch color={ZYNC.ember} label="Train" />
              <LegendSwatch color={ZYNC.steel} label="Rest" />
              <LegendSwatch color="rgba(255,92,0,0.45)" label="Pending" />
              <LegendSwatch color={ZYNC.line} label="Open" />
            </View>
          </SurfaceCard>
        </View>

        <View className="mt-3 px-5">
          <SurfaceCard className="px-4 py-4">
            <Label style={styles.section}>Volume by muscle</Label>
            {volume.length === 0 ? (
              <Body style={styles.empty}>Log a session and the sets land here.</Body>
            ) : (
              <View className="mt-3 gap-2.5">
                {volume.map((entry) => (
                  <VolumeRow
                    key={entry.muscle}
                    label={entry.label}
                    sets={entry.sets}
                    loadKg={entry.loadKg}
                    max={maxVolume}
                  />
                ))}
              </View>
            )}
          </SurfaceCard>
        </View>

        <View className="mt-3 px-5">
          <Label style={[styles.section, { marginBottom: 8 }]}>
            {expanded && selected ? formatSessionDate(selected) : "Sessions"}
          </Label>
          {expanded && selected && canPlanSelected ? (
            <View className="gap-2">
              {selectedWorkout ? <SessionRow workout={selectedWorkout} /> : null}
              <PlanSessionCard
                protocol={protocol}
                planned={selectedWorkout}
                planning={planning}
                onPlan={planSession}
              />
            </View>
          ) : sessionList.length === 0 ? (
            <SurfaceCard className="items-center px-6 py-8">
              <MaterialCommunityIcons
                name="calendar-blank-outline"
                size={22}
                color={ZYNC.ghost}
              />
              <Heading style={styles.emptyTitle}>
                {expanded && selected ? "No check-in" : "No sessions yet"}
              </Heading>
              <Body style={styles.empty}>
                {expanded && selected
                  ? "Nothing logged this day — rest still counts when you check in."
                  : "Check in with your coach. Rest days count too."}
              </Body>
            </SurfaceCard>
          ) : (
            <View className="gap-2">
              {sessionList.map((workout) => (
                <SessionRow key={workout.id} workout={workout} />
              ))}
            </View>
          )}
        </View>
      </ScrollView>
    </Screen>
  );
}

function PlanSessionCard({
  protocol,
  planned,
  planning,
  onPlan,
}: {
  protocol: TrainingProtocol | null;
  planned: WorkoutWithExercises | null;
  planning: boolean;
  onPlan: (day: ProtocolDay) => void;
}) {
  const match = planned && protocol ? matchingProtocolDay(planned, protocol) : null;

  return (
    <SurfaceCard className="px-4 py-4">
      <Label style={styles.section}>
        {planned ? "Swap protocol day" : "Plan a session"}
      </Label>
      {!protocol ? (
        <Body style={[styles.empty, { textAlign: "left" }]}>
          Finish onboarding so protocol days can land on this date.
        </Body>
      ) : (
        <>
          <Body style={{ marginTop: 6, fontSize: 13, color: ZYNC.ghost }}>
            {planned
              ? "Replace the planned lifts with another split day."
              : "Lock a protocol day onto this date. Today still follows the active split until you change it."}
          </Body>
          <View className="mt-3 gap-2">
            {protocol.split.map((day) => {
              const active = match?.day === day.day;
              return (
                <Pressable
                  key={day.day}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: planning, selected: active }}
                  disabled={planning}
                  onPress={() => onPlan(day)}
                  className="flex-row items-center gap-2.5 rounded-2xl border px-3 py-2.5 active:opacity-80"
                  style={{
                    borderColor: active ? "rgba(255,92,0,0.55)" : ZYNC.line,
                    backgroundColor: ZYNC.obsidian,
                    opacity: planning ? 0.45 : 1,
                  }}
                >
                  <View
                    style={{
                      borderRadius: 999,
                      paddingHorizontal: 8,
                      paddingVertical: 4,
                      backgroundColor: active ? ZYNC.orange : "rgba(143,155,179,0.12)",
                    }}
                  >
                    <Text
                      style={{
                        ...TYPE.satoshiBold,
                        fontSize: 9,
                        letterSpacing: 0.6,
                        textTransform: "uppercase",
                        color: active ? ZYNC.ink : ZYNC.ghost,
                      }}
                    >
                      Day {day.day}
                    </Text>
                  </View>
                  <View className="min-w-0 flex-1">
                    <Body numberOfLines={1} style={{ fontSize: 13 }}>
                      {day.title}
                    </Body>
                    <Body numberOfLines={1} style={{ fontSize: 11, color: ZYNC.ghost }}>
                      {protocolDayMuscles(day)}
                    </Body>
                  </View>
                  <Body style={{ fontSize: 11, color: active ? ZYNC.orange : ZYNC.ghost }}>
                    {active ? "Planned" : "Plan"}
                  </Body>
                </Pressable>
              );
            })}
          </View>
        </>
      )}
    </SurfaceCard>
  );
}

function StatChip({
  label,
  value,
  hint,
  tint,
}: {
  label: string;
  value: string;
  hint: string;
  tint: string;
}) {
  return (
    <View style={styles.stat}>
      <Label style={styles.statLabel}>{label}</Label>
      <Heading style={styles.statValue}>{value}</Heading>
      <Text style={[styles.statHint, { color: tint }]}>{hint}</Text>
    </View>
  );
}

function DayCell({
  date,
  workout,
  onPress,
}: {
  date: DateString;
  workout: WorkoutWithExercises | null;
  onPress: () => void;
}) {
  const isToday = date === today();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={date}
      onPress={onPress}
      className="items-center gap-1"
    >
      <Label style={styles.dayLetter}>{weekdayLetter(date)}</Label>
      <View
        style={{
          height: 28,
          width: 28,
          alignItems: "center",
          justifyContent: "center",
          borderRadius: 999,
          backgroundColor: isToday ? "rgba(255,92,0,0.12)" : "transparent",
          borderWidth: isToday ? 1 : 0,
          borderColor: ZYNC.orange,
        }}
      >
        <Text style={styles.dayNumber}>{dayNumber(date)}</Text>
      </View>
      <View
        className="h-1.5 w-1.5 rounded-full"
        style={{ backgroundColor: statusMark(workout) }}
      />
    </Pressable>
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

function VolumeRow({
  label,
  sets,
  loadKg,
  max,
}: {
  label: string;
  sets: number;
  loadKg: number;
  max: number;
}) {
  const pct = max > 0 ? Math.max(8, (sets / max) * 100) : 8;
  const load = formatLoadKg(loadKg);
  return (
    <View>
      <View className="flex-row items-baseline justify-between">
        <Body style={{ fontSize: 13 }}>{label}</Body>
        <Body style={{ fontSize: 11, color: ZYNC.ghost }}>
          {sets} sets{load ? ` · ${load}` : ""}
        </Body>
      </View>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${pct}%` }]} />
      </View>
    </View>
  );
}

function SessionRow({ workout }: { workout: WorkoutWithExercises }) {
  const rest = workout.type === "Active Recovery";
  const pending = workout.status === "Pending";
  const lines = workout.exercises.slice(0, 4);

  return (
    <SurfaceCard className="px-3.5 py-3">
      <View className="flex-row items-start gap-3">
        <View style={styles.sessionIcon}>
          <MaterialCommunityIcons
            name={rest ? "spa-outline" : pending ? "calendar-month-outline" : "dumbbell"}
            size={16}
            color={rest ? ZYNC.steel : pending ? ZYNC.orange : ZYNC.ember}
          />
        </View>
        <View className="min-w-0 flex-1">
          <Body style={{ fontSize: 11, color: ZYNC.ghost }}>
            {formatSessionDate(workout.date)}
          </Body>
          <Heading style={{ fontSize: 14, marginTop: 2 }}>
            {rest ? "Active recovery" : pending ? "Planned workout" : "Workout"}
          </Heading>
          {lines.map((exercise) => (
            <View
              key={exercise.id}
              className="mt-0.5 flex-row items-baseline justify-between gap-2"
            >
              <Body numberOfLines={1} style={{ flex: 1, fontSize: 12, color: ZYNC.ghost }}>
                {exercise.exercise_name}
              </Body>
              <Body style={{ fontSize: 11, color: ZYNC.ghost }}>
                {formatExerciseVolume(exercise)}
              </Body>
            </View>
          ))}
        </View>
      </View>
    </SurfaceCard>
  );
}

const styles = StyleSheet.create({
  kicker: {
    fontSize: 11,
    letterSpacing: 1.6,
  },
  title: {
    fontSize: 22,
    letterSpacing: 0.3,
  },
  section: {
    fontSize: 11,
    letterSpacing: 1.4,
  },
  empty: {
    marginTop: 8,
    fontSize: 13,
    lineHeight: 20,
    color: ZYNC.ghost,
    textAlign: "center",
  },
  emptyTitle: {
    marginTop: 12,
    fontSize: 14,
  },
  stat: {
    height: 64,
    flex: 1,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: ZYNC.line,
    backgroundColor: ZYNC.surface,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  statLabel: {
    fontSize: 10,
    letterSpacing: 1,
  },
  statValue: {
    marginTop: 2,
    fontSize: 18,
  },
  statHint: {
    ...TYPE.satoshi,
    fontSize: 10,
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
  dayLetter: {
    fontSize: 9,
    letterSpacing: 1,
  },
  dayNumber: {
    ...TYPE.satoshiBold,
    fontSize: 11,
    color: ZYNC.ink,
  },
  legend: {
    fontSize: 10,
    letterSpacing: 1,
  },
  track: {
    marginTop: 4,
    height: 6,
    overflow: "hidden",
    borderRadius: 999,
    backgroundColor: ZYNC.line,
  },
  fill: {
    height: "100%",
    borderRadius: 999,
    backgroundColor: ZYNC.ember,
  },
  sessionIcon: {
    marginTop: 2,
    height: 32,
    width: 32,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: ZYNC.line,
    backgroundColor: ZYNC.obsidian,
  },
});
