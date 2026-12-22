import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { useAuth } from "@/hooks/useAuth";
import { useRoutines } from "@/hooks/RoutinesProvider";
import { useUserProfile } from "@/hooks/UserProfileProvider";
import { useSubscription } from "@/lib/subscription";
import { useCheckInChat } from "@/hooks/useCheckInChat";
import type { ExerciseLog } from "@/lib/exerciseLog";
import { FATIGUE, TAP_FATIGUE } from "@/lib/fatigue";
import { toFlexCardData, type FlexCardData } from "@/lib/flexCard";
import { muscleLabel, type MuscleGroup } from "@/lib/muscles";
import {
  activeProtocolDay,
  matchingProtocolDay,
  retargetProtocolDraft,
} from "@/lib/protocolSession";
import { isWorkoutLocked } from "@/lib/muscleIntelligence/writeProtocol";
import {
  activeRoutineDay,
  matchingRoutineDay,
  overlayRoutineRestSeconds,
  pendingMatchesRoutineDay,
  pendingWorkoutNeedsRoutineSync,
  routineDayByNumber,
  routineDayForPendingSync,
  routineSyncStamp,
  routineToWorkoutDraft,
  shouldApplyActiveRoutineToday,
  type CustomRoutine,
} from "@/lib/routines";
import { addDays, today } from "@/lib/dates";
import { recapAfterSession, type SessionRecap } from "@/lib/sessionRecap";
import type { MissedYesterdayPlan } from "@/lib/sessionAdjustments";
import { readTodayTargets, writeTodayTargets } from "@/lib/todayTargets";
import { clearSleepCheck, readSleepCheck, writeSleepCheck, type SleepNight } from "@/lib/sleepCheck";
import { generateFlexCardInsight, type ProtocolDay } from "@/services/aiCoach";
import type { WorkoutDraft } from "@/services/backendTypes";
import {
  createWorkout,
  fetchFatigueSnapshot,
  fetchRecentWorkouts,
  fetchTodayWorkout,
  fetchWorkoutsInRange,
  patchMuscleStates,
  resetMockDatabase,
  updateWorkout,
  type FatigueSnapshot,
} from "@/services/database";
import {
  finishSession,
  SESSION_HISTORY_LIMIT,
  type LoggedSession,
} from "@/services/sessionLog";
import type { ChatController } from "@/types/chat";
import type { WorkoutSetDraft, WorkoutWithExercises } from "@/types/database";
import { REST_SECONDS, restSecondsForExercise } from "@/lib/workoutRunner";
import { getLanguage, t } from "@/i18n";

type TodayBoardValue = {
  snapshot: FatigueSnapshot | null;
  todaySession: WorkoutWithExercises | null;
  pending: WorkoutWithExercises | null;
  recentWorkouts: WorkoutWithExercises[];
  logging: boolean;
  caption: string;
  readiness: number | null;
  chat: ChatController;
  targetMuscles: MuscleGroup[];
  restNonce: number;
  restSeconds: number;
  startRest: (seconds?: number) => void;
  clearRest: () => void;
  refreshBoard: () => Promise<void>;
  markSore: (muscles: MuscleGroup[]) => Promise<void>;
  markRecovered: (muscles: MuscleGroup[]) => Promise<void>;
  targetToday: (muscles: MuscleGroup[]) => void;
  clearTargets: () => void;
  finishToday: (
    logs?: ExerciseLog[],
    feedback?: string | null,
    setRows?: WorkoutSetDraft[],
  ) => Promise<void>;
  resetDemo: () => Promise<void>;
  flexCard: FlexCardData | null;
  dismissFlexCard: () => void;
  sessionStarted: boolean;
  startProtocolSession: () => void;
  selectProtocolDay: (day: ProtocolDay) => void;
  /** Switch day on an active custom routine (Today). */
  selectCustomRoutineDay: (dayNumber: number) => void;
  selectedProtocolDay: number;
  loggedToday: boolean;
  sleep: SleepNight | null;
  setSleep: (night: SleepNight) => void;
  yesterdayWorkout: WorkoutWithExercises | null;
  sessionRecap: SessionRecap | null;
  applyPendingDraft: (draft: WorkoutDraft) => Promise<void>;
  applyMissedYesterday: (plan: MissedYesterdayPlan) => Promise<void>;
  /** Premium custom routine driving Today, if any. */
  activeCustomRoutine: CustomRoutine | null;
};

const TodayBoardContext = createContext<TodayBoardValue | null>(null);

/**
 * Shared Today + Coach state. Accepting a session in chat must surface the
 * finish card on Today, and finishing on Today must notify the coach thread.
 */
export function TodayBoardProvider({ children }: { children: ReactNode }) {
  const { session, profile, applyStreak, refreshProfile } = useAuth();
  const { isPremium } = useSubscription();
  const { bio, protocol } = useUserProfile();
  const { activeRoutine, access: routineGate, ready: routinesReady } = useRoutines();
  const activeCustomRoutine = routineGate.canDriveToday ? activeRoutine : null;
  const [snapshot, setSnapshot] = useState<FatigueSnapshot | null>(null);
  const [todaySession, setTodaySession] = useState<WorkoutWithExercises | null>(
    null,
  );
  const [logging, setLogging] = useState(false);
  const [targetMuscles, setTargetMuscles] = useState<MuscleGroup[]>([]);
  const [flexCard, setFlexCard] = useState<FlexCardData | null>(null);
  const [boardReady, setBoardReady] = useState(false);
  const [recentWorkouts, setRecentWorkouts] = useState<WorkoutWithExercises[]>([]);
  const [restNonce, setRestNonce] = useState(0);
  const [restSeconds, setRestSeconds] = useState(REST_SECONDS);
  const [sessionStarted, setSessionStarted] = useState(false);
  const [selectedProtocolDay, setSelectedProtocolDay] = useState(1);
  const [sleep, setSleepState] = useState<SleepNight | null>(null);
  const queueing = useRef(false);
  const pickingDay = useRef(false);

  const clearRest = useCallback(() => {
    setRestNonce(0);
  }, []);

  const startRest = useCallback((seconds?: number) => {
    setRestSeconds(restSecondsForExercise({ restSeconds: seconds }));
    setRestNonce((tick) => tick + 1);
  }, []);

  const refreshBoard = useCallback(async () => {
    if (!session) {
      setSnapshot(null);
      setTodaySession(null);
      setRecentWorkouts([]);
      setTargetMuscles([]);
      setSleepState(null);
      setBoardReady(false);
      return;
    }
    try {
      const [nextSnapshot, nextToday, nextHistory, pins, night] = await Promise.all([
        fetchFatigueSnapshot(session.userId),
        fetchTodayWorkout(session.userId),
        fetchRecentWorkouts(session.userId, SESSION_HISTORY_LIMIT),
        readTodayTargets(session.userId),
        readSleepCheck(session.userId),
      ]);
      setSnapshot(nextSnapshot);
      setTodaySession(nextToday);
      setRecentWorkouts(nextHistory);
      setTargetMuscles(pins);
      setSleepState(night);
      if (nextToday?.status !== "Pending") {
        setSessionStarted(false);
      }
      setBoardReady(true);
    } catch {
      // Coach waits on boardReady. A failed fetch must still leave a retry
      // path instead of sitting on "typing..." forever.
      setBoardReady(true);
    }
  }, [session]);

  useEffect(() => {
    void refreshBoard();
  }, [refreshBoard]);

  useEffect(() => {
    if (!session || !boardReady || !routinesReady || queueing.current || pickingDay.current || todaySession) {
      return;
    }

    const avoid =
      snapshot?.states
        .filter((state) => state.fatigue_level > FATIGUE.AI_AVOID)
        .map((state) => state.muscle_group) ?? [];

    if (activeCustomRoutine && activeCustomRoutine.days.length > 0) {
      const day = activeRoutineDay(activeCustomRoutine, recentWorkouts);
      queueing.current = true;
      void createWorkout(session.userId, routineToWorkoutDraft(day))
        .then((workout) => {
          setTodaySession(workout);
          setSelectedProtocolDay(day.day);
        })
        .catch(() => {
          // Offline or a failed insert: the board retries on the next refresh.
        })
        .finally(() => {
          queueing.current = false;
        });
      return;
    }

    if (!protocol) return;

    const day = activeProtocolDay(protocol, recentWorkouts);
    queueing.current = true;
    void createWorkout(
      session.userId,
      retargetProtocolDraft(day, targetMuscles, avoid),
    )
      .then((workout) => {
        setTodaySession(workout);
        setSelectedProtocolDay(day.day);
      })
      .catch(() => {
        // Offline or a failed insert: the board retries on the next refresh.
      })
      .finally(() => {
        queueing.current = false;
      });
  }, [
    activeCustomRoutine,
    boardReady,
    protocol,
    recentWorkouts,
    routinesReady,
    session,
    snapshot,
    targetMuscles,
    todaySession,
  ]);

  useEffect(() => {
    if (pickingDay.current) return;
    if (activeCustomRoutine) {
      if (!todaySession) {
        setSelectedProtocolDay(activeRoutineDay(activeCustomRoutine, recentWorkouts).day);
        return;
      }
      const match = matchingRoutineDay(todaySession, activeCustomRoutine);
      if (match) setSelectedProtocolDay(match.day);
      return;
    }
    if (!protocol) return;
    if (!todaySession) {
      setSelectedProtocolDay(activeProtocolDay(protocol, recentWorkouts).day);
      return;
    }
    const match = matchingProtocolDay(todaySession, protocol);
    if (match) setSelectedProtocolDay(match.day);
  }, [activeCustomRoutine, protocol, recentWorkouts, todaySession]);

  const setSleep = useCallback(
    (night: SleepNight) => {
      setSleepState(night);
      if (!session) return;
      void writeSleepCheck(session.userId, night);
    },
    [session],
  );

  const applyLogged = useCallback(
    async (result: LoggedSession) => {
      applyStreak(result.streak);
      setSnapshot(result.snapshot);
      setTodaySession(result.workout);
      setRecentWorkouts(result.history);
      await refreshProfile();
    },
    [applyStreak, refreshProfile],
  );

  const protocolDayNumber = activeCustomRoutine
    ? selectedProtocolDay >= 1 &&
      selectedProtocolDay <= activeCustomRoutine.days.length
      ? selectedProtocolDay
      : activeRoutineDay(activeCustomRoutine, recentWorkouts).day
    : protocol &&
        selectedProtocolDay >= 1 &&
        selectedProtocolDay <= protocol.split.length
      ? selectedProtocolDay
      : protocol
        ? activeProtocolDay(protocol, recentWorkouts).day
        : 1;

  const chat = useCheckInChat(
    snapshot,
    profile,
    {
      onSessionStarted: (workout) => {
        setTodaySession(workout);
        setSessionStarted(true);
      },
      onSessionLogged: (result) => {
        void applyLogged(result);
      },
      onBoardRetry: () => refreshBoard(),
    },
    todaySession?.status === "Pending",
    targetMuscles,
    boardReady,
    todaySession,
    protocolDayNumber,
    activeCustomRoutine,
  );

  const patchFatigue = useCallback(
    async (muscles: MuscleGroup[], fatigue: number) => {
      if (!session || muscles.length === 0) return;
      await patchMuscleStates(
        session.userId,
        muscles.map((muscle_group) => ({
          muscle_group,
          fatigue_level: fatigue,
        })),
      );
      await refreshBoard();
    },
    [refreshBoard, session],
  );

  const markSore = useCallback(
    (muscles: MuscleGroup[]) => patchFatigue(muscles, TAP_FATIGUE.SORE),
    [patchFatigue],
  );

  const markRecovered = useCallback(
    (muscles: MuscleGroup[]) => patchFatigue(muscles, TAP_FATIGUE.RECOVERED),
    [patchFatigue],
  );

  const targetToday = useCallback(
    (muscles: MuscleGroup[]) => {
      const next = uniqueMuscles([...targetMuscles, ...muscles]);
      setTargetMuscles(next);
      if (!session) return;
      void writeTodayTargets(session.userId, next);
      // Custom routines own Today — map pins must not rewrite them into the AI day.
      if (activeCustomRoutine || !protocol || todaySession?.status !== "Pending") return;

      const day =
        protocol.split.find((entry) => entry.day === selectedProtocolDay) ??
        activeProtocolDay(protocol, recentWorkouts);
      const avoid =
        snapshot?.states
          .filter((state) => state.fatigue_level > FATIGUE.AI_AVOID)
          .map((state) => state.muscle_group) ?? [];
      void createWorkout(
        session.userId,
        retargetProtocolDraft(day, next, avoid),
      )
        .then((workout) => {
          setTodaySession(workout);
        })
        .catch(() => {
          // Keep the current plan when the retarget can't be saved.
        });
    },
    [
      activeCustomRoutine,
      protocol,
      recentWorkouts,
      selectedProtocolDay,
      session,
      snapshot,
      targetMuscles,
      todaySession,
    ],
  );

  const clearTargets = useCallback(() => {
    setTargetMuscles([]);
    if (session) void writeTodayTargets(session.userId, []);
  }, [session]);

  const startProtocolSession = useCallback(() => {
    if (todaySession?.status === "Completed") return;
    setSessionStarted(true);
  }, [todaySession]);

  const selectProtocolDay = useCallback(
    (day: ProtocolDay) => {
      // Active custom routine drives Today; ignore AI protocol day taps.
      if (activeCustomRoutine) return;
      pickingDay.current = true;
      setSelectedProtocolDay(day.day);
      if (!session || todaySession?.status === "Completed") {
        pickingDay.current = false;
        return;
      }
      const avoid =
        snapshot?.states
          .filter((state) => state.fatigue_level > FATIGUE.AI_AVOID)
          .map((state) => state.muscle_group) ?? [];
      void createWorkout(
        session.userId,
        retargetProtocolDraft(day, targetMuscles, avoid),
      )
        .then((workout) => {
          setTodaySession(workout);
          setSessionStarted(false);
        })
        .catch(() => {
          // Keep the current plan when the day switch can't be saved.
        })
        .finally(() => {
          pickingDay.current = false;
        });
    },
    [activeCustomRoutine, session, snapshot, targetMuscles, todaySession],
  );

  const selectCustomRoutineDay = useCallback(
    (dayNumber: number) => {
      if (!activeCustomRoutine || !session) return;
      if (
        !shouldApplyActiveRoutineToday({
          sessionStarted,
          todayStatus: todaySession?.status ?? "none",
        })
      ) {
        return;
      }
      const day = routineDayByNumber(activeCustomRoutine, dayNumber);
      if (!day) return;
      pickingDay.current = true;
      setSelectedProtocolDay(day.day);
      void createWorkout(session.userId, routineToWorkoutDraft(day))
        .then((workout) => {
          setTodaySession(workout);
          setSessionStarted(false);
        })
        .catch(() => {
          // Keep the current plan when the day switch can't be saved.
        })
        .finally(() => {
          pickingDay.current = false;
        });
    },
    [activeCustomRoutine, session, sessionStarted, todaySession],
  );

  // Activate / edit: replace Today when the pending row is stale, never when locked.
  const lastAppliedRoutineStamp = useRef<string | null>(null);
  useEffect(() => {
    if (!session || !activeCustomRoutine || !routinesReady || pickingDay.current || queueing.current) {
      return;
    }
    const stamp = routineSyncStamp(activeCustomRoutine);
    const day = routineDayForPendingSync(
      activeCustomRoutine,
      todaySession,
      selectedProtocolDay,
      recentWorkouts,
    );
    const locked = isWorkoutLocked(todaySession);
    const inSync = Boolean(todaySession && pendingMatchesRoutineDay(todaySession, day));
    const needsSync = pendingWorkoutNeedsRoutineSync({
      sessionStarted,
      todayStatus: todaySession?.status ?? (todaySession ? undefined : "none"),
      locked,
      inSync,
    });
    if (!needsSync) {
      lastAppliedRoutineStamp.current = stamp;
      return;
    }
    // One create per routine save. Catch clears the stamp so a failed insert retries.
    if (lastAppliedRoutineStamp.current === stamp) return;
    lastAppliedRoutineStamp.current = stamp;
    queueing.current = true;
    void createWorkout(session.userId, routineToWorkoutDraft(day))
      .then((workout) => {
        setTodaySession(workout);
        setSelectedProtocolDay(day.day);
        setSessionStarted(false);
      })
      .catch(() => {
        lastAppliedRoutineStamp.current = null;
      })
      .finally(() => {
        queueing.current = false;
      });
  }, [
    activeCustomRoutine,
    recentWorkouts,
    routinesReady,
    selectedProtocolDay,
    session,
    sessionStarted,
    todaySession,
  ]);

  const dismissFlexCard = useCallback(() => {
    setFlexCard(null);
  }, []);

  const finishToday = useCallback(
    async (
      logs: ExerciseLog[] = [],
      feedback: string | null = null,
      setRows: WorkoutSetDraft[] = [],
    ) => {
      if (!session || !todaySession || todaySession.status === "Completed" || logging) {
        return;
      }
      clearRest();
      setLogging(true);
      try {
        const result = await finishSession(
          session.userId,
          todaySession,
          logs,
          feedback,
          setRows,
        );
        await applyLogged(result);
        const card = toFlexCardData(
          result.workout,
          result.snapshot,
          result.streak.current_streak,
          snapshot,
        );
        const logged = uniqueMuscles([...card.frontMuscles, ...card.backMuscles]);
        // AI insight is Premium; free users keep the local template line.
        if (bio && isPremium) {
          try {
            card.insight = await withTimeout(
              generateFlexCardInsight(bio, {
                title: card.title,
                volumeKg: card.volumeKg,
                durationMin: card.durationMin,
                readinessBefore: card.readinessBefore,
                readinessAfter: card.readinessAfter,
                targetedMuscles: logged.map(muscleLabel),
                isRecovery: card.isRecovery,
              }),
              8_000,
            );
          } catch {
            // Keep the template insight when zync-ai is down or unconfigured.
          }
        }
        const nextDay = protocol
          ? activeProtocolDay(protocol, result.history)
          : null;
        const recap = recapAfterSession({
          workout: result.workout,
          history: result.history,
          nextProtocolTitle: nextDay?.title ?? null,
        });
        card.recapLines = recapLines(recap);
        setFlexCard(card);
        setSessionStarted(false);
        chat.noteLogged?.(result);
      } finally {
        setLogging(false);
      }
    },
    [applyLogged, bio, chat, clearRest, isPremium, logging, protocol, session, snapshot, todaySession],
  );

  const resetDemo = useCallback(async () => {
    clearRest();
    setFlexCard(null);
    setTargetMuscles([]);
    setSessionStarted(false);
    if (session) {
      await writeTodayTargets(session.userId, []);
      await clearSleepCheck(session.userId);
    }
    await resetMockDatabase();
    await refreshProfile();
    await refreshBoard();
    chat.resetThread?.();
  }, [chat, clearRest, refreshBoard, refreshProfile, session]);

  const caption = useMemo(() => {
    if (targetMuscles.length > 0) {
      const names = targetMuscles
        .slice(0, 3)
        .map((muscle) => muscleLabel(muscle).toLowerCase());
      return t("board.targeting", { names: names.join(", ") });
    }
    if (!snapshot || snapshot.heated.length === 0) {
      return t("board.allRecovered");
    }
    const names = snapshot.heated
      .slice(0, 2)
      .map((state) => muscleLabel(state.muscle_group).toLowerCase());
    return t("board.stillHot", { names: names.join(` ${t("common.and")} `) });
  }, [snapshot, targetMuscles, getLanguage()]);

  const readiness = snapshot ? Math.round(100 - snapshot.averageFatigue) : null;
  const pendingRaw = todaySession?.status === "Pending" ? todaySession : null;
  const pending = pendingRaw ? overlayRoutineRestSeconds(pendingRaw, activeCustomRoutine) : null;
  const loggedToday = todaySession?.status === "Completed";
  const yesterdayWorkout =
    recentWorkouts.find((workout) => workout.date === addDays(today(), -1)) ?? null;

  const applyPendingDraft = useCallback(
    async (draft: WorkoutDraft) => {
      if (!session || todaySession?.status === "Completed") return;
      const workout = await createWorkout(session.userId, {
        ...draft,
        date: today(),
        status: "Pending",
      });
      setTodaySession(workout);
      setSessionStarted(false);
    },
    [session, todaySession],
  );

  const applyMissedYesterday = useCallback(
    async (plan: MissedYesterdayPlan) => {
      if (!session || sessionStarted) return;
      const onDate = today();
      const [yesterdayRows, todayRows] = await Promise.all([
        fetchWorkoutsInRange(session.userId, plan.yesterdayDate, plan.yesterdayDate),
        fetchWorkoutsInRange(session.userId, onDate, onDate),
      ]);
      const yesterdayRow = yesterdayRows[0] ?? null;
      const todayRow = todayRows[0] ?? null;
      if (yesterdayRow?.status === "Completed" || todayRow?.status === "Completed") return;

      if (yesterdayRow) {
        await updateWorkout(yesterdayRow.id, {
          status: "Skipped",
          user_feedback: plan.yesterdayDraft.user_feedback ?? "Missed — not completed",
        });
      } else {
        await createWorkout(session.userId, {
          ...plan.yesterdayDraft,
          date: plan.yesterdayDate,
          status: "Skipped",
        });
      }

      if (plan.todayDraft) {
        const latestToday =
          (await fetchWorkoutsInRange(session.userId, onDate, onDate))[0] ?? todayRow;
        if (latestToday?.status === "Completed") return;
        await createWorkout(session.userId, {
          ...plan.todayDraft,
          date: onDate,
          status: "Pending",
        });
      }

      await refreshBoard();
    },
    [refreshBoard, session, sessionStarted],
  );

  const sessionRecap = useMemo(() => {
    if (!todaySession || todaySession.status !== "Completed") return null;
    const nextCustom = activeCustomRoutine
      ? activeRoutineDay(activeCustomRoutine, recentWorkouts)
      : null;
    const nextDay = protocol ? activeProtocolDay(protocol, recentWorkouts) : null;
    return recapAfterSession({
      workout: todaySession,
      history: recentWorkouts,
      nextProtocolTitle: nextCustom?.name ?? nextDay?.title ?? null,
    });
  }, [activeCustomRoutine, protocol, recentWorkouts, todaySession]);

  const value = useMemo<TodayBoardValue>(
    () => ({
      snapshot,
      todaySession,
      pending,
      recentWorkouts,
      logging,
      caption,
      readiness,
      chat,
      targetMuscles,
      restNonce,
      restSeconds,
      startRest,
      clearRest,
      refreshBoard,
      markSore,
      markRecovered,
      targetToday,
      clearTargets,
      finishToday,
      resetDemo,
      flexCard,
      dismissFlexCard,
      sessionStarted,
      startProtocolSession,
      selectProtocolDay,
      selectCustomRoutineDay,
      selectedProtocolDay: protocolDayNumber,
      loggedToday,
      activeCustomRoutine,
      sleep,
      setSleep,
      yesterdayWorkout,
      sessionRecap,
      applyPendingDraft,
      applyMissedYesterday,
    }),
    [
      activeCustomRoutine,
      caption,
      chat,
      finishToday,
      logging,
      loggedToday,
      markRecovered,
      markSore,
      pending,
      protocolDayNumber,
      readiness,
      recentWorkouts,
      refreshBoard,
      restNonce,
      restSeconds,
      snapshot,
      startRest,
      targetMuscles,
      targetToday,
      clearTargets,
      clearRest,
      todaySession,
      flexCard,
      dismissFlexCard,
      resetDemo,
      sessionStarted,
      startProtocolSession,
      selectProtocolDay,
      selectCustomRoutineDay,
      sleep,
      setSleep,
      yesterdayWorkout,
      sessionRecap,
      applyPendingDraft,
      applyMissedYesterday,
    ],
  );

  return (
    <TodayBoardContext.Provider value={value}>{children}</TodayBoardContext.Provider>
  );
}

function uniqueMuscles(muscles: MuscleGroup[]): MuscleGroup[] {
  return [...new Set(muscles)];
}

function recapLines(recap: ReturnType<typeof recapAfterSession>): string[] {
  const lines: string[] = [];
  if (recap.isRecovery) {
    lines.push(t("recap.restLogged"));
  } else {
    lines.push(
      t("recap.sessionCounts", {
        lifts: recap.liftCount,
        sets: recap.loggedSetCount,
      }),
    );
  }
  if (recap.volumeKg != null) {
    lines.push(t("recap.volumeMeasured", { kg: recap.volumeKg }));
  }
  for (const change of recap.strength) {
    lines.push(
      t("recap.strengthLine", {
        name: change.name,
        previous: change.previous,
        current: change.current,
      }),
    );
  }
  lines.push(t(recap.nextStepKey, recap.nextStepParams));
  lines.push(...recap.notes.map((note) => t(note)));
  return lines;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Insight timed out")), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

export function useTodayBoard(): TodayBoardValue {
  const context = useContext(TodayBoardContext);
  if (!context) {
    throw new Error("useTodayBoard must be used inside <TodayBoardProvider>");
  }
  return context;
}
