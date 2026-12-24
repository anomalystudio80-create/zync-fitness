import type { ZyncIntelligenceInsight } from "@/lib/intelligence/insights";
import type { CalorieVisibilityMode } from "@/lib/nutritionIntelligence/types";

const CALORIE_KEY = /^(calories|kcal|calorie_target|calorie_adherence_pct|kcal_delta|kcal_remaining|kcal_progress_pct|avg_recorded_kcal|recorded_kcal|pending_unconfirmed_kcal|calorie_completeness|atwater)$/i;
const MACRO_KEY = /^(protein_g|carbs_g|fat_g|protein_progress_pct|macro_target|protein_target|carbs_target|fat_target)$/i;
const CALORIE_IN_KEY = /kcal|calorie|atwater/i;
const MACRO_IN_KEY = /protein_g|carbs_g|fat_g|macro/i;

const CALORIE_UNIT =
  "(?:kilocalor(?:ie|ía|ia)s?|kilo\\s*calor(?:ie|ía|ia)s?|calor(?:ie|ía|ia)s?|kcals?|cals?)";
const CALORIE_TEXT = new RegExp(
  `(\\d[\\d.,]*)\\s*${CALORIE_UNIT}\\b|\\b${CALORIE_UNIT}\\s*:\\s*(\\d[\\d.,]*)|\\b(?:déficit|deficit|superávit|surplus)\\s*(?:de\\s*)?(\\d[\\d.,]*)`,
  "gi",
);
const MACRO_TEXT =
  /(\d[\d.,]*)\s*g(?:ramos?)?\s*(?:de\s+)?(?:prote[ií]na|carbohidratos?|carbs?|grasa|fat|protein)/gi;

export const CALORIE_FIELD_NAMES = [
  "calories",
  "kcal",
  "calorie_target",
  "calorie_adherence_pct",
  "kcal_delta",
  "atwater",
] as const;

function shouldStripKey(key: string, mode: CalorieVisibilityMode): boolean {
  if (mode === "standard") return false;
  if (key === "atwater") return true;
  if (CALORIE_KEY.test(key) || CALORIE_IN_KEY.test(key)) return true;
  if (mode === "qualitative" && (MACRO_KEY.test(key) || MACRO_IN_KEY.test(key))) return true;
  return false;
}

export function stripCalorieFields<T>(payload: T, mode: CalorieVisibilityMode): T {
  if (mode === "standard") return payload;
  return stripWalk(payload, mode) as T;
}

function stripWalk(value: unknown, mode: CalorieVisibilityMode): unknown {
  if (typeof value === "string") return filterCoachOutput(value, mode);
  if (Array.isArray(value)) return value.map((item) => stripWalk(item, mode));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      if (shouldStripKey(key, mode)) continue;
      if (key === "supporting_metric_refs" && Array.isArray(child)) {
        out[key] = child
          .filter((ref) => {
            if (!ref || typeof ref !== "object") return true;
            const metricKey = (ref as { metric_key?: string }).metric_key ?? "";
            return !shouldStripKey(metricKey, mode);
          })
          .map((ref) => stripWalk(ref, mode));
        continue;
      }
      out[key] = stripWalk(child, mode);
    }
    return out;
  }
  return value;
}

export function stripInsightsForCoach(
  insights: readonly ZyncIntelligenceInsight[],
  mode: CalorieVisibilityMode,
): ZyncIntelligenceInsight[] {
  if (mode === "standard") return [...insights];
  return insights.map((insight) => {
    const stripped = stripCalorieFields(insight, mode);
    return {
      ...stripped,
      safety_restrictions: {
        ...stripped.safety_restrictions,
        hide_calories_when_user_opted_out: true,
      },
    };
  });
}

export function filterCoachOutput(text: string, mode: CalorieVisibilityMode): string {
  if (mode === "standard") return text;
  let out = text.replace(CALORIE_TEXT, "un valor energético");
  if (mode === "qualitative") {
    out = out.replace(MACRO_TEXT, "una cantidad de macronutrientes");
  }
  return out;
}

export function coachPayloadForVisibility(
  payload: Record<string, unknown>,
  mode: CalorieVisibilityMode,
): Record<string, unknown> {
  return stripCalorieFields(payload, mode);
}
