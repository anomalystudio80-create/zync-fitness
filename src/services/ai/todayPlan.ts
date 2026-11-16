import { formatExerciseVolume } from "@/lib/exerciseLog";
import type { TodayPlan, TrainerResponse } from "@/services/ai/types";

import { t } from "@/i18n";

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
  return /\b(swap|replace|change|different|instead|rest day|not this|another|don'?t want|do not want|too hard|easier|only got|cut volume|20 minutes)\b/i.test(
    text,
  ) || /\b(cambia|reemplaza|otro|descanso|muy duro|m[aá]s f[aá]cil|solo tengo|20 minutos|equipo)\b/i.test(text);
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
): TrainerResponse {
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
