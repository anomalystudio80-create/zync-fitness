import { hasPhotoOriginTag, stripPhotoOrigin } from "@/lib/fuel/photoOrigin";
import { DEFAULT_TIMEZONE, NUTRITION_RULE_SET_VERSION } from "@/lib/macroIntelligence/versions";
import {
  appendEvent,
  emptyLedger,
  macroTargetSetEvent,
  mealLoggedEvent,
  nextSeq,
  type Ledger,
} from "@/lib/macroIntelligence/ledger";
import type {
  ConfirmationState,
  LedgerEvent,
  SourceType,
} from "@/lib/macroIntelligence/types";
import type { FuelEntry, FuelSource, FuelTarget } from "@/types/database";

export type FuelAdaptOptions = {
  userId: string;
  timezone?: string;
  asOf?: Date;
};

/**
 * Project existing `fuel_entries` / `fuel_targets` into ledger events.
 *
 * Photo rows become `ai_estimate` + `unconfirmed` so they never count as
 * verified nutrition truth until a `meal_corrected` confirms them. Nothing
 * is inferred: missing weigh-ins stay missing.
 */
export function eventsFromFuel(
  entries: readonly FuelEntry[],
  target: FuelTarget | null,
  options: FuelAdaptOptions,
): LedgerEvent[] {
  const timezone = options.timezone ?? DEFAULT_TIMEZONE;
  let ledger: Ledger = emptyLedger();
  const sorted = [...entries].sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return a.created_at.localeCompare(b.created_at);
  });

  if (target) {
    const firstDate = sorted[0]?.date ?? target.updated_at.slice(0, 10);
    const event = macroTargetSetEvent({
      event_id: `fuel-target:${options.userId}:${target.updated_at}`,
      user_id: options.userId,
      recorded_at: target.updated_at,
      seq: nextSeq(ledger.events),
      idempotency_key: `macro_target_set:fuel:${options.userId}:${target.updated_at}`,
      local_date: firstDate,
      timezone,
      source: "legacy",
      payload: {
        calories: target.calories,
        protein_g: target.protein_g,
        carbs_g: target.carbs_g,
        fat_g: target.fat_g,
        effective_local_date: firstDate,
        nutrition_rule_set_version: NUTRITION_RULE_SET_VERSION,
      },
    });
    ledger = appendEvent(ledger, event).ledger;
  }

  for (const entry of sorted) {
    const sourceType = sourceTypeOf(entry.source, entry.name);
    const confirmation = confirmationOf(entry.source, entry.name);
    const displayName = stripPhotoOrigin(entry.name);
    const event = mealLoggedEvent({
      event_id: `fuel-entry:${entry.id}`,
      user_id: options.userId,
      recorded_at: entry.created_at,
      seq: nextSeq(ledger.events),
      idempotency_key: `meal_logged:fuel:${entry.id}`,
      local_date: entry.date,
      timezone,
      source: confirmation === "unconfirmed" ? "ai" : "player_confirmed",
      payload: {
        meal_id: entry.id,
        slot: entry.slot,
        raw_input: displayName,
        portion: { grams: entry.grams, confirmed: confirmation !== "unconfirmed" },
        items: [
          {
            name: displayName,
            calories: entry.calories,
            protein_g: entry.protein_g,
            carbs_g: entry.carbs_g,
            fat_g: entry.fat_g,
            grams: entry.grams,
            source_type: sourceType,
            confirmation_state: confirmation,
          },
        ],
        nutrition_rule_set_version: NUTRITION_RULE_SET_VERSION,
      },
    });
    ledger = appendEvent(ledger, event).ledger;
  }

  return ledger.events;
}

/**
 * Live CHECK still stores photo estimates as `text`. Origin is recovered
 * from `source === "photo"` (when live) or the persisted name tag.
 */
export function isUnconfirmedPhotoEstimate(
  source: FuelSource,
  name?: string | null,
): boolean {
  return source === "photo" || hasPhotoOriginTag(name ?? "");
}

export function sourceTypeOf(source: FuelSource, name?: string | null): SourceType {
  if (isUnconfirmedPhotoEstimate(source, name)) return "ai_estimate";
  if (source === "manual") return "user_manual";
  return "nutrition_db";
}

export function confirmationOf(
  source: FuelSource,
  name?: string | null,
): ConfirmationState {
  return isUnconfirmedPhotoEstimate(source, name) ? "unconfirmed" : "user_confirmed";
}
