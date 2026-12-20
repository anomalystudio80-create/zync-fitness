import type { MealItem, SourceType } from "@/lib/macroIntelligence/types";

/**
 * Verified nutrition truth. Unconfirmed rows — especially AI photo/text
 * estimates — are never silently counted. Confirming an estimate is an
 * explicit athlete action (mirrors pending/unknown sets in Muscle Intelligence).
 */
export function isVerifiedItem(item: MealItem): boolean {
  return (
    item.confirmation_state === "user_confirmed" ||
    item.confirmation_state === "user_corrected"
  );
}

export function isFlaggedEstimate(item: MealItem): boolean {
  return item.confirmation_state === "unconfirmed";
}

export function describeRejectedItem(item: MealItem): string | null {
  if (isVerifiedItem(item)) return null;
  if (item.source_type === "ai_estimate") return "unconfirmed_ai_estimate";
  return `unconfirmed:${item.source_type}`;
}

export function isSourceType(value: unknown): value is SourceType {
  return (
    value === "barcode_verified" ||
    value === "nutrition_db" ||
    value === "user_manual" ||
    value === "ai_estimate"
  );
}
