import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { useAuth } from "@/hooks/useAuth";
import { useUserProfile } from "@/hooks/UserProfileProvider";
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
import { readTodayTargets, writeTodayTargets } from "@/lib/todayTargets";
import { clearSleepCheck, readSleepCheck, writeSleepCheck, type SleepNight } from "@/lib/sleepCheck";
import { generateFlexCardInsight, type ProtocolDay } from "@/services/aiCoach";
import {
  createWorkout,
  fetchFatigueSnapshot,
  fetchRecentWorkouts,
  fetchTodayWorkout,
  patchMuscleStates,
  resetMockDatabase,
  type FatigueSnapshot,
} from "@/services/database";
import {
  finishSession,
  SESSION_HISTORY_LIMIT,
  type LoggedSession,
} from "@/services/sessionLog";
import type { ChatController } from "@/types/chat";
import type { WorkoutWithExercises } from "@/types/database";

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
  startRest: () => void;
  clearRest: () => void;
  refreshBoard: () => Promise<void>;
  markSore: (muscles: MuscleGroup[]) => Promise<void>;
  markRecovered: (muscles: MuscleGroup[]) => Promise<void>;
  targetToday: (muscles: MuscleGroup[]) => void;
  clearTargets: () => void;
  finishToday: (logs?: ExerciseLog[], feedback?: string | null) => Promise<void>;
  resetDemo: () => Promise<void>;
  flexCard: FlexCardData | null;
  dismissFlexCard: () => void;
  sessionStarted: boolean;
  startProtocolSession: () => void;
  selectProtocolDay: (day: ProtocolDay) => void;
  selectedProtocolDay: number;
  loggedToday: boolean;
  sleep: SleepNight | null;
  setSleep: (night: SleepNight) => void;
};

const TodayBoardContext = createContext<TodayBoardValue | null>(null);

/**
 * Shared Today + Coach state. Accepting a session in chat must surface the
 * finish card on Today, and finishing on Today must notify the coach thread.
 */
export function TodayBoardProvider({ children }: { children: ReactNode }) {
  const { session, profile, applyStreak, refreshProfile } = useAuth();
  const { bio, protocol } = useUserProfile();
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
  const [sessionStarted, setSessionStarted] = useState(false);
  const [selectedProtocolDay, setSelectedProtocolDay] = useState(1);
  const [sleep, setSleepState] = useState<SleepNight | null>(null);
  const queueing = useRef(false);
  const pickingDay = useRef(false);

  const clearRest = useCallback(() => {
    setRestNonce(0);
  }, []);

  const startRest = useCallback(() => {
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
  }, [session]);

  useEffect(() => {
    void refreshBoard();
  }, [refreshBoard]);

  useEffect(() => {
    if (
      !session ||
      !boardReady ||
      !protocol ||
      queueing.current ||
      pickingDay.current ||
      todaySession
    ) {
      return;
    }

    const day = activeProtocolDay(protocol, recentWorkouts);
    const avoid =
      snapshot?.states
        .filter((state) => state.fatigue_level > FATIGUE.AI_AVOID)
        .map((state) => state.muscle_group) ?? [];

    queueing.current = true;
    void createWorkout(
      session.userId,
      retargetProtocolDraft(day, targetMuscles, avoid),
    )
      .then((workout) => {
        setTodaySession(workout);
        setSelectedProtocolDay(day.day);
      })
      .finally(() => {
        queueing.current = false;
      });
  }, [boardReady, protocol, recentWorkouts, session, snapshot, targetMuscles, todaySession]);

  useEffect(() => {
    if (!protocol || pickingDay.current) return;
    if (!todaySession) {
      setSelectedProtocolDay(activeProtocolDay(protocol, recentWorkouts).day);
      return;
    }
    const match = matchingProtocolDay(todaySession, protocol);
    if (match) setSelectedProtocolDay(match.day);
  }, [protocol, recentWorkouts, todaySession]);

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

  const protocolDayNumber =
    protocol && selectedProtocolDay >= 1 && selectedProtocolDay <= 3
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
    },
    todaySession?.status === "Pending",
    targetMuscles,
    boardReady,
    todaySession,
    protocolDayNumber,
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
      if (!protocol || todaySession?.status !== "Pending") return;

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
      ).then((workout) => {
        setTodaySession(workout);
      });
    },
    [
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
        .finally(() => {
          pickingDay.current = false;
        });
    },
    [session, snapshot, targetMuscles, todaySession],
  );

  const dismissFlexCard = useCallback(() => {
    setFlexCard(null);
  }, []);

  const finishToday = useCallback(
    async (logs: ExerciseLog[] = [], feedback: string | null = null) => {
      if (!session || !todaySession || todaySession.status === "Completed" || logging) {
        return;
      }
      clearRest();
      setLogging(true);
      try {
        const result = await finishSession(session.userId, todaySession, logs, feedback);
        await applyLogged(result);
        const card = toFlexCardData(
          result.workout,
          result.snapshot,
          result.streak.current_streak,
          snapshot,
        );
        const logged = uniqueMuscles([...card.frontMuscles, ...card.backMuscles]);
        if (bio) {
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
        setFlexCard(card);
        setSessionStarted(false);
        chat.noteLogged?.(result);
      } finally {
        setLogging(false);
      }
    },
    [applyLogged, bio, chat, clearRest, logging, session, snapshot, todaySession],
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
      return `Targeting ${names.join(", ")} today.`;
    }
    if (!snapshot || snapshot.heated.length === 0) {
      return "All groups recovered — ready to train.";
    }
    const names = snapshot.heated
      .slice(0, 2)
      .map((state) => muscleLabel(state.muscle_group).toLowerCase());
    return `${names.join(" and ")} still hot. Training around them today.`;
  }, [snapshot, targetMuscles]);

  const readiness = snapshot ? Math.round(100 - snapshot.averageFatigue) : null;
  const pending = todaySession?.status === "Pending" ? todaySession : null;
  const loggedToday = todaySession?.status === "Completed";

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
      selectedProtocolDay: protocolDayNumber,
      loggedToday,
      sleep,
      setSleep,
    }),
    [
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
      sleep,
      setSleep,
    ],
  );

  return (
    <TodayBoardContext.Provider value={value}>{children}</TodayBoardContext.Provider>
  );
}

function uniqueMuscles(muscles: MuscleGroup[]): MuscleGroup[] {
  return [...new Set(muscles)];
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
