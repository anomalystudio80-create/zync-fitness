import AsyncStorage from "@react-native-async-storage/async-storage";

import { formatHudDate, toDateString, today } from "@/lib/dates";
import type { TrainerTurn } from "@/services/ai/types";
import type { ChatMessage, ProposalState } from "@/types/chat";
import type { CoachMessage, DateString } from "@/types/database";

const KEY = (userId: string) => `zync.coachThread.v1.${userId}`;

export const COACH_HISTORY_MAX = 24;
export const COACH_MESSAGES_MAX = 80;

export type StoredCoachThread = {
  date: DateString;
  messages: ChatMessage[];
  history: TrainerTurn[];
  quickReplies: string[];
};

export async function readCoachThread(
  userId: string,
): Promise<StoredCoachThread | null> {
  const raw = await AsyncStorage.getItem(KEY(userId));
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<StoredCoachThread>;
    const messages = asMessages(parsed.messages);
    const history = asTurns(parsed.history);
    if (messages.length === 0 && history.length === 0) return null;
    return {
      date: typeof parsed.date === "string" ? parsed.date : today(),
      messages,
      history,
      quickReplies: Array.isArray(parsed.quickReplies)
        ? parsed.quickReplies.filter((item): item is string => typeof item === "string")
        : [],
    };
  } catch {
    return null;
  }
}

export async function writeCoachThread(
  userId: string,
  thread: Omit<StoredCoachThread, "date">,
): Promise<void> {
  const payload: StoredCoachThread = {
    date: today(),
    messages: thread.messages.slice(-COACH_MESSAGES_MAX),
    history: thread.history.slice(-COACH_HISTORY_MAX),
    quickReplies: thread.quickReplies.slice(0, 4),
  };
  await AsyncStorage.setItem(KEY(userId), JSON.stringify(payload));
}

export async function clearCoachThread(userId: string): Promise<void> {
  await AsyncStorage.removeItem(KEY(userId));
}

export function rowsToChatMessages(rows: CoachMessage[]): ChatMessage[] {
  return rows.map((row) => ({
    id: row.id,
    role: row.role,
    text: row.content,
    createdAt: row.created_at,
  }));
}

export function rowsToTrainerTurns(rows: CoachMessage[]): TrainerTurn[] {
  return rows.map((row) => ({
    role: row.role,
    content: row.content,
  }));
}

/** True when the last persisted turn belongs to a previous local calendar day. */
export function chatHistoryRolledOver(rows: CoachMessage[]): boolean {
  const last = rows[rows.length - 1];
  if (!last) return false;
  return toDateString(new Date(last.created_at)) !== today();
}

export function persistableThreadMessages(messages: ChatMessage[]): ChatMessage[] {
  return messages.filter((message) => !message.kind && message.text.trim().length > 0);
}

export function newDayNotice(date: DateString = today()): ChatMessage {
  return {
    id: `day-${date}`,
    role: "assistant",
    text: `New day — ${formatHudDate(date)}. Yesterday stays in this thread. Tell me how you feel and I'll programme today.`,
    createdAt: new Date().toISOString(),
  };
}

export function newDayTurn(date: DateString = today()): TrainerTurn {
  return {
    role: "user",
    content: `[App state — the athlete did not type this. Local date rolled to ${date}. Keep the prior thread. Programme TODAY from context. Yesterday is already in recent sessions.]`,
  };
}

function asTurns(value: unknown): TrainerTurn[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const row = item as Record<string, unknown>;
    if (row.role !== "user" && row.role !== "assistant") return [];
    if (typeof row.content !== "string") return [];
    return [{ role: row.role, content: row.content }];
  });
}

function asMessages(value: unknown): ChatMessage[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const row = item as Record<string, unknown>;
    if (row.role !== "user" && row.role !== "assistant") return [];
    if (typeof row.text !== "string" || typeof row.id !== "string") return [];
    const kind =
      row.kind === "queued" || row.kind === "error" ? row.kind : undefined;
    const proposalState = asProposalState(row.proposalState);
    return [
      {
        id: row.id,
        role: row.role,
        text: row.text,
        createdAt: typeof row.createdAt === "string" ? row.createdAt : new Date().toISOString(),
        ...(kind ? { kind } : {}),
        ...(proposalState ? { proposalState } : {}),
        ...(row.proposal && typeof row.proposal === "object"
          ? { proposal: row.proposal as ChatMessage["proposal"] }
          : {}),
      },
    ];
  });
}

function asProposalState(value: unknown): ProposalState | undefined {
  if (
    value === "open" ||
    value === "started" ||
    value === "replaced" ||
    value === "logged"
  ) {
    return value;
  }
  return undefined;
}
