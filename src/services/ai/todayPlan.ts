import { formatExerciseVolume } from "@/lib/exerciseLog";
import { trimExercisesToMinutes } from "@/lib/sessionDuration";
import type { TodayPlan, TrainerResponse } from "@/services/ai/types";

import { getLanguage, t } from "@/i18n";
import { detectRestRequest, enforceRestReply } from "@/lib/restIntent";
import { hasActiveScheduledSession } from "@/lib/scheduledSession";

export function planHeading(plan: TodayPlan): string {
  if (plan.protocol_day && plan.protocol_title) {
    return `${t("common.day", { n: plan.protocol_day })} ${plan.protocol_title}`;
  }
  if (plan.protocol_title) return plan.protocol_title;
  if (plan.protocol_day) return t("common.day", { n: plan.protocol_day });
  return t("dates.today");
}

export function formatPlanLifts(plan: TodayPlan): string {
  return plan.exercises
    .map((exercise) => {
      const volume = formatExerciseVolume(exercise);
      if (!volume || volume === "—") return exercise.exercise_name;
      return `${exercise.exercise_name} (${volume})`;
    })
    .filter(Boolean)
    .join(", ");
}

/** Sentence Coach can show when the model reply is missing or names the wrong day. */
export function describeTodayPlan(plan: TodayPlan | null | undefined): string {
  if (!plan) return "";
  if (!plan.protocol_title && plan.protocol_day == null && plan.exercises.length === 0) {
    return "";
  }
  if (plan.status === "Completed") return quoteWhatTheyDid(plan);

  const title = planHeading(plan);
  const lifts = formatPlanLifts(plan);
  if (plan.status === "Pending") {
    return lifts
      ? t("plan.pendingLifts", { title, lifts })
      : t("plan.pending", { title });
  }
  if (plan.status === "Skipped") {
    return lifts
      ? t("plan.skippedLifts", { title, lifts })
      : t("plan.skipped", { title });
  }
  return lifts ? t("plan.todayLifts", { title, lifts }) : t("plan.today", { title });
}

/** Completed log only. Feel is included when the athlete actually saved one. */
export function quoteWhatTheyDid(plan: TodayPlan): string {
  const title = planHeading(plan);
  const lifts = formatPlanLifts(plan);
  if (plan.status !== "Completed") {
    const queued = lifts
      ? t("plan.stillLifts", { title, lifts })
      : t("plan.still", { title });
    return t("plan.notFinished", { queued });
  }
  const feel = plan.user_feedback
    ? t("plan.feel", { feel: plan.user_feedback })
    : "";
  return lifts
    ? t("plan.loggedLifts", { title, lifts, feel })
    : t("plan.logged", { title, feel });
}

export function asksForTodayPlan(text: string | null): boolean {
  if (!text) return false;
  return /\b(today'?s plan|what('?s| is) (the |today'?s |my )?(plan|workout|session)|what am i (doing|training)|what do i train|what'?s on today)\b/i.test(
    text,
  ) || /\b(plan de hoy|qué (entreno|hago)|que (entreno|hago)|entrenamiento de hoy|sesión de hoy)\b/i.test(text);
}

export function asksWhatTheyDid(text: string | null): boolean {
  if (!text) return false;
  return /\b(what i did|what did i|what have i (done|logged|finished|do)|what i logged)\b/i.test(
    text,
  ) || /\b(qu[eé] (hice|registr[eé]|logu[eé]|entren[eé]))\b/i.test(text);
}

export function asksToChangeSession(text: string | null): boolean {
  if (!text) return false;
  if (detectRestRequest(text).rest) return true;
  return (
    /\b(swap|replace|change|different|instead|rest day|not this|another|don'?t want|do not want|too hard|easier|only got|cut volume|20 minutes|\d+\s*min(?:ute)?s?|don'?t have|do not have|can'?t do|cannot do|no machine|no bar|short on time|take out|remove this|skip this|hurts?|sore|injur(?:y|ed)|in pain)\b/i.test(
      text,
    ) ||
    /\b(cambia|reemplaza|c[aá]mbia(?:me|lo|la|r)?|sustituye|otro|muy duro|m[aá]s f[aá]cil|solo tengo|\d+\s*min(?:uto)?s?|equipo|no tengo|no quiero|no puedo|poco tiempo|quita(?:me|r)?|me duele|me lastim|lesi[oó]n|sin (?:barra|mancuerna|equipo|m[aá]quina))\b/i.test(
      text,
    ) ||
    /(?:no (?:est[aá]|hay).{0,24}(?:m[aá]quina|barra|equipo)|(?:m[aá]quina|barra|equipo).{0,24}no (?:est[aá]|hay))/i.test(
      text,
    )
  );
}

/** Minutes the athlete stated in chat ("30 min", "tengo 20 minutos"). Null if none. */
export function requestedSessionMinutes(text: string | null): number | null {
  if (!text) return null;
  const match = text.match(/\b(\d{1,3})\s*(?:min(?:ute|uto)?s?)\b/i);
  if (!match) return null;
  const minutes = Number.parseInt(match[1]!, 10);
  if (!Number.isFinite(minutes) || minutes < 5 || minutes > 240) return null;
  return minutes;
}

export function isConfirmGo(text: string | null): boolean {
  if (!text) return false;
  return /\blooks good\b|\blet'?s go\b|se ve bien|vamos/i.test(text);
}

function namesOtherDay(message: string, plan: TodayPlan): boolean {
  const text = message.toLowerCase();
  return plan.other_titles.some((title) => {
    const needle = title.trim().toLowerCase();
    return needle.length > 3 && text.includes(needle);
  });
}

/**
 * Keeps a trainer reply on the session Today is showing.
 * A proposal card is kept only when the athlete asked to change that session.
 */
export function groundTrainerReply(
  response: TrainerResponse,
  userText: string | null,
  plan: TodayPlan | null | undefined,
  limits?: { sessionMinutes?: number },
): TrainerResponse {
  return capProposalDuration(groundTrainerReplyInner(response, userText, plan), userText, limits?.sessionMinutes);
}

function groundTrainerReplyInner(
  response: TrainerResponse,
  userText: string | null,
  plan: TodayPlan | null | undefined,
): TrainerResponse {
  const rest = detectRestRequest(userText);
  if (rest.rest && plan?.status !== "Completed" && plan?.status !== "Skipped") {
    // Explicit rest request only. An active split / queued workout is not
    // rewritten just because the copy mentioned descanso.
    const guarded = enforceRestReply(response, {
      language: rest.language ?? getLanguage(),
      planLiftNames: (plan?.exercises ?? []).map((exercise) => exercise.exercise_name),
    });
    return guarded as TrainerResponse;
  }

  if (
    hasActiveScheduledSession(plan) &&
    response.type === "Active Recovery" &&
    !rest.rest
  ) {
    const quote = plan ? describeTodayPlan(plan) : "";
    return {
      ...response,
      type: "Workout",
      exercises: [],
      message: quote || response.message,
    };
  }

  if (!plan) return response;
  const quote = describeTodayPlan(plan);
  if (!quote) return response;

  if (asksWhatTheyDid(userText)) {
    return { ...response, exercises: [], message: quoteWhatTheyDid(plan) };
  }
  if (asksForTodayPlan(userText)) {
    return { ...response, exercises: [], message: quote };
  }

  const changing = asksToChangeSession(userText);
  const locked =
    plan.status === "Pending" ||
    plan.status === "Completed" ||
    plan.status === "Skipped";

  if (
    !changing &&
    locked &&
    (response.exercises.length > 0 || namesOtherDay(response.message, plan))
  ) {
    return {
      ...response,
      exercises: [],
      message: plan.status === "Completed" ? quoteWhatTheyDid(plan) : quote,
    };
  }

  if (!changing && namesOtherDay(response.message, plan)) {
    return { ...response, exercises: [], message: quote };
  }

  return response;
}

function capProposalDuration(
  response: TrainerResponse,
  userText: string | null,
  sessionMinutes?: number,
): TrainerResponse {
  if (response.exercises.length === 0) return response;
  const cap = requestedSessionMinutes(userText) ?? sessionMinutes;
  if (cap == null) return response;
  return { ...response, exercises: trimExercisesToMinutes(response.exercises, cap) };
}

