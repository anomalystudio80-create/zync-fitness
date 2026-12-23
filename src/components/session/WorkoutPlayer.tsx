import { MaterialCommunityIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  LayoutAnimation,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  View,
} from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BeatLastSessionPill } from "@/components/session/BeatLastSessionPill";
import { SetCaptureBar } from "@/components/session/SetCaptureBar";
import { GradientButton } from "@/components/ui/GradientButton";
import { ProgressRing } from "@/components/ui/ProgressRing";
import { Text, TextInput } from "@/components/ui/ScaledText";
import { ScreenBackground } from "@/components/ui/ScreenBackground";
import { useSplitTheme } from "@/hooks/SplitThemeProvider";
import { useWorkoutPrefs } from "@/hooks/useWorkoutPrefs";
import { shouldEnterRestAfterSet } from "@/lib/workoutPrefs";
import {
  clampExerciseValue,
  EXERCISE_LIMITS,
  formatWeight,
  isTimedExercise,
  type ExerciseLog,
} from "@/lib/exerciseLog";
import { TYPE } from "@/lib/fonts";
import {
  collectConfirmedSets,
  emptySets,
  finishLogsForExercises,
  ghostForExercise,
  plannedSetCount,
  type GhostLoad,
  type SetDraft,
} from "@/lib/ghostSets";
import { sessionFinishErrorMessage } from "@/lib/persistWorkoutLogs";
import { isUnilateralExercise } from "@/lib/muscleIntelligence/identity";
import { composeFeedback, FEEL_CHIPS, FEEL_LABEL_KEY, type FeelChip } from "@/lib/negotiate";
import { UI, ZYNC } from "@/lib/theme";
import { kgToLbs, lbsToKg, roundUnit, type WeightUnit } from "@/lib/units";
import {
  bumpRep,
  confirmWithReps,
  countdownElapsedSeconds,
  countdownLeft,
  firstOpenSet,
  formatClock,
  nextOpenExercise,
  pauseCountdown,
  resumeCountdown,
  REST_SECONDS,
  restSecondsForExercise,
  segmentFill,
  setProgress,
  shouldDismissActiveRest,
  startCountdown,
  targetReps,
  timedMinutesLogged,
  type Countdown,
} from "@/lib/workoutRunner";
import { cuesForExercises } from "@/hooks/useMuscleInsights";
import type { BeatLastSessionCue } from "@/lib/muscleIntelligence/insights";
import { fetchCompletedWorkoutSets, fetchRecentWorkouts } from "@/services/database";
import { readLocalPrefs } from "@/services/localPrefs";
import type { WorkoutExercise, WorkoutSetDraft, WorkoutWithExercises } from "@/types/database";
import { t } from "@/i18n";

type Phase = "work" | "rest" | "finish";

type Props = {
  workout: WorkoutWithExercises;
  title: string;
  visible: boolean;
  logging: boolean;
  onMinimize: () => void;
  onFinish: (
    logs: ExerciseLog[],
    feedback: string | null,
    setRows?: WorkoutSetDraft[],
  ) => void | Promise<void>;
  /** Preview/screenshot helper — pin starting phase. */
  previewPhase?: Phase;
  /** Preview/screenshot helper — seed logged reps so the ring shows a gradient. */
  previewReps?: number;
};

/**
 * Full-screen workout player (mockup frames 02/03). Stays mounted while the
 * session is open so closing (X) only minimises it; nothing logged is lost.
 * On finish, per-set drafts fold into the exercise summary row (sets / last
 * reps / last weight) and each confirmed set is also persisted separately.
 */
export function WorkoutPlayer({
  workout,
  title,
  visible,
  logging,
  onMinimize,
  onFinish,
  previewPhase,
  previewReps,
}: Props) {
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const theme = useSplitTheme();
  const { restTimerEnabled, setRestTimerEnabled } = useWorkoutPrefs();
  const exercises = workout.exercises;
  const [sets, setSets] = useState<Record<string, SetDraft[]>>(() => toSetMap(workout));
  const [timedLogs, setTimedLogs] = useState<Record<string, ExerciseLog>>(() => toTimedMap(workout));
  const [timedDone, setTimedDone] = useState<Record<string, boolean>>({});
  const [ghosts, setGhosts] = useState<Record<string, GhostLoad>>({});
  const [beatCues, setBeatCues] = useState<Record<string, BeatLastSessionCue>>({});
  const [unit, setUnit] = useState<WeightUnit>("kg");
  const [index, setIndex] = useState(0);
  const [reps, setReps] = useState(previewReps ?? 0);
  const [phase, setPhase] = useState<Phase>(previewPhase ?? "work");
  const [clock, setClock] = useState<Countdown | null>(() =>
    previewPhase === "rest" ? startCountdown(REST_SECONDS, Date.now()) : null,
  );
  const [paused, setPaused] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [adjusting, setAdjusting] = useState(false);
  const [feel, setFeel] = useState<FeelChip | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [, setTick] = useState(0);

  useEffect(() => {
    setSets(toSetMap(workout));
    setTimedLogs(toTimedMap(workout));
    setTimedDone({});
    setIndex(0);
    setReps(previewReps ?? 0);
    setPhase(previewPhase ?? "work");
    setClock(previewPhase === "rest" ? startCountdown(REST_SECONDS, Date.now()) : null);
    setPaused(false);
    setFeel(null);
    setNote("");
    setError(null);
    // New session row only (same as the previous logger).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workout.id]);

  useEffect(() => {
    let live = true;
    void (async () => {
      const [history, prefs] = await Promise.all([
        fetchRecentWorkouts(workout.user_id, 20),
        readLocalPrefs(workout.user_id),
      ]);
      const sets = await fetchCompletedWorkoutSets(history);
      if (!live) return;
      setUnit(prefs.weightUnit);
      const next: Record<string, GhostLoad> = {};
      for (const exercise of workout.exercises) next[exercise.id] = ghostForExercise(exercise, history, workout.id);
      setGhosts(next);
      setBeatCues(
        cuesForExercises(
          workout.exercises,
          history,
          sets,
          prefs.weightUnit,
          workout.id,
          workout.user_id,
        ),
      );
    })();
    return () => {
      live = false;
    };
  }, [workout.id, workout.user_id, workout.exercises]);

  // Re-render the countdown 4×/s while it runs.
  useEffect(() => {
    if (!clock || clock.runningSince == null) return;
    const id = setInterval(() => setTick((n) => n + 1), 250);
    return () => clearInterval(id);
  }, [clock]);

  const current = exercises[index] ?? null;
  const isTimed = current ? isTimedExercise(current) : false;
  const ghostOf = (exercise: WorkoutExercise): GhostLoad =>
    ghosts[exercise.id] ?? { reps: exercise.reps, weightKg: exercise.weight_used };
  const rowsOf = (exercise: WorkoutExercise) => sets[exercise.id] ?? emptySets(plannedSetCount(exercise));
  const completeOf = (exercise: WorkoutExercise) =>
    isTimedExercise(exercise) ? Boolean(timedDone[exercise.id]) : firstOpenSet(rowsOf(exercise)) === -1;
  const completeFlags = exercises.map(completeOf);

  const logs = useMemo(
    () =>
      finishLogsForExercises({
        exercises,
        setsByExercise: sets,
        ghosts,
        timedLogs,
        timedDone,
      }),
    [exercises, ghosts, sets, timedDone, timedLogs],
  );

  const now = Date.now();
  const left = clock ? countdownLeft(clock, now) : 0;

  // Rest ends by itself; a timed exercise is logged in full when its clock runs out.
  useEffect(() => {
    if (!clock || clock.runningSince == null || left > 0) return;
    if (phase === "rest") endRest();
    else if (phase === "work" && current && isTimed) finishTimed(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left, clock, phase]);

  const animateLayout = () => {
    if (!reduceMotion) LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
  };

  const goTo = (target: number | null) => {
    setReps(0);
    setAdjusting(false);
    setClock(null);
    setPaused(false);
    if (target == null) {
      setPhase("finish");
      return;
    }
    setIndex(target);
    setPhase("work");
  };

  const advanceAfter = (from: number, flags: boolean[]) => {
    const next = nextOpenExercise(flags, from);
    if (next == null) {
      goTo(null);
      return;
    }
    setIndex(next);
    if (shouldEnterRestAfterSet(restTimerEnabled)) {
      startRest(restSecondsForExercise(exercises[from]));
    } else {
      setReps(0);
      setAdjusting(false);
      setPaused(false);
      setPhase("work");
      setClock(null);
    }
  };

  const startRest = (seconds?: number) => {
    setReps(0);
    setAdjusting(false);
    setPaused(false);
    setPhase("rest");
    setClock(startCountdown(restSecondsForExercise({ restSeconds: seconds }, REST_SECONDS), Date.now()));
  };

  const endRest = () => {
    setClock(null);
    setPaused(false);
    setPhase("work");
  };

  const setDone = () => {
    if (!current) return;
    if (isTimed) {
      if (!clock) {
        setClock(startCountdown(Math.max(1, current.time_minutes ?? 1) * 60, Date.now()));
        return;
      }
      finishTimed(false);
      return;
    }
    const rows = rowsOf(current);
    const open = firstOpenSet(rows);
    if (open === -1) return;
    const nextRows = rows.map((row, i) => (i === open ? confirmWithReps(row, ghostOf(current), reps) : row));
    setSets((all) => ({ ...all, [current.id]: nextRows }));
    if (firstOpenSet(nextRows) !== -1) {
      if (shouldEnterRestAfterSet(restTimerEnabled)) startRest(restSecondsForExercise(current));
      else {
        // Stay on work phase — next open set is ready immediately.
        setReps(0);
        setAdjusting(false);
        setPaused(false);
        setPhase("work");
        setClock(null);
      }
      return;
    }
    const flags = completeFlags.slice();
    flags[index] = true;
    advanceAfter(index, flags);
  };

  const finishTimed = (ranOut: boolean) => {
    if (!current) return;
    const elapsed = clock ? countdownElapsedSeconds(clock, Date.now()) : 0;
    const minutes = timedMinutesLogged(current.time_minutes ?? 0, elapsed, ranOut);
    setTimedLogs((all) => ({
      ...all,
      [current.id]: { ...(all[current.id] ?? toLog(current)), time_minutes: minutes },
    }));
    setTimedDone((all) => ({ ...all, [current.id]: true }));
    const flags = completeFlags.slice();
    flags[index] = true;
    advanceAfter(index, flags);
  };

  useEffect(() => {
    if (!shouldDismissActiveRest(restTimerEnabled, phase === "rest")) return;
    endRest();
  }, [phase, restTimerEnabled]);

  const togglePause = () => {
    if (!clock) {
      setPaused((value) => !value);
      return;
    }
    const at = Date.now();
    if (clock.runningSince == null) {
      setClock(resumeCountdown(clock, at));
      setPaused(false);
    } else {
      setClock(pauseCountdown(clock, at));
      setPaused(true);
    }
  };

  const skip = () => {
    if (phase === "rest") {
      endRest();
      return;
    }
    const next = nextOpenExercise(completeFlags.map((done, i) => done || i === index), index);
    goTo(next);
  };

  const nudgeWeight = (direction: 1 | -1) => {
    if (!current || isTimed) return;
    const rows = rowsOf(current);
    const open = firstOpenSet(rows);
    if (open === -1) return;
    const base = rows[open]?.weightKg ?? ghostOf(current).weightKg ?? 0;
    const stepKg = unit === "kg" ? 2.5 : lbsToKg(5);
    const nextKg = clampExerciseValue(Math.max(0, base + direction * stepKg), EXERCISE_LIMITS.weight, 1);
    setSets((all) => ({
      ...all,
      [current.id]: rows.map((row, i) => (i === open ? { ...row, weightKg: nextKg } : row)),
    }));
  };

  const finish = async () => {
    setError(null);
    try {
      await onFinish(
        logs.map(sanitizeLog),
        composeFeedback(feel, note),
        collectConfirmedSets(exercises, sets),
      );
    } catch (finishError) {
      setError(finishError ? sessionFinishErrorMessage(finishError) : t("session.logError"));
    }
  };

  const toggleExpanded = (next = !expanded) => {
    animateLayout();
    setExpanded(next);
  };

  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 12 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderRelease: (_, g) => {
        if (g.dy < -30) toggleRef.current(true);
        else if (g.dy > 30) toggleRef.current(false);
      },
    }),
  ).current;
  const toggleRef = useRef(toggleExpanded);
  toggleRef.current = toggleExpanded;

  // ---- derived hero values ----
  const rows = current && !isTimed ? rowsOf(current) : [];
  const openSet = current && !isTimed ? firstOpenSet(rows) : -1;
  const ghost = current ? ghostOf(current) : { reps: null, weightKg: null };
  const goal = current ? targetReps(ghost.reps, current.reps) : null;
  const weightKg = openSet >= 0 ? (rows[openSet]?.weightKg ?? ghost.weightKg) : ghost.weightKg;
  const nextIndex = nextOpenExercise(completeFlags.map((done, i) => done || i === index), index);
  const nextExercise = nextIndex != null ? exercises[nextIndex] : null;
  const clockFraction = clock ? Math.min(1, countdownElapsedSeconds(clock, now) / Math.max(1, clock.totalSeconds)) : 0;

  let ringValue = 0;
  if (phase === "rest") ringValue = clock ? left / Math.max(1, clock.totalSeconds) : 0;
  else if (isTimed) ringValue = clockFraction;
  else ringValue = goal ? reps / goal : reps > 0 ? 1 : 0;

  const fmtLoad = (kg: number | null | undefined) =>
    kg != null && kg > 0
      ? unit === "kg"
        ? `${formatWeight(kg)} kg`
        : `${roundUnit(kgToLbs(kg), 0)} lb`
      : t("player.bodyweight");
  const planLine = (exercise: WorkoutExercise) =>
    isTimedExercise(exercise)
      ? t("common.minutes", { count: exercise.time_minutes ?? 0 })
      : `${plannedSetCount(exercise)} × ${targetReps(ghostOf(exercise).reps, exercise.reps) ?? "—"} · ${fmtLoad(ghostOf(exercise).weightKg)}`;

  const primaryLabel =
    phase === "rest"
      ? t("player.restDone")
      : isTimed
        ? clock
          ? t("player.timedDone")
          : t("player.timedStart")
        : t("player.setDone");

  const hero = (
    <View style={[styles.top, expanded && styles.topCompact]}>
      <View style={styles.nav}>
        <Pressable accessibilityRole="button" accessibilityLabel={t("player.minimize")} onPress={onMinimize} style={styles.iconBtn} hitSlop={8}>
          <MaterialCommunityIcons name="close" size={18} color={ZYNC.ink} />
        </Pressable>
        <Text numberOfLines={1} style={styles.navTitle}>
          {title}
        </Text>
        <View style={{ width: 36 }} />
      </View>

      <View style={[styles.segments, expanded && { marginTop: 4, marginBottom: 6 }]}>
        {exercises.map((exercise, i) => {
          const fill = segmentFill({
            timed: isTimedExercise(exercise),
            timedDone: Boolean(timedDone[exercise.id]),
            timedFraction: i === index && phase === "work" ? clockFraction : 0,
            setFraction: setProgress(rowsOf(exercise)),
          });
          return (
            <View key={exercise.id} style={styles.segment}>
              {fill > 0 ? (
                <LinearGradient colors={[theme.a, theme.b]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={[styles.segmentFill, { width: `${Math.round(fill * 100)}%` }]} />
              ) : null}
            </View>
          );
        })}
      </View>

      {phase === "finish" ? (
        <FinishPanel
          feel={feel}
          onFeel={setFeel}
          note={note}
          onNote={setNote}
          logging={logging}
          error={error}
          onFinish={() => void finish()}
          compact={expanded}
        />
      ) : current ? (
        <>
          <Text style={[styles.kicker, { color: theme.hi }]}>
            {phase === "rest" ? t("player.restKicker") : t("player.exerciseOf", { current: index + 1, total: exercises.length })}
          </Text>
          <View style={[styles.nameBlock, expanded && styles.nameBlockCompact]}>
            <Text
              style={[styles.name, expanded && styles.nameCompact, styles.nameInBlock]}
              numberOfLines={2}
              adjustsFontSizeToFit
              minimumFontScale={0.72}
            >
              {current.exercise_name}
            </Text>
            <BeatLastSessionPill cue={beatCues[current.id]} />
          </View>

          <View style={styles.stage}>
            <Pressable
              accessibilityRole={!isTimed && phase === "work" ? "adjustable" : "timer"}
              accessibilityLabel={
                phase === "rest"
                  ? t("player.restA11y", { time: formatClock(left) })
                  : isTimed
                    ? t("player.timedA11y", { time: formatClock(clock ? left : (current.time_minutes ?? 0) * 60) })
                    : t("player.repsA11y", { count: reps, goal: goal ?? "—" })
              }
              accessibilityActions={!isTimed && phase === "work" ? [{ name: "increment" }, { name: "decrement" }] : undefined}
              onAccessibilityAction={(event) => {
                if (event.nativeEvent.actionName === "increment") setReps((n) => bumpRep(n));
                if (event.nativeEvent.actionName === "decrement") setReps((n) => Math.max(0, n - 1));
              }}
              disabled={isTimed || phase !== "work"}
              onPress={() => setReps((n) => bumpRep(n))}
              onLongPress={() => setReps((n) => Math.max(0, n - 1))}
            >
              <ProgressRing
                size={expanded ? 56 : 184}
                stroke={expanded ? 7 : 16}
                progress={ringValue}
                durationMs={reduceMotion ? 0 : 260}
                colors={[theme.a, theme.b]}
              >
                {expanded ? null : phase === "rest" ? (
                  <RingCenter label={t("player.rest")} big={formatClock(left)} sub={nextSetLabel(rows, openSet)} small />
                ) : isTimed ? (
                  <RingCenter
                    label={t("player.time")}
                    big={formatClock(clock ? left : (current.time_minutes ?? 0) * 60)}
                    sub={t("player.ofMinutes", { count: current.time_minutes ?? 0 })}
                    small
                  />
                ) : (
                  <RingCenter label={t("player.reps")} big={String(reps)} sub={goal ? t("player.ofGoal", { goal }) : " "} />
                )}
              </ProgressRing>
            </Pressable>

            {!expanded && phase === "work" && !isTimed ? (
              <>
                <Text style={styles.ringHint}>{t("player.tapHint")}</Text>
                <Pressable accessibilityRole="button" accessibilityHint={t("player.adjustHint")} onPress={() => setAdjusting((v) => !v)}>
                  <Text style={styles.ringMeta}>
                    {t("player.setLine", { current: Math.max(1, openSet + 1), total: rows.length, load: fmtLoad(weightKg) })}
                  </Text>
                </Pressable>
                {adjusting ? (
                  <View style={styles.adjustRow}>
                    <Pressable accessibilityRole="button" accessibilityLabel={t("player.lessWeight")} onPress={() => nudgeWeight(-1)} style={styles.adjustBtn}>
                      <MaterialCommunityIcons name="minus" size={18} color={ZYNC.ink} />
                    </Pressable>
                    <Text style={styles.adjustVal}>{fmtLoad(weightKg)}</Text>
                    <Pressable accessibilityRole="button" accessibilityLabel={t("player.moreWeight")} onPress={() => nudgeWeight(1)} style={styles.adjustBtn}>
                      <MaterialCommunityIcons name="plus" size={18} color={ZYNC.ink} />
                    </Pressable>
                  </View>
                ) : null}
                {openSet >= 0 && rows[openSet] ? (
                  <SetCaptureBar
                    set={rows[openSet]!}
                    unilateral={isUnilateralExercise(current.exercise_name)}
                    onChange={(patch) =>
                      setSets((all) => ({
                        ...all,
                        [current.id]: rows.map((row, i) => (i === openSet ? { ...row, ...patch } : row)),
                      }))
                    }
                  />
                ) : null}
              </>
            ) : null}
            {!expanded && phase === "rest" ? (
              <Text style={styles.ringHint}>{t("player.restHint")}</Text>
            ) : null}

            <GradientButton
              label={primaryLabel}
              variant="neutral"
              accent={theme.hi}
              leadingIcon="check"
              onPress={phase === "rest" ? endRest : setDone}
              style={[styles.doneShadow, expanded && styles.doneShadowCompact]}
            />
          </View>

          <View style={[styles.actions, expanded && styles.actionsCompact]}>
            <Pressable accessibilityRole="button" onPress={togglePause} style={[styles.ghostBtn, expanded && styles.ghostBtnCompact]}>
              <MaterialCommunityIcons name={paused ? "play" : "pause"} size={16} color={ZYNC.ink} />
              <Text style={[styles.ghostText, expanded && { fontSize: 12 }]}>{paused ? t("player.resume") : t("player.pause")}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={skip} style={[styles.ghostBtn, expanded && styles.ghostBtnCompact]}>
              <Text style={[styles.ghostText, expanded && { fontSize: 12 }]}>{phase === "rest" ? t("player.skipRest") : t("player.skip")}</Text>
              <MaterialCommunityIcons name="skip-next-outline" size={16} color={ZYNC.ink} />
            </Pressable>
          </View>
          {paused && !expanded ? (
            <View style={styles.pauseMenu} testID="player-pause-menu">
              <Text style={styles.pausedNote}>{t("player.pausedNote")}</Text>
              <View style={styles.pausePref}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.pausePrefTitle}>{t("player.restTimer")}</Text>
                  <Text style={styles.pausePrefHint}>{t("player.restTimerHint")}</Text>
                </View>
                <Switch
                  accessibilityLabel={t("player.restTimer")}
                  value={restTimerEnabled}
                  onValueChange={(next) => void setRestTimerEnabled(next)}
                  trackColor={{ false: ZYNC.line, true: hexAlphaTrack(theme.a) }}
                  thumbColor={restTimerEnabled ? theme.a : ZYNC.ghost}
                />
              </View>
            </View>
          ) : null}
        </>
      ) : null}
    </View>
  );

  const panel = (
    <View style={[styles.panel, expanded ? styles.panelOpen : null, { paddingBottom: Math.max(insets.bottom, 12) + 8 }]}>
      <Pressable
        {...pan.panHandlers}
        accessibilityRole="button"
        accessibilityLabel={expanded ? t("player.collapse") : t("player.swipeHint")}
        onPress={() => toggleExpanded()}
        style={styles.handleZone}
      >
        <View style={styles.handle} />
        <Text style={styles.panelLabel}>{expanded ? t("player.routine") : t("player.swipeHint")}</Text>
      </Pressable>
      {expanded ? (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 6, paddingBottom: 12 }} showsVerticalScrollIndicator={false}>
          {exercises.map((exercise, i) => {
            const done = completeFlags[i];
            const active = i === index && phase !== "finish";
            const exRows = rowsOf(exercise);
            const exOpen = firstOpenSet(exRows);
            const showSets = (done || active) && !isTimedExercise(exercise);
            return (
              <Pressable
                key={exercise.id}
                accessibilityRole="button"
                accessibilityHint={t("player.jumpHint")}
                onPress={() => {
                  goTo(i);
                  toggleExpanded(false);
                }}
                style={[
                  styles.ex,
                  done && !active && styles.exDone,
                  active && {
                    opacity: 1,
                    backgroundColor: `${theme.a}1F`,
                    borderWidth: 1,
                    borderColor: `${theme.a}47`,
                  },
                ]}
              >
                <View style={styles.exHead}>
                  <View
                    style={[
                      styles.exIco,
                      done && { backgroundColor: theme.a, borderColor: theme.a },
                      active && { backgroundColor: `${theme.a}2E`, borderColor: theme.a },
                    ]}
                  >
                    {done ? (
                      <MaterialCommunityIcons name="check" size={14} color={theme.on} />
                    ) : active ? (
                      <View style={[styles.exNowDot, { backgroundColor: theme.a }]} />
                    ) : (
                      <View style={styles.exIdleDot} />
                    )}
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text numberOfLines={1} style={styles.exName}>
                      {exercise.exercise_name}
                    </Text>
                    <Text style={[styles.exLine, active && { color: theme.hi }]}>
                      {active ? `${t("player.inProgress")} · ${planLine(exercise)}` : planLine(exercise)}
                    </Text>
                  </View>
                </View>
                {showSets ? (
                  <View style={styles.setsDetail}>
                    {exRows.map((row, s) => {
                      const live = active && s === exOpen && phase === "work";
                      const goalReps = targetReps(ghostOf(exercise).reps, exercise.reps);
                      return (
                        <View key={s} style={styles.setLine}>
                          <Text
                            style={[
                              styles.setText,
                              row.confirmed && styles.setOk,
                              live && [styles.setLive, { color: theme.hi }],
                            ]}
                          >
                            {t("player.setN", { n: s + 1 })}
                          </Text>
                          <Text
                            style={[
                              styles.setText,
                              row.confirmed && styles.setOk,
                              live && [styles.setLive, { color: theme.hi }],
                            ]}
                          >
                            {row.confirmed
                              ? t("player.repsCount", { count: row.reps ?? 0 })
                              : live
                                ? `${reps} / ${goalReps ?? "—"}`
                                : "—"}
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                ) : null}
              </Pressable>
            );
          })}
          {phase !== "finish" ? (
            <Pressable accessibilityRole="button" onPress={() => goTo(null)} style={styles.finishEarly}>
              <MaterialCommunityIcons name="flag-checkered" size={16} color={theme.hi} />
              <Text style={[styles.finishEarlyText, { color: theme.hi }]}>{t("player.finishNow")}</Text>
            </Pressable>
          ) : null}
        </ScrollView>
      ) : nextExercise && phase !== "finish" ? (
        <View
          style={[
            styles.nextCard,
            { backgroundColor: `${theme.a}1A`, borderColor: `${theme.a}73` },
          ]}
        >
          <Text style={[styles.nextTag, { color: theme.hi }]}>{t("player.next")}</Text>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={1} style={styles.nextName}>
              {nextExercise.exercise_name}
            </Text>
            <Text style={styles.nextLine}>{planLine(nextExercise)}</Text>
          </View>
        </View>
      ) : (
        <View
          style={[
            styles.nextCard,
            { backgroundColor: `${theme.a}1A`, borderColor: `${theme.a}73` },
          ]}
        >
          <Text style={[styles.nextTag, { color: theme.hi }]}>{t("player.next")}</Text>
          <Text style={styles.nextName}>{t("player.lastOne")}</Text>
        </View>
      )}
    </View>
  );

  return (
    <Modal
      visible={visible}
      animationType={reduceMotion ? "fade" : "slide"}
      presentationStyle="fullScreen"
      statusBarTranslucent
      onRequestClose={onMinimize}
    >
      <View style={[styles.root, { paddingTop: insets.top + 6 }]}>
        <ScreenBackground color={theme.a} secondary={theme.b} variant="focus" style={StyleSheet.absoluteFill} />
        {phase === "finish" && !expanded ? (
          <ScrollView
            style={{ flex: 1 }}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            automaticallyAdjustKeyboardInsets
          >
            {hero}
          </ScrollView>
        ) : (
          <View style={expanded ? null : { flex: 1 }}>{hero}</View>
        )}
        {panel}
      </View>
    </Modal>
  );
}

function RingCenter({
  label,
  big,
  sub,
  small,
}: {
  label: string;
  big: string;
  sub: string;
  small?: boolean;
}) {
  return (
    <View style={{ alignItems: "center" }}>
      <Text style={styles.ringLabel} maxFontSizeMultiplier={1.1}>
        {label}
      </Text>
      <Text
        style={[styles.ringBig, small && styles.ringClock]}
        maxFontSizeMultiplier={1.1}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.7}
      >
        {big}
      </Text>
      <Text style={styles.ringSub} maxFontSizeMultiplier={1.15}>
        {sub}
      </Text>
    </View>
  );
}

function FinishPanel({
  feel,
  onFeel,
  note,
  onNote,
  logging,
  error,
  onFinish,
  compact,
}: {
  feel: FeelChip | null;
  onFeel: (chip: FeelChip) => void;
  note: string;
  onNote: (value: string) => void;
  logging: boolean;
  error: string | null;
  onFinish: () => void;
  compact: boolean;
}) {
  const theme = useSplitTheme();
  if (compact) {
    return (
      <GradientButton label={t("player.finish")} leadingIcon="flag-checkered" size="md" loading={logging} onPress={onFinish} style={{ marginTop: 8 }} />
    );
  }
  return (
    <View style={{ paddingTop: 8 }}>
      <Text style={[styles.kicker, { color: theme.hi }]}>{t("player.allDoneKicker")}</Text>
      <Text style={styles.name}>{t("player.allDone")}</Text>
      <Text style={[styles.quiet, { textAlign: "left", marginTop: 0 }]}>{t("session.feel")}</Text>
      <View style={styles.feelRow}>
        {FEEL_CHIPS.map((chip) => {
          const selected = feel === chip;
          return (
            <Pressable
              key={chip}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => onFeel(chip)}
              style={[
                styles.feelChip,
                selected && { borderColor: theme.a, backgroundColor: `${theme.a}1F` },
              ]}
            >
              <Text style={[styles.feelText, selected && { ...TYPE.satoshiBold, color: theme.hi }]}>
                {t(FEEL_LABEL_KEY[chip])}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <TextInput
        value={note}
        onChangeText={onNote}
        placeholder={t("session.optionalNote")}
        placeholderTextColor={ZYNC.ghost}
        selectionColor={theme.a}
        accessibilityLabel={t("session.feltA11y")}
        returnKeyType="done"
        blurOnSubmit
        style={styles.note}
      />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <GradientButton label={t("player.finish")} leadingIcon="flag-checkered" loading={logging} onPress={onFinish} style={{ marginTop: 18 }} />
      {logging ? <ActivityIndicator color={theme.hi} style={{ marginTop: 10 }} /> : null}
    </View>
  );
}

function nextSetLabel(rows: SetDraft[], open: number): string {
  if (open < 0 || rows.length === 0) return t("player.nextExercise");
  return t("player.nextSet", { n: open + 1 });
}

function toSetMap(workout: WorkoutWithExercises): Record<string, SetDraft[]> {
  return Object.fromEntries(workout.exercises.map((exercise) => [exercise.id, emptySets(plannedSetCount(exercise))]));
}

function toTimedMap(workout: WorkoutWithExercises): Record<string, ExerciseLog> {
  return Object.fromEntries(workout.exercises.filter(isTimedExercise).map((exercise) => [exercise.id, toLog(exercise)]));
}

function toLog(exercise: WorkoutExercise): ExerciseLog {
  return {
    id: exercise.id,
    sets: exercise.sets,
    reps: exercise.reps,
    weight_used: exercise.weight_used,
    time_minutes: exercise.time_minutes,
  };
}

function sanitizeLog(log: ExerciseLog): ExerciseLog {
  return {
    id: log.id,
    sets: clampExerciseValue(log.sets, EXERCISE_LIMITS.sets),
    reps: clampExerciseValue(log.reps, EXERCISE_LIMITS.reps),
    weight_used: clampExerciseValue(log.weight_used, EXERCISE_LIMITS.weight, 1),
    time_minutes: clampExerciseValue(log.time_minutes, EXERCISE_LIMITS.time),
  };
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: ZYNC.obsidian },
  top: { flex: 1, paddingHorizontal: 22 },
  topCompact: { flex: 0 },
  nav: { height: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: ZYNC.surface,
    borderWidth: 1,
    borderColor: UI.cardBorder,
  },
  navTitle: { ...TYPE.satoshiBold, flex: 1, textAlign: "center", fontSize: 15, color: ZYNC.ink, paddingHorizontal: 8 },
  segments: { flexDirection: "row", gap: 6, marginTop: 8, marginBottom: 14 },
  segment: { flex: 1, height: 5, borderRadius: 3, backgroundColor: ZYNC.line, overflow: "hidden" },
  segmentFill: { height: 5, borderRadius: 3 },
  kicker: { ...TYPE.satoshiBold, fontSize: 11, letterSpacing: 1.5, textTransform: "uppercase", color: ZYNC.orange },
  nameBlock: { marginTop: 4, marginBottom: 14, marginRight: 2, paddingRight: 4 },
  nameBlockCompact: { marginBottom: 8 },
  name: {
    ...TYPE.clash,
    marginTop: 4,
    marginBottom: 14,
    marginRight: 2,
    paddingRight: 4,
    fontSize: 28,
    lineHeight: 32,
    letterSpacing: -0.7,
    color: ZYNC.ink,
  },
  nameInBlock: { marginTop: 0, marginBottom: 0, marginRight: 0, paddingRight: 0 },
  nameCompact: { fontSize: 20, lineHeight: 23, marginBottom: 8 },
  stage: { alignItems: "center" },
  // Ring copy stays near-white (70–85%) so REPS / de N / DESCANSO read on the dark center.
  ringLabel: {
    ...TYPE.satoshiBold,
    fontSize: 12,
    letterSpacing: 2,
    textTransform: "uppercase",
    color: "rgba(255,255,255,0.85)",
    marginBottom: 4,
  },
  ringBig: { ...TYPE.clash, fontSize: 64, lineHeight: 64, letterSpacing: -3, color: ZYNC.ink },
  // Clock digits (rest / timed sets): the tight -3 tracking made "1" and ":" collide in Clash
  // Display at this size. Normal tracking + tabular figures keep "1:27" from overlapping.
  ringClock: { fontSize: 38, lineHeight: 44, letterSpacing: 0.5, fontVariant: ["tabular-nums"] },
  ringSub: { ...TYPE.satoshiBold, marginTop: 4, fontSize: 17, color: "rgba(255,255,255,0.82)" },
  ringHint: { ...TYPE.satoshi, marginTop: 12, fontSize: 13, color: "rgba(255,255,255,0.75)", textAlign: "center" },
  ringMeta: { ...TYPE.satoshi, marginTop: 8, fontSize: 15, color: "rgba(255,255,255,0.82)", textAlign: "center" },
  quiet: { ...TYPE.satoshi, marginTop: 8, fontSize: 14, color: "rgba(255,255,255,0.75)", textAlign: "center" },
  adjustRow: { marginTop: 8, flexDirection: "row", alignItems: "center", gap: 14 },
  adjustBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: UI.glassFill,
    borderWidth: 1,
    borderColor: UI.glassBorder,
  },
  adjustVal: { ...TYPE.satoshiBold, minWidth: 70, textAlign: "center", fontSize: 15, color: ZYNC.ink },
  doneShadow: {
    marginTop: 20,
    alignSelf: "stretch",
    maxWidth: 320,
    width: "100%",
  },
  doneShadowCompact: { marginTop: 10 },
  actions: { marginTop: "auto", flexDirection: "row", justifyContent: "center", gap: 12, paddingTop: 8, paddingBottom: 18 },
  actionsCompact: { marginTop: 8, paddingBottom: 10 },
  pauseMenu: { marginTop: -4, marginBottom: 10, paddingHorizontal: 12, gap: 10 },
  pausePref: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: UI.radius.row,
    borderWidth: 1,
    borderColor: UI.cardBorder,
    backgroundColor: ZYNC.surface,
  },
  pausePrefTitle: { ...TYPE.satoshiBold, fontSize: 13, color: ZYNC.ink },
  pausePrefHint: { ...TYPE.satoshi, marginTop: 2, fontSize: 11, lineHeight: 14, color: ZYNC.ghost },
  ghostBtn: {
    height: 44,
    minWidth: 120,
    paddingHorizontal: 18,
    borderRadius: 22,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: UI.glassFill,
    borderWidth: 1,
    borderColor: UI.glassBorder,
  },
  ghostBtnCompact: { height: 36, minWidth: 0, paddingHorizontal: 14 },
  ghostText: { ...TYPE.satoshiBold, fontSize: 14, color: ZYNC.ink },
  pausedNote: { ...TYPE.satoshi, textAlign: "center", fontSize: 12, color: ZYNC.ghost },
  panel: {
    backgroundColor: UI.panel,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderTopWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    paddingTop: 8,
    paddingHorizontal: 18,
    shadowColor: "#000",
    shadowOpacity: 0.28,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: -12 },
  },
  panelOpen: { flex: 1 },
  handleZone: { paddingBottom: 8 },
  handle: { width: 40, height: 4, borderRadius: 2, backgroundColor: "#3A3C48", alignSelf: "center", marginTop: 4, marginBottom: 10 },
  panelLabel: { ...TYPE.satoshiBold, fontSize: 11, letterSpacing: 1.1, textTransform: "uppercase", color: UI.muted, marginHorizontal: 4 },
  nextCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: UI.radius.row,
    borderWidth: 1.5,
  },
  nextTag: { ...TYPE.satoshiBold, width: 72, fontSize: 10, letterSpacing: 1.2, textTransform: "uppercase" },
  nextName: { ...TYPE.satoshiBold, fontSize: 15, color: ZYNC.ink, paddingRight: 2 },
  nextLine: { ...TYPE.satoshi, marginTop: 2, fontSize: 12, color: ZYNC.ghost, paddingRight: 2 },
  ex: { borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8, opacity: 0.7 },
  exDone: { opacity: 1, backgroundColor: ZYNC.surface },
  exHead: { flexDirection: "row", alignItems: "center", gap: 10 },
  exIco: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: UI.surface2,
    borderWidth: 1,
    borderColor: ZYNC.line,
  },
  exNowDot: { width: 10, height: 10, borderRadius: 5 },
  exIdleDot: { width: 8, height: 8, borderRadius: 4, borderWidth: 1.5, borderColor: UI.muted },
  exName: { ...TYPE.satoshiBold, fontSize: 14, color: ZYNC.ink, paddingRight: 2 },
  exLine: { ...TYPE.satoshi, marginTop: 1, fontSize: 11, color: ZYNC.ghost, paddingRight: 2 },
  setsDetail: { marginTop: 6, marginLeft: 36, gap: 1 },
  setLine: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 2, paddingRight: 4 },
  setText: { ...TYPE.satoshi, fontSize: 12, color: ZYNC.ghost, fontVariant: ["tabular-nums"] },
  setOk: { color: UI.softInk },
  setLive: { ...TYPE.satoshiBold },
  finishEarly: { marginTop: 8, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 12 },
  finishEarlyText: { ...TYPE.satoshiBold, fontSize: 14 },
  feelRow: { flexDirection: "row", gap: 8, marginTop: 10 },
  feelChip: {
    flex: 1,
    alignItems: "center",
    borderRadius: 999,
    borderWidth: 1,
    borderColor: UI.glassBorder,
    backgroundColor: UI.glassFill,
    paddingVertical: 10,
  },
  feelText: { ...TYPE.satoshi, fontSize: 12, color: ZYNC.ghost },
  note: {
    ...TYPE.satoshi,
    marginTop: 12,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: ZYNC.line,
    backgroundColor: ZYNC.surface,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: ZYNC.ink,
    ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null),
  },
  error: { ...TYPE.satoshi, marginTop: 10, fontSize: 12, color: ZYNC.ember },
});

function hexAlphaTrack(hex: string): string {
  const raw = hex.replace("#", "");
  const full = raw.length === 3 ? raw.split("").map((c) => c + c).join("") : raw;
  const n = Number.parseInt(full, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r},${g},${b},0.55)`;
}
