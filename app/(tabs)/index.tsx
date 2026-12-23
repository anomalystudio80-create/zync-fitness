import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router, useIsFocused } from "expo-router";
import { type ComponentProps, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";

import { Text } from "@/components/ui/ScaledText";

import { AvatarStage } from "@/components/avatar/AvatarStage";
import { ProtocolHud } from "@/components/ProtocolHud";
import { ActiveSessionCard } from "@/components/session/ActiveSessionCard";
import { AdjustSheet } from "@/components/session/AdjustSheet";
import { PreWorkoutSheet } from "@/components/session/PreWorkoutSheet";
import { WorkoutCompleteModal } from "@/components/session/WorkoutCompleteModal";
import { WorkoutPlayer } from "@/components/session/WorkoutPlayer";
import { Confetti } from "@/components/reward/RewardBackdrop";
import { ReadinessPill } from "@/components/today/ReadinessPill";
import { HoyMergedHero, HoyStatsRow } from "@/components/today/HoyMergedHero";
import { MuscleInsightsStrip } from "@/components/today/MuscleInsightsStrip";
import {
  StreakBanner,
  TodayDoneCard,
  TodayHeader,
  TodayReadinessRow,
  WeekCard,
} from "@/components/today/TodayHero";
import { RestTimer } from "@/components/session/RestTimer";
import { TodayPrimaryCard } from "@/components/session/TodayPrimaryCard";
import { ReadinessSheet } from "@/components/readiness/ReadinessSheet";
import { StreakSheet } from "@/components/streak/StreakSheet";
import { GlowCard } from "@/components/ui/GlowCard";
import { IconRow } from "@/components/ui/IconRow";
import { Pill } from "@/components/ui/Pill";
import { ModuleSlot } from "@/components/ui/ModuleSlot";
import { Screen } from "@/components/ui/Screen";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Body } from "@/components/ui/Typography";
import { useAuth } from "@/hooks/useAuth";
import { usePaywallMoments } from "@/hooks/usePaywallMoments";
import { useSplitTheme } from "@/hooks/SplitThemeProvider";
import { useTodayBoard } from "@/hooks/TodayBoardProvider";
import { useMuscleInsights } from "@/hooks/useMuscleInsights";
import { useUserProfile } from "@/hooks/UserProfileProvider";
import { muscleLabel } from "@/lib/muscles";
import { matchingProtocolDay, protocolDayMuscleGroups } from "@/lib/protocolSession";
import { customSessionTitle, routineDayMuscleGroups } from "@/lib/routines";
import { markDailyFlag, readDailyFlag } from "@/lib/dailyFlags";
import { estimateWorkoutDuration } from "@/lib/sessionDuration";
import { describeStreak } from "@/lib/streaks";
import {
  greetingFor,
  shouldCelebrate,
  splitMinutes,
  summarizeWeek,
  workoutKcal,
} from "@/lib/weekProgress";
import type { WorkoutWithExercises } from "@/types/database";
import { easePendingWorkout } from "@/lib/easePlan";
import { describeReadiness } from "@/lib/readiness";
import {
  previewEquipmentSwap,
  previewMissedYesterday,
  previewShortSession,
  type AdjustmentPreview,
} from "@/lib/sessionAdjustments";
import { MERGED } from "@/lib/mergedChrome";
import { ZYNC } from "@/lib/theme";
import { t, useI18n } from "@/i18n";
import { today } from "@/lib/dates";

type AdjustKind = "shorten" | "missed" | "equipment";

export default function TodayScreen() {
  useI18n();
  const theme = useSplitTheme();
  const { session, profile } = useAuth();
  const { bio, protocol, protocolStatus, protocolError, saveBioProfile } = useUserProfile();
  const {
    snapshot,
    pending,
    todaySession,
    logging,
    caption,
    readiness,
    finishToday,
    markSore,
    markRecovered,
    targetToday,
    targetMuscles,
    flexCard,
    dismissFlexCard,
    restNonce,
    restSeconds,
    startRest,
    clearRest,
    recentWorkouts,
    sessionStarted,
    startProtocolSession,
    selectProtocolDay,
    selectCustomRoutineDay,
    selectedProtocolDay,
    loggedToday,
    sleep,
    setSleep,
    chat,
    yesterdayWorkout,
    sessionRecap,
    applyPendingDraft,
    applyMissedYesterday,
    activeCustomRoutine,
  } = useTodayBoard();

  const todayFocused = useIsFocused();
  const restOpen = restNonce > 0 && todayFocused;
  const showLogger = Boolean(pending && sessionStarted);
  const scrollRef = useRef<ScrollView>(null);
  const scrolledToLogger = useRef(false);
  const scrollY = useRef(0);
  const viewportHeight = useRef(0);
  const mapSectionY = useRef(0);
  const mapStageY = useRef(0);
  const [streakOpen, setStreakOpen] = useState(false);
  const [readinessOpen, setReadinessOpen] = useState(false);
  const [showProtocol, setShowProtocol] = useState(false);
  const [showMap, setShowMap] = useState(true);
  const [adjustKind, setAdjustKind] = useState<AdjustKind | null>(null);
  const [preview, setPreview] = useState<AdjustmentPreview | null>(null);
  const [adjusting, setAdjusting] = useState(false);
  const [playerOpen, setPlayerOpen] = useState(false);
  const [preWorkoutOpen, setPreWorkoutOpen] = useState(false);
  const playerAfterSheet = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [celebratedOn, setCelebratedOn] = useState<string | null | undefined>(undefined);
  const [celebrating, setCelebrating] = useState(false);
  const insets = useSafeAreaInsets();
  const userId = session?.userId ?? null;
  const { insights, cues } = useMuscleInsights(userId, recentWorkouts, pending);

  // Premium moments: after the first workout's recap, and once week one is done.
  usePaywallMoments({
    userId: session?.userId ?? null,
    signupAt: profile?.created_at ?? null,
    flexCard,
    todaySession,
    history: recentWorkouts,
    busy:
      !todayFocused ||
      logging ||
      sessionStarted ||
      playerOpen ||
      preWorkoutOpen ||
      restOpen ||
      streakOpen ||
      readinessOpen ||
      adjusting ||
      adjustKind !== null ||
      preview !== null,
  });
  const readinessView = useMemo(
    () =>
      describeReadiness({
        snapshot,
        protocol,
        selectedDay: selectedProtocolDay,
        recent: recentWorkouts,
        sleep,
      }),
    [protocol, recentWorkouts, selectedProtocolDay, sleep, snapshot],
  );
  const easedPlan = pending ? easePendingWorkout(pending) : null;
  const protocolDay = protocol?.split.find((entry) => entry.day === selectedProtocolDay);
  const customDay = activeCustomRoutine?.days.find((entry) => entry.day === selectedProtocolDay);
  const mapTargets = [
    ...new Set([
      ...(customDay ? routineDayMuscleGroups(customDay) : []),
      ...(protocolDay && !activeCustomRoutine ? protocolDayMuscleGroups(protocolDay) : []),
      ...targetMuscles,
    ]),
  ];

  const isRecoveryPlan = pending?.type === "Active Recovery";
  // Scroll the muscle detail into view, but never past the top of the body, so the
  // lifted muscle stays on screen even on an iPhone SE.
  const revealMapDetail = ({ stageTop, detailBottom }: { stageTop: number; detailBottom: number }) => {
    const cardTop = mapSectionY.current + mapStageY.current;
    const wanted = cardTop + detailBottom + 16 - viewportHeight.current;
    const target = Math.min(wanted, cardTop + stageTop - 8);
    if (viewportHeight.current > 0 && target > scrollY.current + 1) {
      scrollRef.current?.scrollTo({ y: target, animated: true });
    }
  };
  const startAndRevealLogger = () => {
    scrolledToLogger.current = false;
    startProtocolSession();
    // Training sessions run in the full-screen player; recovery keeps the inline check-in.
    if (pending && !isRecoveryPlan) setPlayerOpen(true);
  };
  // Fresh training starts go through the pre-workout screen first. Resuming a started
  // session, recovery check-ins and the readiness sheet keep starting directly.
  const requestStart = () => {
    if (pending && !isRecoveryPlan && !sessionStarted && !loggedToday) setPreWorkoutOpen(true);
    else startAndRevealLogger();
  };
  const startFromPreWorkout = () => {
    setPreWorkoutOpen(false);
    scrolledToLogger.current = false;
    startProtocolSession();
    // Let the pre-workout modal finish dismissing before the full-screen player presents
    // (iOS won't present a second modal mid-dismiss).
    if (playerAfterSheet.current) clearTimeout(playerAfterSheet.current);
    playerAfterSheet.current = setTimeout(() => {
      playerAfterSheet.current = null;
      setPlayerOpen(true);
    }, 450);
  };
  const coachFromPreWorkout = () => {
    setPreWorkoutOpen(false);
    router.push("/coach");
  };
  useEffect(
    () => () => {
      if (playerAfterSheet.current) clearTimeout(playerAfterSheet.current);
    },
    [],
  );
  // Never leave the pre-workout screen up over a plan that changed underneath it.
  useEffect(() => {
    if (!pending || sessionStarted || loggedToday) setPreWorkoutOpen(false);
  }, [loggedToday, pending, sessionStarted]);

  const weightKg = profile?.weight_kg ?? null;
  const todayDate = today();
  const week = useMemo(
    () =>
      summarizeWeek({
        history: recentWorkouts,
        todaySession,
        today: todayDate,
        weeklyTarget: activeCustomRoutine?.days.length ?? protocol?.split.length ?? null,
        weightKg,
      }),
    [
      activeCustomRoutine?.days.length,
      protocol?.split.length,
      recentWorkouts,
      todayDate,
      todaySession,
      weightKg,
    ],
  );
  const streakView = describeStreak(profile);
  const firstName = profile?.display_name?.trim().split(/\s+/)[0] ?? "";
  const greeting = t(`todayHero.greeting.${greetingFor(new Date().getHours())}`);
  const workoutName = (workout: WorkoutWithExercises | null): string => {
    if (!workout) return t("today.noPlan");
    if (workout.type === "Active Recovery") return t("proposal.recovery");
    if (activeCustomRoutine) {
      return customSessionTitle(workout, activeCustomRoutine, selectedProtocolDay, recentWorkouts);
    }
    const matched = protocol ? matchingProtocolDay(workout, protocol) : null;
    return matched?.title ?? protocolDay?.title ?? workout.exercises[0]?.exercise_name ?? t("progress.plannedWorkout");
  };
  const shownSession = pending ?? (loggedToday ? todaySession : null);
  const sessionMinutes = shownSession ? estimateWorkoutDuration(shownSession.exercises).minutes : 0;
  const sessionKcal = shownSession ? workoutKcal(shownSession, weightKg) : 0;
  const sessionMeta = [
    sessionMinutes > 0 ? t("todayHero.minutes", { count: sessionMinutes }) : null,
    sessionKcal > 0 ? (loggedToday ? `+${sessionKcal} kcal` : `${sessionKcal} kcal`) : null,
  ]
    .filter(Boolean)
    .join("  ·  ");
  const sessionChips = [
    sessionMinutes > 0 ? t("todayHero.minutes", { count: sessionMinutes }) : null,
    shownSession && shownSession.exercises.length > 0
      ? t("todayHero.exercises", { count: shownSession.exercises.length })
      : null,
  ].filter((chip): chip is string => Boolean(chip));
  const mergedSubtitle = [...sessionChips, theme.ghost !== "ZYNC" ? theme.ghost : null]
    .filter((part): part is string => Boolean(part))
    .join(" · ");
  const weekActive = splitMinutes(week.activeMinutes);
  const weekActiveLabel =
    weekActive.hours > 0 ? `${weekActive.hours}h ${weekActive.minutes}m` : `${weekActive.minutes}m`;

  // First view after today's check-in: play the streak celebration once (per local day).
  useEffect(() => {
    setCelebratedOn(undefined);
    if (!userId) return;
    let live = true;
    void readDailyFlag(userId, "today-celebration").then((value) => {
      if (live) setCelebratedOn(value);
    });
    return () => {
      live = false;
    };
  }, [userId]);

  useEffect(() => {
    if (!userId || celebratedOn === undefined || !todayFocused || flexCard || playerOpen) return;
    if (!shouldCelebrate({ completedToday: loggedToday, today: todayDate, celebratedOn })) return;
    const start = setTimeout(() => {
      setCelebratedOn(todayDate);
      setCelebrating(true);
      void markDailyFlag(userId, "today-celebration", todayDate);
    }, 600);
    return () => clearTimeout(start);
  }, [celebratedOn, flexCard, loggedToday, playerOpen, todayDate, todayFocused, userId]);

  useEffect(() => {
    if (!celebrating) return;
    const calm = setTimeout(() => setCelebrating(false), 3200);
    return () => clearTimeout(calm);
  }, [celebrating]);

  const completeInfo = useMemo(
    () =>
      flexCard && todaySession
        ? {
            name: workoutName(todaySession),
            kcal: workoutKcal(todaySession, weightKg),
            exerciseCount: todaySession.exercises.filter(
              (exercise) => (exercise.sets ?? 0) > 0 || (exercise.time_minutes ?? 0) > 0,
            ).length,
          }
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [flexCard, todaySession, weightKg],
  );

  const openAdjust = (kind: AdjustKind) => {
    setAdjustKind(kind);
    if (kind === "shorten") setPreview(previewShortSession(pending));
    else if (kind === "missed") {
      setPreview(
        previewMissedYesterday({
          today: today(),
          todayWorkout: todaySession,
          yesterdayWorkout,
          sessionStarted,
        }),
      );
    } else setPreview(null);
  };

  const confirmAdjust = async () => {
    if (!preview?.ok) return;
    setAdjusting(true);
    try {
      if (preview.kind === "missed-reschedule") await applyMissedYesterday(preview.plan);
      else await applyPendingDraft(preview.draft);
      setAdjustKind(null);
      setPreview(null);
    } finally {
      setAdjusting(false);
    }
  };

  return (
    <Screen edges={{ bottom: false }} glow={loggedToday ? "celebrate" : "stage"}>
      {loggedToday ? (
        <Confetti play={celebrating} topInset={insets.top} colors={[theme.a, theme.b, theme.hi, ZYNC.ink]} />
      ) : null}
      <View className="relative flex-1 overflow-visible">
      <ScrollView
        ref={scrollRef}
        className="flex-1"
        contentContainerStyle={{ paddingBottom: restOpen ? 168 : 24 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        automaticallyAdjustKeyboardInsets
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={32}
        onScroll={(event) => {
          scrollY.current = event.nativeEvent.contentOffset.y;
        }}
        onLayout={(event) => {
          viewportHeight.current = event.nativeEvent.layout.height;
        }}
      >
        <View className="px-5">
          <TodayHeader
            greeting={greeting}
            title={
              loggedToday
                ? firstName
                  ? t("todayHero.wellDoneName", { name: firstName })
                  : t("todayHero.wellDone")
                : firstName
                  ? t("todayHero.readyName", { name: firstName })
                  : t("todayHero.ready")
            }
            streak={streakView.count}
            checkedIn={streakView.checkedInToday}
            celebrate={celebrating}
            celebrated={loggedToday}
            onStreakPress={() => setStreakOpen(true)}
          />
          {loggedToday && streakView.count > 0 ? <StreakBanner count={streakView.count} celebrate={celebrating} /> : null}

          {shownSession && !protocolError ? (
            loggedToday ? (
              <>
                <WeekCard summary={week} celebrate={celebrating} />
                <TodayDoneCard
                  name={workoutName(shownSession)}
                  meta={sessionMeta}
                  streak={streakView.count}
                  note={sessionRecap ? t(sessionRecap.nextStepKey, sessionRecap.nextStepParams) : null}
                  onCoach={() => router.push("/coach")}
                  readiness={
                    <ReadinessPill
                      score={readiness}
                      kind={readinessView.kind}
                      variant="surface"
                      onPress={() => setReadinessOpen(true)}
                    />
                  }
                />
              </>
            ) : (
              <>
                <HoyMergedHero
                  name={workoutName(shownSession)}
                  subtitle={mergedSubtitle}
                  week={week}
                  coachLabel={t("todayHero.talkCoach")}
                  onCoach={() => router.push("/coach")}
                  primaryLabel={
                    isRecoveryPlan
                      ? t("session.checkInRestCaps")
                      : sessionStarted
                        ? t("todayHero.continueWorkout")
                        : t("todayHero.startWorkout")
                  }
                  primaryIcon={isRecoveryPlan ? "spa-outline" : "play"}
                  primaryDisabled={isRecoveryPlan && sessionStarted}
                  onPrimary={() => (sessionStarted && !isRecoveryPlan ? setPlayerOpen(true) : requestStart())}
                />
                <HoyStatsRow
                  kcal={week.kcal}
                  activeLabel={weekActiveLabel}
                  emphasize={theme.id === "brand"}
                />
              </>
            )
          ) : (
            <View className="mt-4">
              <WeekCard summary={week} celebrate={celebrating} />
              <TodayPrimaryCard
                pending={pending}
                todaySession={todaySession}
                history={recentWorkouts}
                started={sessionStarted}
                loggedToday={loggedToday}
                recap={sessionRecap}
                loading={protocolStatus === "loading"}
                error={protocolError}
                onStart={requestStart}
                onRetry={
                  bio && !protocol
                    ? () =>
                        void saveBioProfile(bio, {
                          equipment: profile?.equipment,
                          session_minutes: profile?.session_minutes,
                        }).catch(() => undefined)
                    : undefined
                }
              />
              <View className="mt-4 flex-row flex-wrap gap-2">
                <ReadinessPill
                  score={readiness}
                  kind={readinessView.kind}
                  variant="surface"
                  onPress={() => setReadinessOpen(true)}
                />
              </View>
            </View>
          )}
        </View>

        {!loggedToday && shownSession && !protocolError ? (
          <View className="mt-1 px-5">
            <TodayReadinessRow
              score={readiness}
              kind={readinessView.kind}
              headline={readinessView.headline}
              onPress={() => setReadinessOpen(true)}
            />
          </View>
        ) : null}

        {!loggedToday && !showLogger ? (
          <View className="mt-3 px-5 flex-row flex-wrap gap-2">
            {pending ? (
              <AdjustChip icon="timer-sand" label={t("adjust.shortChip")} onPress={() => openAdjust("shorten")} />
            ) : null}
            <AdjustChip icon="calendar-refresh-outline" label={t("adjust.missedChip")} onPress={() => openAdjust("missed")} />
            {pending ? (
              <AdjustChip icon="swap-horizontal" label={t("adjust.equipChip")} onPress={() => openAdjust("equipment")} />
            ) : null}
          </View>
        ) : null}

        {showLogger && pending && isRecoveryPlan ? (
          <View
            className="mt-3 px-5"
            onLayout={(event) => {
              if (scrolledToLogger.current) return;
              scrolledToLogger.current = true;
              const y = event.nativeEvent.layout.y;
              scrollRef.current?.scrollTo({ y: Math.max(0, y - 12), animated: true });
            }}
          >
            <ActiveSessionCard
              key={pending.id}
              workout={pending}
              onFinish={(logs, feedback, setRows) => finishToday(logs, feedback, setRows)}
              onSetLogged={startRest}
              logging={logging}
            />
          </View>
        ) : null}

        <View className="mt-4 px-5">
          <GlowCard accent="steel" contentStyle={styles.rowCard}>
            <IconRow
              icon="message-text-outline"
              tint={ZYNC.steel}
              title={t("today.negotiate")}
              subtitle={t("today.negotiateHint")}
              chevron
              accessibilityRole="link"
              onPress={() => router.push("/coach")}
            />
          </GlowCard>
        </View>

        {protocol && !activeCustomRoutine ? (
          <View className="mt-3 px-5">
            <GlowCard contentStyle={styles.rowCard}>
              <IconRow
                icon="calendar-week"
                title={t("today.protocolSection")}
                onPress={() => setShowProtocol((open) => !open)}
                right={
                  <MaterialCommunityIcons
                    name={showProtocol ? "chevron-up" : "chevron-down"}
                    size={20}
                    color={ZYNC.ghost}
                  />
                }
              />
            </GlowCard>
            {showProtocol ? (
              <View className="mt-2">
                <ProtocolHud
                  protocol={protocol}
                  bio={bio}
                  recentWorkouts={recentWorkouts}
                  canStart={Boolean(pending)}
                  started={sessionStarted}
                  loggedToday={loggedToday}
                  selectedDay={selectedProtocolDay}
                  onStart={requestStart}
                  onSelectDay={selectProtocolDay}
                />
              </View>
            ) : null}
          </View>
        ) : null}
        {activeCustomRoutine ? (
          <View className="mt-3 px-5">
            <GlowCard contentStyle={styles.rowCard}>
              <IconRow
                icon="dumbbell"
                title={activeCustomRoutine.name}
                subtitle={t("routines.active")}
                onPress={() => router.push(`/routines/${activeCustomRoutine.id}`)}
              />
              <View style={styles.customDays}>
                {activeCustomRoutine.days.map((day) => {
                  const on = day.day === selectedProtocolDay;
                  return (
                    <Pressable
                      key={day.id}
                      accessibilityRole="button"
                      accessibilityState={{ selected: on }}
                      disabled={sessionStarted || loggedToday}
                      onPress={() => selectCustomRoutineDay(day.day)}
                      style={[styles.customDayChip, on && styles.customDayChipOn]}
                    >
                      <Text style={[styles.customDayText, on && styles.customDayTextOn]} numberOfLines={1}>
                        {day.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </GlowCard>
          </View>
        ) : null}

        <View
          className="mt-3 px-5"
          onLayout={(event) => {
            mapSectionY.current = event.nativeEvent.layout.y;
          }}
        >
          <GlowCard contentStyle={styles.rowCard}>
            <IconRow
              icon="human"
              tint={theme.hi}
              title={t("today.bodyMap")}
              onPress={() => setShowMap((open) => !open)}
              right={
                <MaterialCommunityIcons
                  name={showMap ? "chevron-up" : "chevron-down"}
                  size={20}
                  color={ZYNC.ghost}
                />
              }
            />
          </GlowCard>
          {showMap ? (
            <View
              className="mt-2"
              onLayout={(event) => {
                mapStageY.current = event.nativeEvent.layout.y;
              }}
            >
              <AvatarStage
                states={snapshot?.byMuscle ?? {}}
                caption={caption}
                targetMuscles={mapTargets}
                recentWorkouts={recentWorkouts}
                muscleInsights={insights}
                onMarkSore={markSore}
                onMarkRecovered={markRecovered}
                onTargetToday={targetToday}
                onRevealDetail={revealMapDetail}
              />
              <MuscleInsightsStrip snapshot={insights} />
              {targetMuscles.length > 0 ? (
                <Body style={styles.targetHint}>
                  {t("board.targeting", {
                    names: targetMuscles.map((muscle) => muscleLabel(muscle).toLowerCase()).join(", "),
                  })}
                </Body>
              ) : null}
            </View>
          ) : null}
        </View>
        {/* Reserved: future analytics dashboards on Today mount below the existing panels. */}
        <View className="mt-4">
          <ModuleSlot id="today.belowPanels" />
        </View>
      </ScrollView>
      {restOpen ? (
        <RestTimer key={restNonce} seconds={restSeconds} onDismiss={clearRest} />
      ) : null}
      {pending && sessionStarted && !isRecoveryPlan ? (
        <WorkoutPlayer
          key={pending.id}
          workout={pending}
          title={workoutName(pending)}
          visible={playerOpen}
          logging={logging}
          onMinimize={() => setPlayerOpen(false)}
          onFinish={async (logs, feedback, setRows) => {
            await finishToday(logs, feedback, setRows);
            setPlayerOpen(false);
          }}
        />
      ) : null}
      <PreWorkoutSheet
        visible={preWorkoutOpen}
        workout={pending}
        title={workoutName(pending)}
        minutes={pending ? estimateWorkoutDuration(pending.exercises).minutes : 0}
        seed={todayDate}
        beatCues={cues}
        onClose={() => setPreWorkoutOpen(false)}
        onReady={startFromPreWorkout}
        onCoach={coachFromPreWorkout}
      />
      <WorkoutCompleteModal
        data={flexCard}
        info={completeInfo}
        workout={todaySession}
        history={recentWorkouts}
        onClose={dismissFlexCard}
      />
      <StreakSheet
        open={streakOpen}
        profile={profile}
        userId={session?.userId ?? null}
        onClose={() => setStreakOpen(false)}
      />
      <ReadinessSheet
        open={readinessOpen}
        view={readinessView}
        pending={Boolean(pending)}
        started={sessionStarted}
        loggedToday={loggedToday}
        onClose={() => setReadinessOpen(false)}
        onStart={startAndRevealLogger}
        onSwitchDay={selectProtocolDay}
        onAskCoach={() => {
          setReadinessOpen(false);
          router.push("/coach");
        }}
        onSleep={setSleep}
        onEase={
          easedPlan
            ? () => {
                chat.offerEasierPlan?.(easedPlan);
                router.push("/coach");
              }
            : undefined
        }
      />
      <AdjustSheet
        open={adjustKind !== null}
        kind={adjustKind}
        pending={pending}
        preview={preview}
        confirming={adjusting}
        onClose={() => {
          setAdjustKind(null);
          setPreview(null);
        }}
        onConfirm={() => void confirmAdjust()}
        onPickLift={(name) =>
          setPreview(previewEquipmentSwap(pending, name, profile?.equipment ?? []))
        }
      />
      </View>
    </Screen>
  );
}

function AdjustChip({
  label,
  icon,
  onPress,
}: {
  label: string;
  icon: ComponentProps<typeof MaterialCommunityIcons>["name"];
  onPress: () => void;
}) {
  return <Pill label={label} icon={icon} tone="ghost" onPress={onPress} accessibilityLabel={label} />;
}

const styles = StyleSheet.create({
  targetHint: {
    marginTop: 8,
    fontSize: 11,
    color: ZYNC.ghost,
  },
  rowCard: {
    paddingVertical: 2,
    paddingHorizontal: 14,
  },
  customDays: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    paddingHorizontal: 4,
    paddingBottom: 12,
    paddingTop: 4,
  },
  customDayChip: {
    borderRadius: MERGED.radius.pill,
    borderWidth: 1,
    borderColor: MERGED.pillBorder,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: MERGED.pill,
    maxWidth: "100%",
  },
  customDayChipOn: {
    borderColor: ZYNC.orange,
    backgroundColor: "rgba(255,92,0,0.12)",
  },
  customDayText: {
    fontSize: 13,
    color: ZYNC.ghost,
  },
  customDayTextOn: {
    color: ZYNC.ink,
  },
});
