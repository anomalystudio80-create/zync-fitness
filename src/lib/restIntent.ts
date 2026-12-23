/** Keep in lockstep with supabase/functions/_shared/restIntent.ts (tests/rest-intent.test.ts enforces it). */
/**
 * Rest-day intent for the Coach.
 *
 * Bug this fixes: "I need a rest day" / "necesito descansar" while a session
 * was queued made the model repeat TODAY'S PLAN and call it push day. These
 * helpers detect an explicit rest request (EN + ES) and force the reply into a
 * real Active Recovery answer in the athlete's language.
 *
 * Pure TypeScript, no Deno or React Native imports, so it runs in the Edge
 * Function, in the app, and in node tests.
 */

export type RestLanguage = "en" | "es";

export type RestReplyExercise = {
  exercise_name: string;
  sets: number | null;
  reps: number | null;
  time_minutes: number | null;
  target_muscles: string[];
};

export type RestReply = {
  message: string;
  type: string;
  exercises: RestReplyExercise[];
  quick_replies: string[];
};

export type RestRequest = { rest: boolean; language: RestLanguage | null };

const EN_REST: RegExp[] = [
  /\brest[- ]?days?\b/i,
  /\b(day|days) off\b/i,
  /\boff[- ]day\b/i,
  /\brecovery day\b/i,
  /\b(need|want|wanna|would like|'d like|take|taking|have|get|give me) (a |an |some |the |my )?(rest|break|recovery)\b/i,
  /\b(i'?ll|i will|i'?m going to|gonna|let me|let'?s) rest\b/i,
  /\brest(ing)? (today|tonight|this time)\b/i,
  /\bskip(ping)? (today|training|the gym|the workout|my workout|today'?s (session|workout))\b/i,
  /\b(don'?t|do not|can'?t|cannot) (want to |feel like |)(train|training|work ?out|lift|lifting|go to the gym)\b/i,
];

const ES_REST: RegExp[] = [
  /\bd[ií]as? de descanso\b/i,
  /\bd[ií]as? libres?\b/i,
  /\bd[ií]as? de recuperaci[oó]n\b/i,
  /\b(necesito|quiero|prefiero|voy a|me voy a|vamos a) (un |una |el |la )?(d[ií]a de )?descans/i,
  /\b(me tomo|tomarme|tomar) (el |un |una )?(d[ií]a de )?descans/i,
  /\b(necesito|quiero|prefiero|me toca) (un |una )?(pausa|recuperar(me)?|parar|break)\b/i,
  /\bno (quiero|puedo|tengo ganas de|voy a) (entrenar|ir al gym|ir al gimnasio|hacer ejercicio|ejercitarme)\b/i,
  /\b(saltar(me)?|me salto|salto) (el |la )?(entreno|entrenamiento|sesi[oó]n|gym|gimnasio|hoy)\b/i,
];

/** The athlete changed their mind or is asking ABOUT rest, not asking FOR it. */
const NOT_A_REQUEST: RegExp[] = [
  /\b(actually|instead|rather) (i |let'?s |)(want to |)(train|lift|work ?out|go)\b/i,
  /\b(let'?s train|i'?ll train)\b/i,
  /(?<!(n'?t|not|never) )\b(want to|wanna) (train|lift|work ?out)\b/i,
  /\b(don'?t|do not|no) need (a |any )?(rest|break|day off)\b/i,
  /\bno rest\b/i,
  /\b(rest|resting) (between|in between) sets\b/i,
  /\b(rest (time|times|period|periods|interval|intervals)|how long (should i |do i |to )?rest)\b/i,
  /\b(eat|food|meal|protein|carbs?|calories)\b/i,
  /\bwhat('?s| is) a rest day\b/i,
  /\b(mejor|en realidad|en vez de descansar) (s[ií] )?(quiero |vamos a |)(entrenar|entreno)\b/i,
  /(?<!no )\b(quiero|vamos a) entrenar\b/i,
  /\bno (necesito|quiero) descans/i,
  /\bno es (un |una )?(d[ií]a de )?descans/i,
  /\bdescanso entre series\b/i,
  /\bcu[aá]nto (tiempo )?descans/i,
  /\b(comer|comida|prote[ií]na|carbohidratos?|calor[ií]as)\b/i,
  /\bqu[eé] es un d[ií]a de descanso\b/i,
  /\bhoy toca (empuje|tir[oó]n|piernas|push|pull|legs|upper|lower|full body)\b/i,
  /\bmi split\b/i,
];

/** Explicit rest request in English or Spanish. */
export function detectRestRequest(text: string | null | undefined): RestRequest {
  if (!text) return { rest: false, language: null };
  const sample = text.slice(0, 2000);
  if (NOT_A_REQUEST.some((pattern) => pattern.test(sample))) {
    return { rest: false, language: null };
  }
  if (ES_REST.some((pattern) => pattern.test(sample))) return { rest: true, language: "es" };
  if (EN_REST.some((pattern) => pattern.test(sample))) return { rest: true, language: "en" };
  return { rest: false, language: null };
}

export function asksForRest(text: string | null | undefined): boolean {
  return detectRestRequest(text).rest;
}

/** Extra system-prompt block for the turn where the athlete asked to rest. */
export function restTurnDirective(planTitle: string | null): string {
  return [
    "THIS TURN: the athlete explicitly asked for a REST / RECOVERY day.",
    "- type MUST be \"Active Recovery\".",
    `- Do NOT repeat TODAY'S PLAN${planTitle ? ` (${planTitle})` : ""}, do not call today a push, pull, legs, or any split day, and do not include any of its lifts.`,
    "- message: accept the rest day warmly in 2-3 sentences, say recovery is part of training and a checked-in rest day keeps the streak, and offer optional light movement.",
    "- exercises: 2-3 optional easy items only (easy walk, mobility, stretching) using time_minutes, sets and reps null. Nothing loaded.",
    "- quick_replies: one chip to take the rest day, one chip to train anyway.",
  ].join("\n");
}

const COPY = {
  en: {
    message:
      "Rest day it is. Recovery is part of training, and checking in a rest day keeps your streak. If you want to move, keep it light: an easy walk and some mobility, nothing loaded.",
    replies: ["I'll take the rest day", "Actually, I want to train"],
    walk: "Easy Walk",
    mobility: "Hip Mobility Flow",
    stretch: "Full-Body Stretch",
  },
  es: {
    message:
      "Descanso, entonces. La recuperación también es entrenamiento, y registrar un día de descanso mantiene tu racha. Si quieres moverte, que sea suave: una caminata tranquila y algo de movilidad, sin cargas.",
    replies: ["Me tomo el descanso", "Mejor sí quiero entrenar"],
    walk: "Caminata suave",
    mobility: "Movilidad de cadera",
    stretch: "Estiramiento de cuerpo completo",
  },
} as const;

export function defaultRecoveryExercises(
  language: RestLanguage,
  sessionMinutes?: number | null,
): RestReplyExercise[] {
  const copy = COPY[language];
  const short = typeof sessionMinutes === "number" && sessionMinutes > 0 && sessionMinutes < 25;
  return [
    { exercise_name: copy.walk, sets: null, reps: null, time_minutes: short ? 10 : 20, target_muscles: ["calves", "quads"] },
    { exercise_name: copy.mobility, sets: null, reps: null, time_minutes: short ? 5 : 10, target_muscles: ["glutes", "core"] },
    { exercise_name: copy.stretch, sets: null, reps: null, time_minutes: short ? 5 : 8, target_muscles: ["hamstrings", "back"] },
  ];
}

export function restFallbackReply(
  language: RestLanguage,
  sessionMinutes?: number | null,
): RestReply {
  const copy = COPY[language];
  return {
    message: copy.message,
    type: "Active Recovery",
    exercises: defaultRecoveryExercises(language, sessionMinutes),
    quick_replies: [...copy.replies],
  };
}

function normalizeName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9áéíóúñü]+/g, " ").trim();
}

/**
 * Guarantee a rest request gets a rest answer.
 * - Workout reply (the bug) -> replaced by the localized fallback.
 * - Active Recovery reply -> kept, minus any of today's planned lifts; if
 *   nothing is left, the default light items are added so the card can be logged.
 */
export function enforceRestReply(
  reply: RestReply,
  options: {
    language: RestLanguage;
    planLiftNames?: readonly string[];
    sessionMinutes?: number | null;
  },
): RestReply {
  const planned = new Set((options.planLiftNames ?? []).map(normalizeName).filter(Boolean));
  if (reply.type !== "Active Recovery" || !reply.message?.trim()) {
    return restFallbackReply(options.language, options.sessionMinutes);
  }
  const kept = (reply.exercises ?? []).filter(
    (exercise) => !planned.has(normalizeName(exercise.exercise_name)),
  );
  return {
    ...reply,
    exercises: kept.length > 0 ? kept.slice(0, 3) : defaultRecoveryExercises(options.language, options.sessionMinutes),
    quick_replies:
      Array.isArray(reply.quick_replies) && reply.quick_replies.length > 0
        ? reply.quick_replies
        : [...COPY[options.language].replies],
  };
}
