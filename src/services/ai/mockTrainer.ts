import { FATIGUE } from "@/lib/fatigue";
import { muscleLabel, type MuscleGroup } from "@/lib/muscles";
import { feedbackWasTooHard } from "@/lib/negotiate";
import type { Equipment } from "@/types/database";
import {
  avoidMuscles,
  freshMuscles,
  heatedMuscles,
} from "@/services/ai/context";
import { parseTrainerResponse } from "@/services/ai/schema";
import { describeTodayPlan, quoteWhatTheyDid } from "@/services/ai/todayPlan";
import type {
  TrainerContext,
  TrainerExercise,
  TrainerRequest,
  TrainerResponse,
} from "@/services/ai/types";
import { toModelMessages } from "@/services/ai/prompt";

type Intent = {
  wantsRest: boolean;
  minutes: number | null;
  wantsLower: boolean;
  wantsUpper: boolean;
  pushHard: boolean;
  tooHard: boolean;
  swap: boolean;
};

type CatalogEntry = {
  exercise_name: string;
  muscles: MuscleGroup[];
  kind: "lift" | "cardio" | "mobility";
  minutes?: number;
  /** What the movement needs. Bodyweight-only profiles skip barbell work. */
  gear: "barbell" | "dumbbell" | "bodyweight";
};

const CATALOG: CatalogEntry[] = [
  { exercise_name: "Back Squat", muscles: ["quads", "glutes", "core"], kind: "lift", gear: "barbell" },
  { exercise_name: "Goblet Squat", muscles: ["quads", "glutes", "core"], kind: "lift", gear: "dumbbell" },
  { exercise_name: "Bodyweight Squat", muscles: ["quads", "glutes", "core"], kind: "lift", gear: "bodyweight" },
  { exercise_name: "Romanian Deadlift", muscles: ["hamstrings", "glutes"], kind: "lift", gear: "barbell" },
  { exercise_name: "Walking Lunge", muscles: ["quads", "glutes"], kind: "lift", gear: "bodyweight" },
  { exercise_name: "Hip Thrust", muscles: ["glutes", "hamstrings"], kind: "lift", gear: "dumbbell" },
  { exercise_name: "Standing Calf Raise", muscles: ["calves"], kind: "lift", gear: "bodyweight" },
  { exercise_name: "Barbell Bench Press", muscles: ["chest", "triceps", "shoulders"], kind: "lift", gear: "barbell" },
  { exercise_name: "Incline Dumbbell Press", muscles: ["chest", "shoulders"], kind: "lift", gear: "dumbbell" },
  { exercise_name: "Push-Up", muscles: ["chest", "triceps", "shoulders"], kind: "lift", gear: "bodyweight" },
  { exercise_name: "Cable Fly", muscles: ["chest"], kind: "lift", gear: "barbell" },
  { exercise_name: "Overhead Press", muscles: ["shoulders", "triceps"], kind: "lift", gear: "barbell" },
  { exercise_name: "Lateral Raise", muscles: ["shoulders"], kind: "lift", gear: "dumbbell" },
  { exercise_name: "Weighted Pull-Up", muscles: ["lats", "biceps", "back"], kind: "lift", gear: "barbell" },
  { exercise_name: "Pull-Up", muscles: ["lats", "biceps", "back"], kind: "lift", gear: "bodyweight" },
  { exercise_name: "Chest-Supported Row", muscles: ["back", "lats", "biceps"], kind: "lift", gear: "barbell" },
  { exercise_name: "Lat Pulldown", muscles: ["lats", "biceps"], kind: "lift", gear: "barbell" },
  { exercise_name: "Barbell Curl", muscles: ["biceps"], kind: "lift", gear: "barbell" },
  { exercise_name: "Cable Triceps Pushdown", muscles: ["triceps"], kind: "lift", gear: "barbell" },
  { exercise_name: "Hanging Knee Raise", muscles: ["core"], kind: "lift", gear: "bodyweight" },
  { exercise_name: "Zone 2 Walk", muscles: ["calves"], kind: "cardio", minutes: 30, gear: "bodyweight" },
  { exercise_name: "Easy Bike Spin", muscles: ["quads", "calves"], kind: "cardio", minutes: 25, gear: "bodyweight" },
  { exercise_name: "Hip Mobility Flow", muscles: ["glutes", "core"], kind: "mobility", minutes: 10, gear: "bodyweight" },
  { exercise_name: "Thoracic Opener", muscles: ["back", "shoulders"], kind: "mobility", minutes: 8, gear: "bodyweight" },
  { exercise_name: "Full-Body Mobility Flow", muscles: ["core", "glutes"], kind: "mobility", minutes: 12, gear: "bodyweight" },
];

/**
 * Offline trainer. It reads the same `TrainerRequest` the live model will, so
 * switching engines cannot change the contract — only the quality of the plan.
 */
export async function completeWithMock(
  request: TrainerRequest,
): Promise<TrainerResponse> {
  await pause(420 + Math.round(Math.random() * 280));

  const turns = toModelMessages(request);
  const lastUser = [...turns].reverse().find((turn) => turn.role === "user");
  const intent = readIntent(lastUser?.content ?? "");
  const response = compose(request.context, intent);

  return parseTrainerResponse(JSON.stringify(response), request.context);
}

function compose(context: TrainerContext, intent: Intent): TrainerResponse {
  const hot = heatedMuscles(context);
  const avoid = new Set(avoidMuscles(context).map((muscle) => muscle.muscle_group));
  const fresh = freshMuscles(context);
  const lastCompleted = context.recent_sessions.find(
    (session) => session.status === "Completed",
  );
  const globallyCooked = context.average_fatigue > 55;
  const cap = intent.minutes ?? context.session_minutes;
  const short =
    intent.tooHard ||
    feedbackWasTooHard(lastCompleted?.user_feedback) ||
    cap <= 30;

  if (context.today_status === "Completed" || context.today_status === "Skipped") {
    return {
      message:
        context.today_plan.status === "Completed"
          ? quoteWhatTheyDid(context.today_plan)
          : restAfterLogMessage(context),
      type: "Workout",
      exercises: [],
      quick_replies: ["How did that session look?", "What's sore?", "What's tomorrow's focus?"],
    };
  }

  if (
    context.today_plan.exercises.length > 0 &&
    !intent.swap &&
    !intent.wantsRest &&
    !intent.tooHard
  ) {
    const queued = context.today_status === "Pending";
    return {
      message: describeTodayPlan(context.today_plan),
      type: context.today_plan.type === "Active Recovery" ? "Active Recovery" : "Workout",
      exercises: queued
        ? []
        : context.today_plan.exercises.slice(0, 5).map((exercise) => ({
            exercise_name: exercise.exercise_name,
            sets: exercise.sets,
            reps: exercise.reps,
            time_minutes: exercise.time_minutes,
            target_muscles: exercise.target_muscles,
          })),
      quick_replies: queued
        ? ["Looks good, let's go", "Swap the main lift", "I need a rest day"]
        : repliesFor(hot, intent),
    };
  }

  if (
    intent.wantsRest ||
    (globallyCooked && !intent.pushHard && !intent.tooHard && !intent.swap)
  ) {
    return recoveryPlan(context, hot, short);
  }

  const preferred = preferredRegions(
    intent,
    hot,
    context.target_muscles,
    context.protocol_focus_muscles,
  );
  const lifts = CATALOG.filter((entry) => {
    if (entry.kind !== "lift") return false;
    if (!fitsEquipment(entry, context.equipment)) return false;
    if (entry.muscles.some((muscle) => avoid.has(muscle))) return false;
    if (preferred && !entry.muscles.some((muscle) => preferred.has(muscle))) {
      return false;
    }
    return true;
  });

  const pool = lifts.length > 0 ? lifts : CATALOG.filter((entry) => entry.kind !== "lift");
  const yesterday = new Set(
    context.recent_sessions[0]?.exercise_names.map((name) => name.toLowerCase()) ?? [],
  );
  const skip = new Set(
    context.recent_sessions.flatMap((session) =>
      session.exercise_names.map((name) => name.toLowerCase()),
    ),
  );
  const avoidNames = intent.swap ? skip : yesterday;

  const count = short ? 2 : context.session_minutes >= 60 ? 4 : 3;
  const picked = pick(pool, avoidNames, count);
  const volume = volumeFor(context, short);
  const mobility = CATALOG.find((entry) => entry.kind === "mobility" && !entry.muscles.some((m) => avoid.has(m)));

  const exercises: TrainerExercise[] = picked.map((entry) =>
    entry.kind === "lift"
      ? {
          exercise_name: entry.exercise_name,
          sets: volume.sets,
          reps: volume.reps,
          time_minutes: null,
          target_muscles: entry.muscles,
        }
      : {
          exercise_name: entry.exercise_name,
          sets: null,
          reps: null,
          time_minutes: clampMinutes(entry.minutes ?? 12, short ? cap : intent.minutes),
          target_muscles: entry.muscles,
        },
  );

  if (mobility && !short) {
    exercises.push({
      exercise_name: mobility.exercise_name,
      sets: null,
      reps: null,
      time_minutes: mobility.minutes ?? 8,
      target_muscles: mobility.muscles,
    });
  }

  const hotNames = hot.slice(0, 2).map((muscle) => muscleLabel(muscle.muscle_group).toLowerCase());
  const loadedHint = joinAnd(
    [...new Set(picked.flatMap((entry) => entry.muscles))]
      .slice(0, 2)
      .map((muscle) => muscleLabel(muscle).toLowerCase()),
  ) || (fresh[0] ? muscleLabel(fresh[0].muscle_group).toLowerCase() : "whatever is recovered");

  const message = composeMessage(context, intent, {
    hotNames,
    loadedHint,
    short,
    cap,
  });

  return {
    message,
    type: "Workout",
    exercises,
    quick_replies: repliesFor(hot, intent),
  };
}

function restAfterLogMessage(context: TrainerContext): string {
  const latest = context.recent_sessions.find(
    (session) => session.status === "Completed",
  );
  if (!latest) {
    return "Today's already logged. Tell me how it felt or what's still hot — I won't queue another session.";
  }
  const names = latest.exercise_names.slice(0, 3);
  const listed = names.length ? joinAnd(names) : "that session";
  return latest.type === "Active Recovery"
    ? `Rest day is on the board. ${listed} was the check-in — ask about tomorrow's focus or what's still cooked.`
    : `${listed} is logged. Ask about the loads, what's sore, or what the next protocol day hits.`;
}

function recoveryPlan(
  _context: TrainerContext,
  hot: TrainerContext["muscles"],
  short: boolean,
): TrainerResponse {
  const names = hot.slice(0, 2).map((muscle) => muscleLabel(muscle.muscle_group).toLowerCase());
  return {
    message: names.length
      ? `Rest isn't a broken streak here. ${joinAnd(names)} need the day off, so this is an active recovery check-in — easy blood flow, no loading what's already cooked.`
      : "Let's treat today as active recovery. Easy work, streak stays intact.",
    type: "Active Recovery",
    exercises: [
      {
        exercise_name: "Zone 2 Walk",
        sets: null,
        reps: null,
        time_minutes: short ? 15 : 30,
        target_muscles: ["calves"],
      },
      {
        exercise_name: "Hip Mobility Flow",
        sets: null,
        reps: null,
        time_minutes: short ? 6 : 10,
        target_muscles: ["glutes", "core"],
      },
    ],
    quick_replies: ["I'll take the rest day", "Give me 20 minutes of easy work", "Actually, I want to train"],
  };
}

function composeMessage(
  context: TrainerContext,
  intent: Intent,
  extras: { hotNames: string[]; loadedHint: string; short: boolean; cap: number },
): string {
  const asked = context.target_muscles
    .slice(0, 3)
    .map((muscle) => muscleLabel(muscle).toLowerCase());
  const cooked = extras.hotNames;
  const leave = cooked.length
    ? ` Leave ${joinAnd(cooked)} alone.`
    : " Skip whatever is still cooked.";

  if (intent.tooHard) {
    return "Fewer sets, same regions. Finish on Today when it feels right.";
  }
  if (intent.swap) {
    return "New main lift. Accept it, then Finish — that's the Flex Card.";
  }
  if (asked.length > 0) {
    return `You asked for ${joinAnd(asked)} — we'll load them.${leave}`;
  }
  if (cooked.length) {
    const proposal = extras.short
      ? `Short session, under ${extras.cap} minutes.`
      : `Load ${extras.loadedHint} and train around the heat.`;
    return `${joinAnd(cooked)} ${
      cooked.length > 1 ? "are" : "is"
    } still red. ${proposal}`;
  }
  if (feedbackWasTooHard(context.recent_sessions.find((s) => s.status === "Completed")?.user_feedback)) {
    return `Yesterday felt like too much, so this is a lighter ${context.objective.toLowerCase()} session.`;
  }
  if (context.training_protocol) {
    return `Your protocol's next day is up. Here's a ${context.session_minutes}-minute session that follows it and skips anything still cooked.`;
  }
  return `You're looking recovered. Here's a ${context.session_minutes}-minute ${context.objective.toLowerCase()} session that keeps the streak honest.`;
}

function preferredRegions(
  intent: Intent,
  hot: TrainerContext["muscles"],
  targets: MuscleGroup[],
  protocolFocus: MuscleGroup[] = [],
): Set<MuscleGroup> | null {
  if (targets.length > 0) return new Set(targets);
  if (intent.wantsLower) return new Set(["quads", "glutes", "hamstrings", "calves"]);
  if (intent.wantsUpper) return new Set(["back", "lats", "biceps", "shoulders", "chest", "triceps"]);
  if (protocolFocus.length > 0) return new Set(protocolFocus);

  const hotSet = new Set(hot.map((muscle) => muscle.muscle_group));
  const upperCooked = ["chest", "triceps", "shoulders"].some((muscle) =>
    hotSet.has(muscle as MuscleGroup),
  );
  if (upperCooked) return new Set(["quads", "glutes", "hamstrings", "calves", "core"]);
  return null;
}

function fitsEquipment(entry: CatalogEntry, equipment: Equipment[]): boolean {
  if (entry.kind !== "lift") return true;
  if (equipment.includes("full_gym")) return true;
  if (entry.gear === "dumbbell") return equipment.includes("dumbbells");
  if (entry.gear === "bodyweight") {
    return (
      equipment.includes("bodyweight") ||
      equipment.includes("dumbbells") ||
      equipment.length === 0
    );
  }
  return false;
}

function volumeFor(context: TrainerContext, short: boolean) {
  switch (context.objective) {
    case "Strength":
      return { sets: short ? 3 : 4, reps: 5 };
    case "Hypertrophy":
      return { sets: short ? 3 : 4, reps: 10 };
    case "Fat Loss":
      return { sets: 3, reps: 12 };
    case "Marathon":
      return { sets: 2, reps: 12 };
    default:
      return { sets: 3, reps: 10 };
  }
}

function pick(pool: CatalogEntry[], skip: Set<string>, count: number): CatalogEntry[] {
  const unused = pool.filter((entry) => !skip.has(entry.exercise_name.toLowerCase()));
  const source = unused.length >= count ? unused : pool;
  return source.slice(0, count);
}

function readIntent(text: string): Intent {
  const lowered = text.toLowerCase();
  const minutes = parseMinutes(lowered);
  return {
    wantsRest:
      /\b(rest|recover|off day|sore|exhausted|sleep|easy day)\b/.test(lowered) &&
      !/\b(actually|want to train|push)\b/.test(lowered),
    minutes,
    wantsLower: /\b(leg|squat|lower|quad|glute)\b/.test(lowered),
    wantsUpper: /\b(push|pull|upper|chest|back|arm)\b/.test(lowered),
    pushHard: /\b(push me|go hard|heavy|intense)\b/.test(lowered),
    tooHard: /\b(too hard|easier|cut volume|dial(ed)? it back)\b/.test(lowered),
    swap: /\b(swap|different|not this|another|main lift)\b/.test(lowered),
  };
}

function parseMinutes(text: string): number | null {
  const match = text.match(/(\d{1,3})\s*(min|minute)/);
  if (match) return Number.parseInt(match[1]!, 10);
  if (/\b20\b/.test(text) && /only|got|have|cut/.test(text)) return 20;
  return null;
}

function repliesFor(hot: TrainerContext["muscles"], intent: Intent): string[] {
  if (intent.wantsRest) return ["I'll take the rest day", "Give me 20 easy minutes"];
  const replies = ["Looks good, let's go"];
  if (hot.some((muscle) => muscle.fatigue_level > FATIGUE.AI_AVOID)) {
    replies.push("Legs and mobility instead");
  } else {
    replies.push("I've only got 20 minutes");
  }
  replies.push("I need a rest day");
  return replies;
}

function clampMinutes(fallback: number, cap: number | null): number {
  if (cap === null) return fallback;
  return Math.max(6, Math.min(fallback, Math.round(cap * 0.4)));
}

function joinAnd(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
