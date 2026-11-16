import { MaterialCommunityIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect } from "expo-router";
import { type ComponentProps, useCallback, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { MonthCalendar, statusMark } from "@/components/progress/MonthCalendar";
import { Screen } from "@/components/ui/Screen";
import { GlowCard } from "@/components/ui/GlowCard";
import { PRIMARY_GRADIENT } from "@/components/ui/GradientButton";
import { IconTile } from "@/components/ui/IconRow";
import { PageHeader, SectionHeading } from "@/components/ui/SectionHeading";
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
import { recapWeek } from "@/lib/sessionRecap";
import {
  activeProtocolDay,
  matchingProtocolDay,
  protocolDayMuscles,
  retargetProtocolDraft,
} from "@/lib/protocolSession";
import { describeStreak } from "@/lib/streaks";
import { ZYNC } from "@/lib/theme";
import type { ProtocolDay, TrainingProtocol } from "@/services/aiCoach";
import { createWorkout, fetchWorkoutsInRange } from "@/services/database";
import type { DateString, WorkoutWithExercises } from "@/types/database";
import { t, useI18n } from "@/i18n";

const CALENDAR_DAYS = 7;

export default function ProgressScreen() {
  useI18n();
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
  const weekRecap = useMemo(() => {
    const next = protocol ? activeProtocolDay(protocol, weekWorkouts) : null;
    return recapWeek({
      onDate: today(),
      workouts: weekWorkouts,
      nextProtocolTitle: next?.title ?? null,
    });
  }, [protocol, weekWorkouts]);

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
    <Screen edges={{ bottom: false }} glow>
      <ScrollView
        className="flex-1"
        contentContainerStyle={{ paddingBottom: 28 }}
        showsVerticalScrollIndicator={false}
      >
        <View className="px-5 pt-1">
          <PageHeader kicker={t("tabs.progress")} title={t("progress.history")} />

          <View className="mt-4 flex-row gap-2">
            <StatChip
              label={t("streak.label")}
              value={`${streak.count}`}
              hint={streak.badge}
              tint={ZYNC.orange}
              icon="fire"
            />
            <StatChip
              label={t("progress.trained")}
              value={`${trainingDays}`}
              hint={expanded ? t("progress.thisMonth") : t("progress.thisWeek")}
              tint={ZYNC.ember}
              icon="dumbbell"
            />
            <StatChip
              label={t("streak.rest")}
              value={`${restDays}`}
              hint={t("progress.checkIns")}
              tint={ZYNC.steel}
              icon="spa-outline"
            />
          </View>
        </View>

        <View className="mt-4 px-5">
          <GlowCard accent="orange">
            <Label style={styles.section}>{t("recap.thisWeek")}</Label>
            <Heading style={{ marginTop: 8, fontSize: 20, lineHeight: 25 }}>
              {t("recap.weekCounts", {
                sessions: weekRecap.completedSessions,
                training: weekRecap.trainingSessions,
                rest: weekRecap.restSessions,
              })}
            </Heading>
            <Body style={{ marginTop: 4, fontSize: 12, color: ZYNC.ghost }}>
              {t("recap.weekBounds", { from: weekRecap.from, to: weekRecap.to })}
            </Body>
            {weekRecap.strength.map((change) => (
              <Body key={change.name} style={{ marginTop: 6, fontSize: 13 }}>
                {t("recap.strengthLine", {
                  name: change.name,
                  previous: change.previous,
                  current: change.current,
                })}
              </Body>
            ))}
            {weekRecap.notes.map((note) => (
              <Body key={note} style={{ marginTop: 6, fontSize: 12, color: ZYNC.ghost }}>
                {t(note)}
              </Body>
            ))}
            <Body style={{ marginTop: 8, fontSize: 13, color: ZYNC.orange }}>
              {t(weekRecap.nextStepKey, weekRecap.nextStepParams)}
            </Body>
          </GlowCard>
        </View>

        <View className="mt-4 px-5">
          <GlowCard>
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
                  accessibilityLabel={t("progress.openMonth")}
                  onPress={() => setExpanded(true)}
                  className="flex-row items-center justify-between"
                >
                  <Label style={styles.section}>{t("progress.lastDays", { count: CALENDAR_DAYS })}</Label>
                  <View className="flex-row items-center gap-1">
                    <MaterialCommunityIcons
                      name="calendar-month-outline"
                      size={14}
                      color={ZYNC.ghost}
                    />
                    <Body style={{ fontSize: 12, color: ZYNC.ghost }}>{t("progress.month")}</Body>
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
              <LegendSwatch color={ZYNC.ember} label={t("streak.train")} />
              <LegendSwatch color={ZYNC.steel} label={t("streak.rest")} />
              <LegendSwatch color="rgba(255,92,0,0.45)" label={t("progress.pending")} />
              <LegendSwatch color={ZYNC.line} label={t("progress.open")} />
            </View>
          </GlowCard>
        </View>

        <View className="mt-3 px-5">
          <GlowCard>
            <Label style={styles.section}>{t("progress.volumeByMuscle")}</Label>
            {volume.length === 0 ? (
              <Body style={styles.empty}>{t("progress.volumeEmpty")}</Body>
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
          </GlowCard>
        </View>

        <View className="mt-3 px-5">
          <SectionHeading
            label={expanded && selected ? formatSessionDate(selected) : t("progress.sessions")}
            style={{ marginTop: 8 }}
          />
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
            <GlowCard contentStyle={{ alignItems: "center", paddingHorizontal: 24, paddingVertical: 28 }}>
              <MaterialCommunityIcons
                name="calendar-blank-outline"
                size={22}
                color={ZYNC.ghost}
              />
              <Heading style={styles.emptyTitle}>
                {expanded && selected ? t("progress.noCheckIn") : t("progress.noSessions")}
              </Heading>
              <Body style={styles.empty}>
                {expanded && selected
                  ? t("progress.nothingLogged")
                  : t("progress.checkInCoach")}
              </Body>
            </GlowCard>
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
    <GlowCard>
      <Label style={styles.section}>
        {planned ? t("progress.swapDay") : t("progress.planSession")}
      </Label>
      {!protocol ? (
        <Body style={[styles.empty, { textAlign: "left" }]}>
          {t("progress.finishOnboarding")}
        </Body>
      ) : (
        <>
          <Body style={{ marginTop: 6, fontSize: 13, color: ZYNC.ghost }}>
            {planned
              ? t("progress.replaceHint")
              : t("progress.lockHint")}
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
                      {t("progress.dayN", { n: day.day })}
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
                    {active ? t("progress.planned") : t("progress.plan")}
                  </Body>
                </Pressable>
              );
            })}
          </View>
        </>
      )}
    </GlowCard>
  );
}

function StatChip({
  label,
  value,
  hint,
  tint,
  icon,
}: {
  label: string;
  value: string;
  hint: string;
  tint: string;
  icon: ComponentProps<typeof MaterialCommunityIcons>["name"];
}) {
  return (
    <GlowCard style={{ flex: 1 }} contentStyle={styles.stat}>
      <View className="flex-row items-center justify-between">
        <Label numberOfLines={1} style={styles.statLabel}>{label}</Label>
        <IconTile icon={icon} tint={tint} size={24} />
      </View>
      <Heading style={styles.statValue}>{value}</Heading>
      <Text numberOfLines={1} style={[styles.statHint, { color: tint }]}>{hint}</Text>
    </GlowCard>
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
          {t("progress.setsCount", { count: sets })}{load ? ` · ${load}` : ""}
        </Body>
      </View>
      <View style={styles.track}>
        <LinearGradient
          colors={PRIMARY_GRADIENT}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={[styles.fill, { width: `${pct}%` }]}
        />
      </View>
    </View>
  );
}

function SessionRow({ workout }: { workout: WorkoutWithExercises }) {
  const rest = workout.type === "Active Recovery";
  const pending = workout.status === "Pending";
  const lines = workout.exercises.slice(0, 4);

  return (
    <GlowCard contentStyle={{ paddingVertical: 14 }}>
      <View className="flex-row items-start gap-3">
        <IconTile
          icon={rest ? "spa-outline" : pending ? "calendar-month-outline" : "dumbbell"}
          tint={rest ? ZYNC.steel : pending ? ZYNC.orange : ZYNC.ember}
          size={36}
        />
        <View className="min-w-0 flex-1">
          <Body style={{ fontSize: 11, color: ZYNC.ghost }}>
            {formatSessionDate(workout.date)}
          </Body>
          <Heading style={{ fontSize: 16, marginTop: 2 }}>
            {rest ? t("proposal.recovery") : pending ? t("progress.plannedWorkout") : t("progress.workout")}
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
    </GlowCard>
  );
}

const styles = StyleSheet.create({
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
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  statLabel: {
    fontSize: 10,
    letterSpacing: 1,
  },
  statValue: {
    marginTop: 6,
    fontSize: 26,
    lineHeight: 30,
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
    marginTop: 6,
    height: 8,
    overflow: "hidden",
    borderRadius: 999,
    backgroundColor: ZYNC.line,
  },
  fill: {
    height: "100%",
    borderRadius: 999,
  },
});
