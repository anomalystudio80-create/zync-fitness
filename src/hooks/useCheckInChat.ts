import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from "react";

import { useUserProfile } from "@/hooks/UserProfileProvider";
import { useCoachStyle } from "@/services/deviceStores";
import {
  clearCoachThread,
  chatHistoryRolledOver,
  COACH_HISTORY_MAX,
  COACH_MESSAGES_MAX,
  newDayNotice,
  newDayTurn,
  persistableThreadMessages,
  readCoachThread,
  rowsToChatMessages,
  rowsToTrainerTurns,
  writeCoachThread,
} from "@/lib/coachThread";
import { addDays, today } from "@/lib/dates";
import { createId } from "@/lib/id";
import { intelligenceFromFuelLogs } from "@/lib/macroIntelligence";
import { intelligenceFromLogs } from "@/lib/muscleIntelligence";
import { hasCheckedInOn } from "@/lib/streaks";
import { loadFuelPrompt } from "@/lib/fuel/summary";
import { verifiedObservationsForCoach } from "@/lib/nutritionIntelligence/coachObservations";
import { n1EventsFromFuel } from "@/lib/nutritionIntelligence/fromFuel";
import { computeNutritionInsights } from "@/lib/nutritionIntelligence/insights";
import { readCalorieVisibility } from "@/lib/nutritionIntelligence/prefs";
import { readSleepCheck } from "@/lib/sleepCheck";
import {
  buildTrainerContext,
  completeCheckIn,
  currentTrainerEngine,
  toWorkoutDraft,
  TrainerError,
} from "@/services/ai";
import { rememberLoggedSession } from "@/services/ai/loggedTurn";
import {
  describeTodayPlan,
  groundTrainerReply,
  isConfirmGo,
} from "@/services/ai/todayPlan";
import type { TrainerContext, TrainerRequest, TrainerResponse, TrainerTurn } from "@/services/ai/types";
import { hasTrainingProposal } from "@/services/ai/types";
import {
  clearChatHistory,
  createWorkout,
  fetchChatHistory,
  fetchFuelEntriesInRange,
  fetchFuelTarget,
  fetchCompletedWorkoutSets,
  fetchMuscleIntelligenceEvents,
  fetchRecentWorkouts,
  saveMessage,
  type FatigueSnapshot,
} from "@/services/database";
import {
  finishSession,
  SESSION_HISTORY_LIMIT,
  type LoggedSession,
} from "@/services/sessionLog";
import type { WorkoutDraft } from "@/services/backendTypes";
import type { ChatController, ChatMessage } from "@/types/chat";
import type {
  CoachMessage,
  UserProfile,
  WorkoutWithExercises,
} from "@/types/database";
import type { ProtocolDay } from "@/services/aiCoach";
import { muscleLabel, type MuscleGroup } from "@/lib/muscles";
import {
  activeRoutineDay,
  matchingRoutineDay,
  routineDayMuscleGroups,
  type CustomRoutine,
} from "@/lib/routines";
import { t } from "@/i18n";
import { router } from "expo-router";
import { trackPaywallEvent } from "@/lib/paywallEvents";
import { useSubscription } from "@/lib/subscription";

export type CheckInHandlers = {
  /** Pending training session — Today shows the finish card. */
  onSessionStarted?: (workout: WorkoutWithExercises) => void;
  /** Workout or rest day actually counted. Today syncs streak + heatmap. */
  onSessionLogged?: (result: LoggedSession) => void;
  /** Board fetch failed — retry refreshBoard instead of sitting on typing. */
  onBoardRetry?: () => Promise<void>;
};

/**
 * Daily check-in. Accepting a workout queues it; finishing (or checking in
 * rest) is what calls `recordStreakCheckin`.
 */
export function useCheckInChat(
  snapshot: FatigueSnapshot | null,
  profile: UserProfile | null,
  handlers: CheckInHandlers = {},
  sessionPending = false,
  targetMuscles: MuscleGroup[] = [],
  boardReady = false,
  todayWorkout: WorkoutWithExercises | null = null,
  selectedProtocolDay = 1,
  activeCustomRoutine: CustomRoutine | null = null,
): ChatController {
  const { protocol } = useUserProfile();
  const coachStyle = useCoachStyle();
  const { markCoachQuotaExhausted } = useSubscription();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [quickReplies, setQuickReplies] = useState<string[]>([]);
  const [isThinking, setIsThinking] = useState(true);
  const [isLogging, setIsLogging] = useState(false);
  const [threadKey, setThreadKey] = useState(0);
  const [threadReady, setThreadReady] = useState(false);
  const history = useRef<TrainerTurn[]>([]);
  const opened = useRef(false);
  const inflight = useRef(false);
  const lastFailed = useRef<{ text: string | null } | null>(null);
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;
  const messagesRef = useRef<ChatMessage[]>([]);
  messagesRef.current = messages;
  const quickRepliesRef = useRef<string[]>([]);
  quickRepliesRef.current = quickReplies;

  useEffect(() => {
    let cancelled = false;
    setMessages([]);
    setQuickReplies([]);
    history.current = [];
    opened.current = false;
    if (!profile) {
      setThreadReady(true);
      return;
    }
    setThreadReady(false);
    void (async () => {
      const stored = await readCoachThread(profile.id);
      const rows = await loadPersistedHistory(profile.id);
      if (cancelled) return;
      if (stored && stored.messages.length > 0) {
        const rolled = stored.date !== today();
        setMessages(rolled ? [...stored.messages, newDayNotice()] : stored.messages);
        history.current = (
          rolled ? [...stored.history, newDayTurn()] : stored.history
        ).slice(-COACH_HISTORY_MAX);
        if (stored.quickReplies.length > 0) setQuickReplies(stored.quickReplies);
        opened.current = true;
        setIsThinking(false);
      } else if (rows.length > 0) {
        const rolled = chatHistoryRolledOver(rows);
        setMessages(
          rolled
            ? [...rowsToChatMessages(rows), newDayNotice()]
            : rowsToChatMessages(rows),
        );
        history.current = (
          rolled
            ? [...rowsToTrainerTurns(rows), newDayTurn()]
            : rowsToTrainerTurns(rows)
        ).slice(-COACH_HISTORY_MAX);
        opened.current = true;
        setIsThinking(false);
      }
      setThreadReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [profile?.id, threadKey]);

  useEffect(() => {
    if (!profile || !threadReady || messages.length === 0) return;
    void writeCoachThread(profile.id, {
      messages,
      history: history.current,
      quickReplies,
    }).catch(() => undefined);
  }, [messages, profile, quickReplies, threadReady]);

  const run = useCallback(
    async (userText: string | null) => {
      if (!snapshot || !profile || inflight.current) return;
      inflight.current = true;
      setIsThinking(true);
      let context: TrainerContext | null = null;
      const spoken = userText ?? null;

      try {
        const recent = await fetchRecentWorkouts(profile.id, SESSION_HISTORY_LIMIT);
        const fuelFrom = addDays(today(), -20);
        const [fuel, night, setRows, fuelEntries, fuelTarget, persistedEvents, calorieMode] =
          await Promise.all([
            loadFuelPrompt(profile),
            readSleepCheck(profile.id),
            fetchCompletedWorkoutSets(recent),
            fetchFuelEntriesInRange(profile.id, fuelFrom, today()),
            fetchFuelTarget(profile.id),
            fetchMuscleIntelligenceEvents(profile.id).catch(() => []),
            readCalorieVisibility(profile.id),
          ]);
        const outgoing: TrainerTurn[] = [...history.current];
        if (spoken) {
          outgoing.push({
            role: "user",
            content: withTargetContext(spoken, targetMuscles),
          });
        }
        context = buildTrainerContext(
          profile,
          snapshot,
          recent,
          targetMuscles,
          protocol,
          fuel,
          night,
          selectedProtocolDay,
          coachStyle.tone,
          customPlanDay(activeCustomRoutine, todayWorkout, selectedProtocolDay, recent),
          intelligenceFromLogs({
            userId: profile.id,
            workouts: recent,
            sets: setRows,
            persistedEvents,
            states: snapshot.states,
            objective: profile.objective,
            experience: profile.experience,
          }),
          intelligenceFromFuelLogs({
            userId: profile.id,
            entries: fuelEntries,
            target: fuelTarget,
            objective: profile.objective,
            profile: {
              biological_sex: profile.biological_sex,
              age: profile.age,
              height_cm: profile.height_cm,
              weight_kg: profile.weight_kg,
            },
          }),
          verifiedObservationsForCoach({
            insights: computeNutritionInsights({
              userId: profile.id,
              events: n1EventsFromFuel({
                userId: profile.id,
                entries: fuelEntries,
                target: fuelTarget,
              }),
              localDate: today(),
              objective: profile.objective,
              calorieVisibilityMode: calorieMode,
            }),
            mode: calorieMode,
          }),
          calorieMode,
        );
        const request: TrainerRequest = {
          context,
          // Full persisted thread — never just the latest bubble.
          messages: outgoing.slice(-COACH_HISTORY_MAX),
        };

        const response = groundTrainerReply(
          await completeCheckIn(request),
          spoken,
          context.today_plan,
          { sessionMinutes: context.session_minutes },
        );
        lastFailed.current = null;
        const assistant = commitTurn(spoken, response, setMessages, setQuickReplies, history);
        void persistTurn(profile.id, "assistant", response.message, {
          messages: [...messagesRef.current, assistant],
          history: history.current,
          quickReplies: response.quick_replies,
          proposal: assistant.proposal,
        });
      } catch (error) {
        lastFailed.current = { text: spoken };
        if (error instanceof TrainerError && error.kind === "premium-required") {
          // Server says the free Coach is used up: open the framed paywall, not a raw error.
          void markCoachQuotaExhausted();
          setMessages((current) => [...current, notice(t("chat.coachLimit"))]);
          trackPaywallEvent("coach_limit_hit", { source: "server" });
          router.push({ pathname: "/paywall", params: { moment: "coach-limit" } });
          return;
        }
        if (error instanceof TrainerError && error.kind === "rate-limited") {
          setMessages((current) => [...current, errorNotice(t("chat.rateLimited"))]);
          return;
        }
        const detail =
          error instanceof TrainerError
            ? error.message
            : error instanceof Error
              ? error.message
              : t("chat.unknownError");
        const fallback = context ? describeTodayPlan(context.today_plan) : "";
        const parseFail = /missing a message|did not contain JSON|non-object/i.test(
          detail,
        );
        setMessages((current) => [
          ...current,
          parseFail && fallback
            ? notice(fallback)
            : errorNotice(t("chat.unreachableFriendly")),
        ]);
      } finally {
        inflight.current = false;
        setIsThinking(false);
      }
    },
    [
      activeCustomRoutine,
      coachStyle.tone,
      markCoachQuotaExhausted,
      profile,
      protocol,
      selectedProtocolDay,
      snapshot,
      targetMuscles,
      todayWorkout,
    ],
  );

  useEffect(() => {
    if (!threadReady || !boardReady || !profile || opened.current) return;
    if (!snapshot) {
      // refreshBoard recovered from a failed fetch — stop "typing..." and offer retry.
      setIsThinking(false);
      lastFailed.current = { text: null };
      setMessages((current) =>
        current.some((message) => message.kind === "error")
          ? current
          : [...current, errorNotice(t("chat.unreachableFriendly"))],
      );
      return;
    }
    opened.current = true;
    if (sessionPending) {
      setIsThinking(false);
      setQuickReplies([
        t("chat.qr.go"),
        t("chat.qr.swap"),
        t("chat.qr.rest"),
      ]);
      setMessages([
        queuedOpener(
          snapshot,
          targetMuscles,
          todayWorkout,
          protocol,
          selectedProtocolDay,
          activeCustomRoutine,
        ),
      ]);
      return;
    }
    setMessages((current) => current.filter((message) => message.kind !== "error"));
    void run(null);
  }, [
    activeCustomRoutine,
    boardReady,
    profile,
    protocol,
    run,
    selectedProtocolDay,
    sessionPending,
    snapshot,
    targetMuscles,
    threadKey,
    threadReady,
    todayWorkout,
  ]);

  useEffect(() => {
    if (!sessionPending || !snapshot || !opened.current) return;
    setMessages((current) => {
      if (current.length !== 1) return current;
      const [first] = current;
      if (!first || first.role !== "assistant" || first.proposal) return current;
      const next = queuedOpener(
        snapshot,
        targetMuscles,
        todayWorkout,
        protocol,
        selectedProtocolDay,
      );
      if (first.text === next.text) return current;
      return [next];
    });
  }, [protocol, selectedProtocolDay, sessionPending, snapshot, targetMuscles, todayWorkout]);

  useEffect(() => {
    if (!opened.current) return;
    if (targetMuscles.length === 0) return;
    const line = t("chat.pinned", { names: joinAnd(targetMuscles.map((muscle) => muscleLabel(muscle).toLowerCase())) });
    setMessages((current) => {
      const without = current.filter(
        (message) => !PINNED_PREFIXES.some((prefix) => message.text.startsWith(prefix)),
      );
      const last = without[without.length - 1];
      if (last?.text === line) return current;
      return [...without, notice(line)];
    });
  }, [targetMuscles]);

  const send = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || isThinking || isLogging) return;

    const userMsg = visibleUser(trimmed);
    setMessages((current) => [...current, userMsg]);
    if (profile) {
      void persistTurn(profile.id, "user", trimmed, {
        messages: [...messagesRef.current, userMsg],
        history: history.current,
        quickReplies: quickRepliesRef.current,
      });
    }

    if (sessionPending && isConfirmGo(trimmed)) {
      setMessages((current) => [
        ...current,
        notice(
          t("chat.onToday"),
        ),
      ]);
      return;
    }

    void run(trimmed);
  };

  const acceptProposal = async (message: ChatMessage) => {
    if (!profile || !message.proposal || isLogging) return;
    if ((message.proposalState ?? "open") !== "open") return;

    setIsLogging(true);
    try {
      if (hasCheckedInOn(profile)) {
        setMessages((current) => [
          ...current,
          notice(t("chat.alreadyLogged")),
        ]);
        return;
      }

      const workout = await createWorkout(profile.id, {
        ...message.proposal,
        date: today(),
        status: "Pending",
      });

      if (message.proposal.type === "Active Recovery") {
        const result = await finishSession(profile.id, workout);
        history.current = rememberLoggedSession(history.current, result);
        setMessages((current) => [
          ...withoutQueued(markAllProposals(current, message.id, "logged")),
          loggedNotice(result),
        ]);
        handlersRef.current.onSessionLogged?.(result);
        return;
      }

      setMessages((current) => [
        ...withoutQueued(markAllProposals(current, message.id, "started")),
        queuedNotice(sessionPending),
      ]);
      handlersRef.current.onSessionStarted?.(workout);
    } catch (error) {
      setMessages((current) => [
        ...current,
        notice(
          error instanceof Error
            ? t("chat.saveFailedDetail", { detail: error.message })
            : t("chat.saveFailed"),
        ),
      ]);
    } finally {
      setIsLogging(false);
    }
  };

  const declineProposal = (message: ChatMessage) => {
    if (isThinking || isLogging || (message.proposalState ?? "open") !== "open") {
      return;
    }
    if (message.proposalKind === "ease") {
      setMessages((current) =>
        current.map((row) =>
          row.id === message.id ? { ...row, proposalState: "replaced" as const } : row,
        ),
      );
      return;
    }
    send(t("chat.notThis"));
  };

  const offerEasierPlan = useCallback((draft: WorkoutDraft) => {
    if (draft.exercises.length === 0) return;
    const message: ChatMessage = {
      id: createId(),
      role: "assistant",
      text: t("chat.roughNight"),
      createdAt: new Date().toISOString(),
      proposal: draft,
      proposalState: "open",
      proposalKind: "ease",
    };
    setMessages((current) => [
      ...current.map((row) =>
        row.proposal && (row.proposalState ?? "open") === "open"
          ? { ...row, proposalState: "replaced" as const }
          : row,
      ),
      message,
    ]);
  }, []);

  const noteLogged: ChatController["noteLogged"] = (result) => {
    history.current = rememberLoggedSession(history.current, result);
    const { streak, workout } = result;
    const rest = workout.type === "Active Recovery";
    const day = t("common.day", { n: streak.current_streak });
    const text = rest
      ? streak.incremented
        ? t("chat.restCounted", { day })
        : t("chat.restAlready", { day })
      : streak.incremented
        ? t("chat.loggedFlex", { day })
        : t("chat.loggedAlready", { day });

    setMessages((current) => [
      ...withoutQueued(
        current.map((message) =>
          message.proposal ? { ...message, proposalState: "logged" as const } : message,
        ),
      ),
      notice(text),
    ]);
  };

  const resetThread = () => {
    const userId = profile?.id;
    opened.current = false;
    inflight.current = false;
    history.current = [];
    setMessages([]);
    setQuickReplies([]);
    setIsThinking(true);
    setIsLogging(false);
    void (async () => {
      if (userId) {
        await Promise.all([
          clearChatHistory(userId).catch(() => undefined),
          clearCoachThread(userId),
        ]);
      }
      setThreadKey((current) => current + 1);
    })();
  };

  return {
    messages,
    isThinking,
    isLogging,
    quickReplies,
    send,
    retryLast: () => {
      if (!snapshot) {
        void handlersRef.current.onBoardRetry?.();
        return;
      }
      const failed = lastFailed.current;
      if (!failed) return;
      lastFailed.current = null;
      void run(failed.text);
    },
    acceptProposal,
    declineProposal,
    offerEasierPlan,
    noteLogged,
    resetThread,
    sessionPending,
    checkedInToday: hasCheckedInOn(profile),
    engine: currentTrainerEngine(),
  };
}

function commitTurn(
  userText: string | null,
  response: TrainerResponse,
  setMessages: Dispatch<SetStateAction<ChatMessage[]>>,
  setQuickReplies: Dispatch<SetStateAction<string[]>>,
  history: MutableRefObject<TrainerTurn[]>,
): ChatMessage {
  const assistantText = response.message;
  const next: TrainerTurn[] = [];
  if (userText) next.push({ role: "user", content: userText });
  next.push({ role: "assistant", content: assistantText });
  history.current = [...history.current, ...next].slice(-COACH_HISTORY_MAX);

  const assistant = visibleAssistant(response);
  setQuickReplies(response.quick_replies);
  setMessages((current) => [...current, assistant]);
  return assistant;
}

function markAllProposals(
  messages: ChatMessage[],
  acceptedId: string,
  acceptedState: NonNullable<ChatMessage["proposalState"]>,
): ChatMessage[] {
  return messages.map((message) => {
    if (!message.proposal) return message;
    if (message.id === acceptedId) return { ...message, proposalState: acceptedState };
    if (message.proposalState === "logged") return message;
    return { ...message, proposalState: "replaced" as const };
  });
}

function withoutQueued(messages: ChatMessage[]): ChatMessage[] {
  return messages.filter((message) => message.kind !== "queued");
}

function queuedNotice(replacing: boolean): ChatMessage {
  return {
    ...notice(
      replacing
        ? t("chat.replaced")
        : t("chat.queued"),
    ),
    kind: "queued",
  };
}

function queuedOpener(
  snapshot: FatigueSnapshot,
  targets: MuscleGroup[],
  workout: WorkoutWithExercises | null,
  protocol: { split: ProtocolDay[] } | null,
  selectedDay: number,
  customRoutine: CustomRoutine | null = null,
): ChatMessage {
  const hot = snapshot.heated
    .slice(0, 2)
    .map((state) => muscleLabel(state.muscle_group).toLowerCase());
  const asked = targets
    .slice(0, 3)
    .map((muscle) => muscleLabel(muscle).toLowerCase());
  const heat = hot.length
    ? t("chat.stillRed", { names: joinAnd(hot), count: hot.length })
    : t("chat.recovered");
  const customDay =
    customRoutine && workout
      ? matchingRoutineDay(workout, customRoutine)
      : customRoutine
        ? customRoutine.days.find((entry) => entry.day === selectedDay) ?? null
        : null;
  const day = customDay
    ? null
    : (protocol?.split.find((entry) => entry.day === selectedDay) ?? null);
  const title = customDay
    ? `${t("common.day", { n: customDay.day })} ${customDay.name}`
    : day
      ? `${t("common.day", { n: day.day })} ${day.title}`
      : null;
  const lifts = (workout?.exercises ?? [])
    .map((exercise) => exercise.exercise_name)
    .filter(Boolean)
    .slice(0, 6);
  let plan: string;
  if (lifts.length > 0) {
    const listed = joinAnd(lifts);
    plan = title
      ? ` ${t("chat.planTitled", { title, listed })}`
      : ` ${t("chat.planListed", { listed })}`;
  } else if (title) {
    plan = ` ${t("chat.planTitle", { title })}`;
  } else if (asked.length > 0) {
    plan = ` ${t("chat.planAsked", { names: joinAnd(asked) })}`;
  } else {
    plan = ` ${t("chat.planDefault")}`;
  }
  const pins =
    asked.length > 0 && lifts.length > 0 ? ` ${t("chat.pinsShort", { names: joinAnd(asked) })}` : "";
  return notice(
    `${heat}${plan}${pins} ${t("chat.finishOnToday")}`,
  );
}

function customPlanDay(
  routine: CustomRoutine | null,
  workout: WorkoutWithExercises | null,
  selectedDay: number,
  recent: WorkoutWithExercises[],
) {
  if (!routine) return null;
  const day =
    (workout ? matchingRoutineDay(workout, routine) : null) ??
    routine.days.find((entry) => entry.day === selectedDay) ??
    activeRoutineDay(routine, recent);
  return {
    day: day.day,
    title: day.name,
    focusMuscles: routineDayMuscleGroups(day),
    otherTitles: routine.days
      .filter((entry) => entry.day !== day.day)
      .map((entry) => entry.name),
  };
}

function joinAnd(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} ${t("common.and")} ${names[names.length - 1]}`;
}

const PINNED_PREFIXES = ["You pinned ", "Marcaste "];

function visibleUser(text: string): ChatMessage {
  return {
    id: createId(),
    role: "user",
    text,
    createdAt: new Date().toISOString(),
  };
}

function visibleAssistant(response: TrainerResponse): ChatMessage {
  return {
    id: createId(),
    role: "assistant",
    text: response.message,
    createdAt: new Date().toISOString(),
    proposal: hasTrainingProposal(response) ? toWorkoutDraft(response) : undefined,
    proposalState: hasTrainingProposal(response) ? "open" : undefined,
  };
}

function withTargetContext(text: string, targets: MuscleGroup[]): string {
  if (targets.length === 0) return text;
  const names = targets.map((muscle) => muscleLabel(muscle)).join(", ");
  return `${text}\n\n[App state — the athlete did not type this. Avatar targets today: ${names}. You already know these groups. Never say you cannot see the avatar.]`;
}

function notice(text: string): ChatMessage {
  return {
    id: createId(),
    role: "assistant",
    text,
    createdAt: new Date().toISOString(),
  };
}

function errorNotice(text: string): ChatMessage {
  return {
    ...notice(text),
    kind: "error",
  };
}

function loggedNotice(result: LoggedSession): ChatMessage {
  const { streak, workout } = result;
  const rest = workout.type === "Active Recovery";
  const day = t("common.day", { n: streak.current_streak });
  const text = rest
    ? streak.incremented
      ? t("chat.restCounted", { day })
      : t("chat.restAlready", { day })
    : streak.incremented
      ? t("chat.loggedFlex", { day })
      : t("chat.loggedAlready", { day });

  return notice(text);
}

async function loadPersistedHistory(userId: string): Promise<CoachMessage[]> {
  try {
    const rows = await fetchChatHistory(userId, COACH_MESSAGES_MAX);
    if (rows.length > 0) return rows;
  } catch {
    // `messages` missing until 0004 is applied — use the local thread.
  }

  const stored = await readCoachThread(userId);
  if (!stored || stored.messages.length === 0) return [];

  const persistable = persistableThreadMessages(stored.messages);
  for (const message of persistable) {
    try {
      await saveMessage(userId, message.role, message.text);
    } catch {
      break;
    }
  }

  try {
    const migrated = await fetchChatHistory(userId, COACH_MESSAGES_MAX);
    if (migrated.length > 0) {
      // Keep the local thread — it holds proposal cards SQL content cannot restore.
      return migrated;
    }
  } catch {
    // Keep serving the local thread until the table exists.
  }

  return persistable.map((message) => ({
    id: message.id,
    user_id: userId,
    role: message.role,
    content: message.text,
    created_at: message.createdAt,
  }));
}

async function persistTurn(
  userId: string,
  role: CoachMessage["role"],
  content: string,
  thread?: {
    messages: ChatMessage[];
    history: TrainerTurn[];
    quickReplies: string[];
    proposal?: ChatMessage["proposal"];
  },
): Promise<void> {
  try {
    await saveMessage(userId, role, content);
  } catch {
    // The bubble is already on screen; persistence retries on the next turn.
  }
  if (!thread) return;
  try {
    const messages = thread.proposal
      ? thread.messages.map((message) =>
          message.role === "assistant" &&
          message.text === content &&
          !message.proposal
            ? { ...message, proposal: thread.proposal, proposalState: "open" as const }
            : message,
        )
      : thread.messages;
    await writeCoachThread(userId, {
      messages,
      history: thread.history,
      quickReplies: thread.quickReplies,
    });
  } catch {
    // Proposal metadata lives in the local thread; retry on the next turn.
  }
}
