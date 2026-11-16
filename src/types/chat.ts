import type { WorkoutDraft } from "@/services/backendTypes";
import type { LoggedSession } from "@/services/sessionLog";

export type ChatRole = "assistant" | "user";

export type ProposalState = "open" | "started" | "replaced" | "logged";

/**
 * A turn in the daily check-in.
 *
 * When the trainer proposes a session it attaches the structured `proposal`
 * alongside its prose, so the UI can render an accept/adjust card rather than
 * asking the user to read a workout out of a paragraph.
 */
export type ChatMessage = {
  id: string;
  role: ChatRole;
  text: string;
  createdAt: string;
  proposal?: WorkoutDraft;
  proposalState?: ProposalState;
  /** Ease is a local volume cut. Declining it must not ask the model for a new day. */
  proposalKind?: "ease";
  /** System status lines that should vanish once the session is actually logged. */
  kind?: "queued" | "error";
};

/**
 * The contract the chat UI needs. Views stay dumb; the check-in hook owns
 * persistence, streak check-ins, and stimulus writes.
 */
export type ChatController = {
  messages: ChatMessage[];
  isThinking: boolean;
  /** True while a session is being created or completed. */
  isLogging?: boolean;
  /** Suggested replies shown above the composer, e.g. "Only 20 minutes today". */
  quickReplies: string[];
  send: (text: string) => void;
  retryLast?: () => void;
  acceptProposal?: (message: ChatMessage) => void;
  /** Ask for a different plan without persisting the current proposal. */
  declineProposal?: (message: ChatMessage) => void;
  /** Athlete asked to ease a rough night. Shows a confirm card; does not write the session. */
  offerEasierPlan?: (draft: WorkoutDraft) => void;
  /** Called when Today finishes a queued session outside the chat. */
  noteLogged?: (result: LoggedSession) => void;
  /** Wipe the thread so Reset demo data can re-open on the queued session. */
  resetThread?: () => void;
  /** True while Today still has an unfinished session to log. */
  sessionPending?: boolean;
  /** Hides accept actions once today is already counted. */
  checkedInToday?: boolean;
  /** Which engine served this session — mock or Edge Function. */
  engine?: "mock" | "edge";
};
