import type { ZyncIntelligenceInsight } from "@/lib/intelligence/insights";
import type { DailyNutritionRow } from "@/lib/nutritionIntelligence/daily";
import { bucketNumber } from "@/lib/nutritionIntelligence/math";
import { sha256Hex } from "@/lib/nutritionIntelligence/sha256";
import {
  FINGERPRINT_GRAM_BUCKET,
  FINGERPRINT_KCAL_BUCKET,
  FINGERPRINT_RATIO_BUCKET,
} from "@/lib/nutritionIntelligence/versions";

function isKcalKey(key: string): boolean {
  return /kcal|calorie/i.test(key);
}

function isGramKey(key: string): boolean {
  return /_g$|grams|protein|carbs|fat/i.test(key) && !isKcalKey(key);
}

function isRatioKey(key: string): boolean {
  return /share|ratio|pct|percent|adherence|coverage/i.test(key);
}

export function bucketMetric(key: string, value: number): number {
  if (isKcalKey(key)) return bucketNumber(value, FINGERPRINT_KCAL_BUCKET);
  if (isRatioKey(key)) return bucketNumber(value, FINGERPRINT_RATIO_BUCKET);
  if (isGramKey(key)) return bucketNumber(value, FINGERPRINT_GRAM_BUCKET);
  return value;
}

function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortValue);
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b));
    const out: Record<string, unknown> = {};
    for (const [k, v] of entries) out[k] = sortValue(v);
    return out;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return Number.isInteger(value) ? value : Number(value.toFixed(4));
  }
  return value;
}

export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortValue(value));
}

export function completenessBitmap(days: readonly DailyNutritionRow[]): string {
  return days.map((d) => `${d.local_date}:${d.completeness}`).join("|");
}

export function evidenceFingerprint(input: {
  rule_set_version: string;
  period: { start_local_date: string; end_local_date: string; window_kind: string };
  supporting_metrics: Array<{ metric_key: string; value: number | string | boolean | null }>;
  days: readonly DailyNutritionRow[];
  max_seq: number;
}): string {
  const bucketed = input.supporting_metrics.map((m) => ({
    metric_key: m.metric_key,
    value: typeof m.value === "number" ? bucketMetric(m.metric_key, m.value) : m.value,
  }));
  return sha256Hex(
    canonicalJson({
      rule_set_version: input.rule_set_version,
      period: input.period,
      supporting_metrics: bucketed,
      completeness_bitmap: completenessBitmap(input.days),
      max_seq: input.max_seq,
    }),
  );
}

export function fingerprintForInsight(
  insight: Pick<ZyncIntelligenceInsight, "rule_set_version" | "observation_period" | "supporting_metric_refs">,
  days: readonly DailyNutritionRow[],
  maxSeq: number,
): string {
  return evidenceFingerprint({
    rule_set_version: insight.rule_set_version,
    period: {
      start_local_date: insight.observation_period.start_local_date,
      end_local_date: insight.observation_period.end_local_date,
      window_kind: insight.observation_period.window_kind,
    },
    supporting_metrics: insight.supporting_metric_refs.map((m) => ({
      metric_key: m.metric_key,
      value: m.value,
    })),
    days,
    max_seq: maxSeq,
  });
}
