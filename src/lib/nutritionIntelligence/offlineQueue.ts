import { mealCorrectedKey, mealLoggedKey, mealVoidedKey } from "@/lib/nutritionIntelligence/rpc";

export const NUTRITION_OUTBOX_PREFIX = "zync.nutrition.outbox.v1" as const;

export type OfflineOpKind = "log_meal_event" | "correct_meal_event" | "void_meal_event" | "restore_meal_event";

export type OfflineQueueOp = {
  client_op_id: string;
  user_id: string;
  kind: OfflineOpKind;
  payload: Record<string, unknown>;
  local_date: string;
  recorded_timezone: string;
  eaten_at: string | null;
  created_at: string;
  attempts: number;
  status: "pending" | "acked" | "conflict";
};

export type OfflineKv = {
  read(key: string): string | null;
  write(key: string, value: string): void;
  remove(key: string): void;
};

export function outboxKey(userId: string): string {
  return `${NUTRITION_OUTBOX_PREFIX}:${userId}`;
}

function readQueue(kv: OfflineKv, userId: string): OfflineQueueOp[] {
  const raw = kv.read(outboxKey(userId));
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as OfflineQueueOp[]) : [];
  } catch {
    return [];
  }
}

function writeQueue(kv: OfflineKv, userId: string, ops: OfflineQueueOp[]): void {
  kv.write(outboxKey(userId), JSON.stringify(ops));
}

export function enqueueOfflineOp(kv: OfflineKv, op: Omit<OfflineQueueOp, "attempts" | "status">): OfflineQueueOp {
  const queue = readQueue(kv, op.user_id);
  const existing = queue.find((row) => row.client_op_id === op.client_op_id);
  if (existing) return existing;
  const next: OfflineQueueOp = { ...op, attempts: 0, status: "pending" };
  writeQueue(kv, op.user_id, [...queue, next]);
  return next;
}

export function pendingOfflineOps(kv: OfflineKv, userId: string): OfflineQueueOp[] {
  return readQueue(kv, userId).filter((op) => op.status === "pending");
}

/**
 * Idempotent replay: the same client_op_id never creates a second pending op.
 * After ack, retries return the acked row. Cross-user keys never mix.
 */
export function replayOfflineOp(
  kv: OfflineKv,
  userId: string,
  clientOpId: string,
  apply: (op: OfflineQueueOp) => { idempotent_replay: boolean; event_id: string },
): { op: OfflineQueueOp; result: { idempotent_replay: boolean; event_id: string } | null } {
  const queue = readQueue(kv, userId);
  const idx = queue.findIndex((row) => row.client_op_id === clientOpId);
  if (idx < 0) return { op: null as unknown as OfflineQueueOp, result: null };
  const op = queue[idx]!;
  if (op.user_id !== userId) {
    throw new Error("403 forbidden");
  }
  if (op.status === "acked") {
    return { op, result: { idempotent_replay: true, event_id: String(op.payload.event_id ?? "") } };
  }
  const result = apply(op);
  const acked: OfflineQueueOp = {
    ...op,
    attempts: op.attempts + 1,
    status: "acked",
    payload: { ...op.payload, event_id: result.event_id },
  };
  const next = queue.slice();
  next[idx] = acked;
  writeQueue(kv, userId, next);
  return { op: acked, result };
}

export function memoryKv(): OfflineKv & { store: Map<string, string> } {
  const store = new Map<string, string>();
  return {
    store,
    read: (key) => store.get(key) ?? null,
    write: (key, value) => {
      store.set(key, value);
    },
    remove: (key) => {
      store.delete(key);
    },
  };
}

export function offlineLogKey(mealId: string): string {
  return mealLoggedKey(mealId);
}

export function offlineCorrectKey(mealId: string, actionUuid: string): string {
  return mealCorrectedKey(mealId, actionUuid);
}

export function offlineVoidKey(mealId: string, actionUuid: string): string {
  return mealVoidedKey(mealId, actionUuid);
}
