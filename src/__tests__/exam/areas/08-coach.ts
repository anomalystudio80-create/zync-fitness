import { rowsToChatMessages, writeCoachThread } from "@/lib/coachThread";
import {
  asksForTodayPlan,
  describeTodayPlan,
  isConfirmGo,
} from "@/services/ai/todayPlan";
import type { TodayPlan } from "@/services/ai/types";
import { expect, type ExamArea } from "../harness.ts";
import { excerpt, readSrc } from "../source.ts";

const COACH_FIX =
  "No open PR on this base for Coach quota / proposal persistence / refreshBoard recovery.";

function plan(patch: Partial<TodayPlan> & Pick<TodayPlan, "protocol_title" | "exercises">): TodayPlan {
  return {
    protocol_day: patch.protocol_day ?? 1,
    protocol_title: patch.protocol_title,
    other_titles: patch.other_titles ?? ["Pull", "Legs"],
    status: patch.status ?? "Pending",
    type: patch.type ?? "Workout",
    exercises: patch.exercises,
    user_feedback: patch.user_feedback ?? null,
  };
}

export const coachArea: ExamArea = {
  id: "8",
  name: "AI Coach Flow & Context Consistency",
  checks: [
    {
      id: "8.1",
      name: "\"today's plan\" quotes the saved Today workout, not a stale protocol day",
      run() {
        expect(asksForTodayPlan("what's today's plan"), "EN today's plan not detected");
        expect(asksForTodayPlan("qué entreno"), "ES plan de hoy not detected");

        const toToday = excerpt("src/services/ai/context.ts", /function toTodayPlan/, /function leadingInt/);
        expect(
          /recent\.find\(\(workout\) => workout\.date === today\(\)\)/.test(toToday),
          "toTodayPlan no longer prefers the saved Today workout row",
        );
        expect(
          /const exercises = row\s*\?[\s\S]*row\.exercises/.test(toToday),
          "toTodayPlan does not quote the saved Today lifts when a row exists",
        );
        expect(
          /customPlan\?\.title/.test(toToday),
          "toTodayPlan dropped the custom-routine title",
        );

        const quoted = describeTodayPlan(
          plan({
            protocol_title: "Pecho + espalda",
            status: "Pending",
            exercises: [
              { exercise_name: "Barbell Bench Press", sets: 4, reps: 8, weight_used: null, time_minutes: null, target_muscles: ["chest"] },
              { exercise_name: "Barbell Row", sets: 4, reps: 8, weight_used: null, time_minutes: null, target_muscles: ["back"] },
            ],
          }),
        );
        expect(/Barbell Bench Press/.test(quoted), `describeTodayPlan missed the saved lifts: ${quoted}`);
        expect(!/Empuje/.test(quoted), "describeTodayPlan quoted the AI protocol fallback title");
      },
    },
    {
      id: "8.2",
      name: "\"vamos\" / let's go with a pending session does not consume a free Coach message",
      knownIssue: COACH_FIX,
      run() {
        expect(isConfirmGo("vamos"), "vamos is not a confirm");
        expect(isConfirmGo("let's go"), "let's go is not a confirm");
        expect(isConfirmGo("se ve bien"), "se ve bien is not a confirm");
        expect(!isConfirmGo("what's today's plan"), "plan question treated as confirm");

        const send = excerpt("src/hooks/useCheckInChat.ts", /const send = \(text: string\)/, /const acceptProposal/);
        expect(/sessionPending && isConfirmGo/.test(send), "send() no longer short-circuits vamos");
        expect(/return;/.test(send), "vamos short-circuit does not return before run()");

        const gate = excerpt("app/(tabs)/coach.tsx", /const gated = useMemo/, /const banner/);
        const consumesFirst =
          /consumeCoachMessage\(\)/.test(gate) &&
          /if \(allowed\) \{\s*chat\.send\(text\)/.test(gate);
        expect(consumesFirst, "Coach screen no longer consumes quota before chat.send");
        expect(
          /isConfirmGo/.test(gate),
          "coach.tsx burns consumeCoachMessage before send(). send() then returns early on vamos with a pending session, so a free message is spent on a local 'on Today' notice with no trainer call.",
        );
      },
    },
    {
      id: "8.3",
      name: "Proposal cards survive reload (persisted, not content-only)",
      knownIssue: COACH_FIX,
      run() {
        const persist = excerpt("src/hooks/useCheckInChat.ts", /async function persistTurn/, /$/);
        expect(/saveMessage\(userId, role, content\)/.test(persist), "persistTurn no longer saves role+content");
        expect(
          /proposal/.test(persist),
          "persistTurn only writes role + content text. visibleAssistant attaches proposal in memory, but reload goes through rowsToChatMessages which has no proposal field.",
        );

        const restored = rowsToChatMessages([
          {
            id: "m1",
            user_id: "u-coach",
            role: "assistant",
            content: "Swap bench for push-ups?",
            created_at: "2026-12-22T12:00:00.000Z",
          },
        ]);
        expect(restored.length === 1, "rowsToChatMessages dropped the row");
        expect(
          restored[0]!.proposal == null,
          "rowsToChatMessages unexpectedly restored a proposal from content-only SQL",
        );

        const write = writeCoachThread.toString();
        expect(/messages/.test(write), "writeCoachThread no longer stores messages");
        const callers = readSrc("src/hooks/useCheckInChat.ts") + readSrc("src/hooks/TodayBoardProvider.tsx");
        expect(
          /writeCoachThread\(/.test(callers),
          "writeCoachThread exists but is never called from the Coach thread. Reload uses fetchChatHistory → rowsToChatMessages, which cannot restore proposal cards.",
        );
      },
    },
    {
      id: "8.4",
      name: "refreshBoard recovers when a fetch fails (error/retry, not a stuck board)",
      knownIssue: COACH_FIX,
      run() {
        const refresh = excerpt(
          "src/hooks/TodayBoardProvider.tsx",
          /const refreshBoard = useCallback/,
          /useEffect\(\(\) => \{\s*void refreshBoard/,
        );
        expect(/Promise\.all\(/.test(refresh), "refreshBoard no longer batches fetches");
        const recovers =
          /try \{/.test(refresh) ||
          /catch \(/.test(refresh) ||
          /\.catch\(/.test(refresh);
        expect(
          recovers,
          "refreshBoard awaits Promise.all of fatigue/today/history/targets/sleep with no try/catch. A single rejection leaves boardReady false and Today sitting on the building state with no retry.",
        );
      },
    },
    {
      id: "8.5",
      name: "Pending confirm path posts the on-Today notice instead of a proposal card",
      run() {
        const send = excerpt("src/hooks/useCheckInChat.ts", /const send = \(text: string\)/, /const acceptProposal/);
        expect(/chat\.onToday/.test(send) || /t\("chat.onToday"\)/.test(send), "vamos does not post chat.onToday");
        const confirmBranch = /if \(sessionPending && isConfirmGo\(trimmed\)\) \{([\s\S]*?)return;/.exec(send)?.[1] ?? "";
        expect(confirmBranch.length > 0, "could not find the vamos confirm branch");
        expect(!/run\(/.test(confirmBranch), "vamos confirm branch still calls run()");
      },
    },
  ],
};
