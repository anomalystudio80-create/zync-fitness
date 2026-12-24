import type {
  MealEventPayloadV1,
  NutritionTargetPayloadV1,
} from "@/lib/nutritionIntelligence/types";

export const LOG_MEAL_EVENT_RPC = "log_meal_event" as const;
export const CORRECT_MEAL_EVENT_RPC = "correct_meal_event" as const;
export const VOID_MEAL_EVENT_RPC = "void_meal_event" as const;
export const RESTORE_MEAL_EVENT_RPC = "restore_meal_event" as const;
export const SET_NUTRITION_TARGET_RPC = "set_nutrition_target" as const;
export const LOG_BODYWEIGHT_RPC = "log_bodyweight" as const;
export const MARK_DAY_NUTRITION_STATUS_RPC = "mark_day_nutrition_status" as const;
export const UPSERT_MEAL_MEMORY_RPC = "upsert_meal_memory" as const;
export const ARCHIVE_MEAL_MEMORY_RPC = "archive_meal_memory" as const;
export const REPEAT_MEAL_MEMORY_RPC = "repeat_meal_memory" as const;
export const UPSERT_INSIGHT_ACK_RPC = "upsert_insight_acknowledgement" as const;
export const SET_NUTRITION_SAFETY_ATTESTATION_RPC = "set_nutrition_safety_attestation" as const;

export const N1_WRITE_RPCS = [
  LOG_MEAL_EVENT_RPC,
  CORRECT_MEAL_EVENT_RPC,
  VOID_MEAL_EVENT_RPC,
  RESTORE_MEAL_EVENT_RPC,
  SET_NUTRITION_TARGET_RPC,
  LOG_BODYWEIGHT_RPC,
  MARK_DAY_NUTRITION_STATUS_RPC,
  UPSERT_MEAL_MEMORY_RPC,
  ARCHIVE_MEAL_MEMORY_RPC,
  UPSERT_INSIGHT_ACK_RPC,
  SET_NUTRITION_SAFETY_ATTESTATION_RPC,
] as const;

export const N3_WRITE_RPCS = [
  ...N1_WRITE_RPCS,
  REPEAT_MEAL_MEMORY_RPC,
] as const;

export function mealLoggedKey(mealId: string): string {
  return `meal_logged:${mealId}`;
}

export function mealCorrectedKey(mealId: string, actionUuid: string): string {
  return `meal_corrected:${mealId}:${actionUuid}`;
}

export function mealVoidedKey(mealId: string, actionUuid: string): string {
  return `meal_voided:${mealId}:${actionUuid}`;
}

export function mealRestoredKey(mealId: string, actionUuid: string): string {
  return `meal_restored:${mealId}:${actionUuid}`;
}

export function dayStatusKey(localDate: string, actionUuid: string): string {
  return `day_status_marked:${localDate}:${actionUuid}`;
}

/** Strip client evidence_class before hashing / sending (NDI-04b). */
export function mealPayloadForRpc(payload: MealEventPayloadV1): MealEventPayloadV1 {
  return {
    ...payload,
    items: payload.items.map(({ evidence_class: _ignored, ...item }) => item),
  };
}

export function targetPayloadForRpc(payload: NutritionTargetPayloadV1): NutritionTargetPayloadV1 {
  return payload;
}
