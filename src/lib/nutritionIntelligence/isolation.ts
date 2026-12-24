/** Per-user key isolation for stores, caches, and offline queues. */

export const NUTRITION_STORE_PREFIX = "zync.nutrition" as const;

export function userScopedKey(userId: string, suffix: string): string {
  const id = userId.trim();
  if (!id) throw new Error("403 forbidden");
  if (suffix.includes(":") && suffix.split(":")[0] !== id) {
    throw new Error("403 forbidden");
  }
  return `${NUTRITION_STORE_PREFIX}.${suffix}:${id}`;
}

export function assertSameUser(ownerId: string, actorId: string): void {
  if (!ownerId || !actorId || ownerId !== actorId) {
    throw new Error("403 forbidden");
  }
}

export function calorieVisibilityKey(userId: string): string {
  return userScopedKey(userId, "calorieVisibility.v1");
}

export function mealMemoryCacheKey(userId: string): string {
  return userScopedKey(userId, "mealMemory.v1");
}

export function insightAckCacheKey(userId: string): string {
  return userScopedKey(userId, "insightAck.v1");
}
