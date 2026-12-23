import { MaterialCommunityIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect } from "expo-router";
import { type ComponentProps, useCallback, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Text } from "@/components/ui/ScaledText";

import { MonthCalendar, statusMark } from "@/components/progress/MonthCalendar";
import { WeekCard } from "@/components/today/TodayHero";
import { ModuleSlot, SectionStack } from "@/components/ui/ModuleSlot";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/StateViews";
import { summarizeWeek } from "@/lib/weekProgress";
import { Screen } from "@/components/ui/Screen";
import { GlowCard } from "@/components/ui/GlowCard";
import { IconTile } from "@/components/ui/IconRow";
import { PageHeader, SectionHeading } from "@/components/ui/SectionHeading";
import { Body, Heading, Label } from "@/components/ui/Typography";
import { useAuth } from "@/hooks/useAuth";
import { useSplitTheme } from "@/hooks/SplitThemeProvider";
import { useTodayBoard } from "@/hooks/TodayBoardProvider";
import { useUserProfile } from "@/hooks/UserProfileProvider";
import {
  formatShortDate,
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
import { WorkoutShareSheet } from "@/components/share/WorkoutShareSheet";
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
import { MERGED } from "@/lib/mergedChrome";
import { UI, ZYNC } from "@/lib/theme";
import type { ProtocolDay, TrainingProtocol } from "@/services/aiCoach";
import { createWorkout, fetchWorkoutsInRange } from "@/services/database";
import type { DateString, WorkoutWithExercises } from "@/types/database";
import { t, useI18n } from "@/i18n";

const CALENDAR_DAYS = 7;

export default function ProgressScreen() {
  useI18n();
  const theme = useSplitTheme();
  const { session, profile } = useAuth();
  const { refreshBoard, snapshot } = useTodayBoard();
  const { protocol } = useUserProfile();
  const [expanded, setExpanded] = useState(false);
  const [cursor, setCursor] = useState(() => startOfMonth(today()));
  const [selected, setSelected] = useState<DateString | null>(null);
  const [weekWorkouts, setWeekWorkouts] = useState<WorkoutWithExercises[]>([]);
  const [monthWorkouts, setMonthWorkouts] = useState<WorkoutWithExercises[]>([]);
  const [planning, setPlanning] = useState(false);
  const [historyState, setHistoryState] = useState<"loading" | "ready" | "error">("loading");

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

  const reloadHistory = useCallback(() => {
    void loadHistory().then(
      () => setHistoryState("ready"),
      () => setHistoryState((current) => (current === "ready" ? "ready" : "error")),
    );
  }, [loadHistory]);

  useFocusEffect(
    useCallback(() => {
      void refreshBoard();
      reloadHistory();
    }, [refreshBoard, reloadHistory]),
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

  // Same weekly ring as Today (Monday week, sessions / split length).
  const weekSummary = useMemo(
    () =>
      summarizeWeek({
        history: weekWorkouts,
        todaySession: null,
        today: today(),
        weeklyTarget: protocol?.split.length,
        weightKg: profile?.weight_kg ?? null,
      }),
    [profile?.weight_kg, protocol?.split.length, weekWorkouts],
  );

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
    <Screen edges={{ bottom: false }} glow="data">
      <ScrollView
        className="flex-1"
        contentContainerStyle={{ paddingBottom: 28 }}
        showsVerticalScrollIndicator={false}
      >
        <View className="px-5 pt-1">
          <PageHeader kicker={t("tabs.progress")} title={t("progress.history")} />
        </View>

        <SectionStack style={{ marginTop: 16 }}>
          {historyState === "error" ? (
            <ErrorState compact body={t("states.historyError")} onRetry={reloadHistory} />
          ) : null}

          {historyState === "loading" ? (
            <View style={styles.skeletonCard}>
              <Skeleton height={118} width={118} radius={59} />
              <View style={{ flex: 1, gap: 10 }}>
                <Skeleton height={14} width="70%" />
                <Skeleton height={14} width="45%" />
              </View>
            </View>
          ) : (
            <WeekCard summary={weekSummary} celebrate={false} style={{ marginTop: 0 }} />
          )}

          <View className="flex-row gap-2.5">
            <StatChip
              label={t("streak.label")}
              value={`${streak.count}`}
              hint={streak.badge}
              tint={theme.hi}
              icon="fire"
            />
            <StatChip
              label={t("progress.trained")}
              value={`${trainingDays}`}
              hint={expanded ? t("progress.thisMonth") : t("progress.thisWeek")}
              tint={theme.b}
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

          <View style={styles.recap}>
            <View className="flex-row items-center justify-between gap-2">
              <Text style={styles.kicker}>{t("recap.thisWeek")}</Text>
              <View style={styles.boundsPill}>
                <Text style={styles.boundsLabel} numberOfLines={1}>
                  {t("recap.weekBounds", { from: formatShortDate(weekRecap.from), to: formatShortDate(weekRecap.to) })}
                </Text>
              </View>
            </View>
            <Heading style={styles.recapTitle}>
              {t("recap.weekCounts", {
                sessions: weekRecap.completedSessions,
                training: weekRecap.trainingSessions,
                rest: weekRecap.restSessions,
              })}
            </Heading>
            {weekRecap.strength.length > 0 ? (
              <View style={{ marginTop: 10, gap: 8 }}>
                {weekRecap.strength.map((change) => (
                  <View key={change.name} style={styles.strengthRow}>
                    <MaterialCommunityIcons name="trending-up" size={16} color={UI.amber} />
                    <Body style={{ flex: 1, fontSize: 13, color: UI.softInk }}>
                      {t("recap.strengthLine", {
                        name: change.name,
                        previous: change.previous,
                        current: change.current,
                      })}
                    </Body>
                  </View>
                ))}
              </View>
            ) : null}
            {weekRecap.notes.map((note) => (
              <Body key={note} style={{ marginTop: 8, fontSize: 13, lineHeight: 18, color: ZYNC.ghost }}>
                {t(note)}
              </Body>
            ))}
            <View
              style={[
                styles.nextStep,
                { borderColor: `${theme.a}73`, backgroundColor: `${theme.a}1F` },
              ]}
            >
              <MaterialCommunityIcons name="arrow-right-circle" size={18} color={theme.hi} />
              <Body style={{ flex: 1, fontSize: 13, lineHeight: 18, color: theme.hi }}>
                {t(weekRecap.nextStepKey, weekRecap.nextStepParams)}
              </Body>
            </View>
          </View>

          {/* Reserved: future analytics dashboards mount here, not inside the cards above. */}
          <ModuleSlot id="progress.belowSummary" />
        </SectionStack>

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
              <LegendSwatch color={`${theme.a}73`} label={t("progress.pending")} />
              <LegendSwatch color={ZYNC.line} label={t("progress.open")} />
            </View>
          </GlowCard>
        </View>

        <View className="mt-3 px-5">
          <GlowCard>
            <Label style={styles.section}>{t("progress.volumeByMuscle")}</Label>
            {volume.length === 0 ? (
              <EmptyState
                variant="plain"
                compact
                icon="arm-flex-outline"
                title={t("progress.volumeByMuscle")}
                body={t("progress.volumeEmpty")}
              />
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
              {selectedWorkout ? (
                <SessionRow workout={selectedWorkout} history={monthWorkouts} protocol={protocol} />
              ) : null}
              <PlanSessionCard
                protocol={protocol}
                planned={selectedWorkout}
                planning={planning}
                onPlan={planSession}
              />
            </View>
          ) : sessionList.length === 0 ? (
            <EmptyState
              icon="calendar-blank-outline"
              title={expanded && selected ? t("progress.noCheckIn") : t("progress.noSessions")}
              body={expanded && selected ? t("progress.nothingLogged") : t("progress.checkInCoach")}
            />
          ) : (
            <View className="gap-2">
              {sessionList.map((row) => (
                <SessionRow
                  key={row.id}
                  workout={row}
                  history={expanded ? monthWorkouts : weekWorkouts}
                  protocol={protocol}
                />
              ))}
            </View>
          )}
        </View>
        <View className="mt-4">
          <ModuleSlot id="progress.bottom" />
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
  const theme = useSplitTheme();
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
                  className="flex-row items-center gap-2.5 border px-3 py-3 active:opacity-80"
                  style={{
                    borderRadius: UI.radius.row,
                    borderColor: active ? `${theme.a}73` : MERGED.border,
                    backgroundColor: active ? `${theme.a}1F` : MERGED.panel,
                    opacity: planning ? 0.45 : 1,
                  }}
                >
                  <View
                    style={{
                      borderRadius: 999,
                      paddingHorizontal: 8,
                      paddingVertical: 4,
                      backgroundColor: active ? theme.a : "rgba(143,155,179,0.12)",
                    }}
                  >
                    <Text
                      style={{
                        ...TYPE.satoshiBold,
                        fontSize: 9,
                        letterSpacing: 0.6,
                        textTransform: "uppercase",
                        color: active ? theme.on : ZYNC.ghost,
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
                  <Body style={{ fontSize: 11, color: active ? theme.hi : ZYNC.ghost }}>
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
    <View style={styles.stat} accessible accessibilityLabel={`${label}: ${value}. ${hint}`}>
      <IconTile icon={icon} tint={tint} size={30} />
      <Heading style={styles.statValue} maxFontSizeMultiplier={1.2}>{value}</Heading>
      <Text numberOfLines={1} style={styles.statLabel}>{label}</Text>
      <Text numberOfLines={1} style={[styles.statHint, { color: tint }]}>{hint}</Text>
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
  const theme = useSplitTheme();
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
          backgroundColor: isToday ? `${theme.a}1F` : "transparent",
          borderWidth: isToday ? 1 : 0,
          borderColor: theme.hi,
        }}
      >
        <Text style={styles.dayNumber}>{dayNumber(date)}</Text>
      </View>
      <View
        className="h-1.5 w-1.5 rounded-full"
        style={{ backgroundColor: statusMark(workout, theme.a) }}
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
  const theme = useSplitTheme();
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
          colors={[theme.b, theme.a, theme.deep]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={[styles.fill, { width: `${pct}%` }]}
        />
      </View>
    </View>
  );
}

function SessionRow({
  workout,
  history,
  protocol,
}: {
  workout: WorkoutWithExercises;
  history: WorkoutWithExercises[];
  protocol: TrainingProtocol | null;
}) {
  const theme = useSplitTheme();
  const [shareOpen, setShareOpen] = useState(false);
  const rest = workout.type === "Active Recovery";
  const pending = workout.status === "Pending";
  const completed = workout.status === "Completed";
  const lines = workout.exercises.slice(0, 4);
  const match = protocol ? matchingProtocolDay(workout, protocol) : null;
  const shareTitle = rest ? "Active Recovery" : match?.title ?? workout.exercises[0]?.exercise_name ?? null;

  return (
    <>
      <GlowCard contentStyle={{ paddingVertical: 14 }}>
        <View className="flex-row items-start gap-3">
          <IconTile
            icon={rest ? "spa-outline" : pending ? "calendar-month-outline" : "dumbbell"}
            tint={rest ? ZYNC.steel : pending ? theme.hi : theme.a}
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
            {completed ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("shareStory.share")}
                onPress={() => setShareOpen(true)}
                style={{
                  marginTop: 10,
                  alignSelf: "flex-start",
                  borderRadius: 999,
                  borderWidth: 1,
                  borderColor: `${theme.a}73`,
                  backgroundColor: `${theme.a}1F`,
                  paddingHorizontal: 12,
                  paddingVertical: 6,
                }}
              >
                <Text style={{ ...TYPE.satoshiBold, fontSize: 12, color: theme.hi }}>
                  {t("shareStory.share")}
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </GlowCard>
      <WorkoutShareSheet
        visible={shareOpen}
        workout={workout}
        title={shareTitle}
        history={history}
        onClose={() => setShareOpen(false)}
      />
    </>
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
    flex: 1,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    backgroundColor: "rgba(28,30,38,0.92)",
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  statLabel: { ...TYPE.satoshiBold, marginTop: 2, fontSize: 12, color: UI.softInk },
  statValue: { marginTop: 12, fontSize: 28, lineHeight: 32, letterSpacing: -0.6 },
  statHint: { ...TYPE.satoshi, marginTop: 2, fontSize: 11 },
  skeletonCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 18,
    borderRadius: UI.radius.card,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    backgroundColor: "rgba(28,30,38,0.92)",
    padding: 18,
  },
  recap: {
    borderRadius: UI.radius.card,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    backgroundColor: "rgba(28,30,38,0.92)",
    padding: 18,
  },
  kicker: { ...TYPE.satoshiBold, fontSize: 11, letterSpacing: 1.4, textTransform: "uppercase", color: ZYNC.ghost },
  boundsPill: {
    flexShrink: 1,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: UI.glassBorder,
    backgroundColor: UI.glassFill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  boundsLabel: { ...TYPE.satoshi, fontSize: 11, color: ZYNC.ghost },
  recapTitle: { marginTop: 10, fontSize: 22, lineHeight: 27, letterSpacing: -0.4 },
  strengthRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  nextStep: {
    marginTop: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: UI.radius.row,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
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
    backgroundColor: "#262833",
  },
  fill: {
    height: "100%",
    borderRadius: 999,
  },
});
