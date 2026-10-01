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
} from "@/lib/coachThread";
import { today } from "@/lib/dates";
import { createId } from "@/lib/id";
import { NEGOTIATE } from "@/lib/negotiate";
import { hasCheckedInOn } from "@/lib/streaks";
import { loadFuelPrompt } from "@/lib/fuel/summary";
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
} from "@/services/ai/todayPlan";
import type { TrainerContext, TrainerRequest, TrainerResponse, TrainerTurn } from "@/services/ai/types";
import { hasTrainingProposal } from "@/services/ai/types";
import {
  clearChatHistory,
  createWorkout,
  fetchChatHistory,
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
import type { CoachMessage, UserProfile, WorkoutWithExercises } from "@/types/database";
import type { ProtocolDay } from "@/services/aiCoach";
import { muscleLabel, type MuscleGroup } from "@/lib/muscles";

export type CheckInHandlers = {
  /** Pending training session — Today shows the finish card. */
  onSessionStarted?: (workout: WorkoutWithExercises) => void;
  /** Workout or rest day actually counted. Today syncs streak + heatmap. */
  onSessionLogged?: (result: LoggedSession) => void;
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
): ChatController {
  const { protocol } = useUserProfile();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [quickReplies, setQuickReplies] = useState<string[]>([]);
  const [isThinking, setIsThinking] = useState(true);
  const [isLogging, setIsLogging] = useState(false);
  const [threadKey, setThreadKey] = useState(0);
  const [threadReady, setThreadReady] = useState(false);
  const history = useRef<TrainerTurn[]>([]);
  const opened = useRef(false);
  const inflight = useRef(false);
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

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
    void loadPersistedHistory(profile.id).then((rows) => {
      if (cancelled) return;
      if (rows.length > 0) {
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
    });
    return () => {
      cancelled = true;
    };
  }, [profile?.id, threadKey]);

  const run = useCallback(
    async (userText: string | null) => {
      if (!snapshot || !profile || inflight.current) return;
      inflight.current = true;
      setIsThinking(true);
      let context: TrainerContext | null = null;

      try {
        const recent = await fetchRecentWorkouts(profile.id, SESSION_HISTORY_LIMIT);
        const [fuel, night] = await Promise.all([
          loadFuelPrompt(profile),
          readSleepCheck(profile.id),
        ]);
        const spoken = userText ?? null;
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
        );
        commitTurn(spoken, response, setMessages, setQuickReplies, history);
        void persistTurn(profile.id, "assistant", response.message);
      } catch (error) {
        const detail =
          error instanceof TrainerError
            ? error.message
            : error instanceof Error
              ? error.message
              : "unknown error";
        const fallback = context ? describeTodayPlan(context.today_plan) : "";
        const parseFail = /missing a message|did not contain JSON|non-object/i.test(
          detail,
        );
        setMessages((current) => [
          ...current,
          parseFail && fallback
            ? notice(fallback)
            : errorNotice(`Couldn't reach trainer: ${detail}`),
        ]);
      } finally {
        inflight.current = false;
        setIsThinking(false);
      }
    },
    [profile, protocol, selectedProtocolDay, snapshot, targetMuscles],
  );

  useEffect(() => {
    if (!threadReady || !boardReady || !snapshot || !profile || opened.current) return;
    opened.current = true;
    if (sessionPending) {
      setIsThinking(false);
      setQuickReplies([
        "Looks good, let's go",
        "Swap the main lift",
        "I need a rest day",
      ]);
      setMessages([
        queuedOpener(snapshot, targetMuscles, todayWorkout, protocol, selectedProtocolDay),
      ]);
      return;
    }
    void run(null);
  }, [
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
    const line = `You pinned ${joinAnd(targetMuscles.map((muscle) => muscleLabel(muscle).toLowerCase()))} on the avatar. I'll load those on the next plan unless they're still cooked.`;
    setMessages((current) => {
      const without = current.filter((message) => !message.text.startsWith("You pinned "));
      const last = without[without.length - 1];
      if (last?.text === line) return current;
      return [...without, notice(line)];
    });
  }, [targetMuscles]);

  const send = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || isThinking || isLogging) return;

    setMessages((current) => [...current, visibleUser(trimmed)]);
    if (profile) void persistTurn(profile.id, "user", trimmed);

    if (
      sessionPending &&
      /\blooks good\b|\blet'?s go\b/i.test(trimmed)
    ) {
      setMessages((current) => [
        ...current,
        notice(
          "It's on Today. Finish is the check-in — that's when the streak and the Flex Card land.",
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
          notice("Already logged today. The streak is safe — no need to check in twice."),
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
            ? `I couldn't save that session: ${error.message}`
            : "I couldn't save that session. Try again.",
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
    send(NEGOTIATE.notThis);
  };

  const offerEasierPlan = useCallback((draft: WorkoutDraft) => {
    if (draft.exercises.length === 0) return;
    const message: ChatMessage = {
      id: createId(),
      role: "assistant",
      text: "Rough night. One set comes off the first lift. Same exercises, same day.",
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
    const day = `Day ${streak.current_streak}`;
    const text = rest
      ? streak.incremented
        ? `Rest day counted. ${day}. That's the whole point — rest isn't a break in the chain.`
        : `Rest day logged. ${day} was already counted — checking in twice doesn't inflate it.`
      : streak.incremented
        ? `Logged. ${day}. That's the Flex Card — share it if you want.`
        : `Logged. ${day} was already counted today.`;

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
) {
  const assistantText = response.message;
  const next: TrainerTurn[] = [];
  if (userText) next.push({ role: "user", content: userText });
  next.push({ role: "assistant", content: assistantText });
  history.current = [...history.current, ...next].slice(-COACH_HISTORY_MAX);

  setQuickReplies(response.quick_replies);
  setMessages((current) => [...current, visibleAssistant(response)]);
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
        ? "Replaced. Finish on Today — that's the Flex Card."
        : "Queued. Finish on Today — that's when the streak and the Flex Card land.",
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
): ChatMessage {
  const hot = snapshot.heated
    .slice(0, 2)
    .map((state) => muscleLabel(state.muscle_group).toLowerCase());
  const asked = targets
    .slice(0, 3)
    .map((muscle) => muscleLabel(muscle).toLowerCase());
  const heat = hot.length
    ? `${joinAnd(hot)} ${hot.length > 1 ? "are" : "is"} still red.`
    : "You're looking recovered.";
  const day = protocol?.split.find((entry) => entry.day === selectedDay) ?? null;
  const title = day ? `Day ${day.day} ${day.title}` : null;
  const lifts = (workout?.exercises ?? [])
    .map((exercise) => exercise.exercise_name)
    .filter(Boolean)
    .slice(0, 6);
  let plan: string;
  if (lifts.length > 0) {
    const listed = joinAnd(lifts);
    plan = title ? ` ${title} is on Today: ${listed}.` : ` ${listed} is on Today.`;
  } else if (title) {
    plan = ` ${title} is the plan on Today.`;
  } else if (asked.length > 0) {
    plan = ` You asked for ${joinAnd(asked)}.`;
  } else {
    plan = " Today's session is on the Today tab.";
  }
  const pins =
    asked.length > 0 && lifts.length > 0 ? ` You pinned ${joinAnd(asked)}.` : "";
  return notice(
    `${heat}${plan}${pins} Finish on Today when you're done — that's the Flex Card.`,
  );
}

function joinAnd(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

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
  const day = `Day ${streak.current_streak}`;
  const text = rest
    ? streak.incremented
      ? `Rest day counted. ${day}. That's the whole point — rest isn't a break in the chain.`
      : `Rest day logged. ${day} was already counted — checking in twice doesn't inflate it.`
    : streak.incremented
      ? `Logged. ${day}. That's the Flex Card — share it if you want.`
      : `Logged. ${day} was already counted today.`;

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
      await clearCoachThread(userId);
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
): Promise<void> {
  try {
    await saveMessage(userId, role, content);
  } catch {
    // The bubble is already on screen; persistence retries on the next turn.
  }
}
