/**
 * Whether Coach already has an active scheduled workout (queued or the
 * athlete's declared split day). Used so a rest-day card cannot overwrite
 * Push/Pull/Legs or a user-declared session.
 */
export function hasActiveScheduledSession(plan: {
  type?: string | null;
  status?: string | null;
  exercises?: readonly unknown[] | null;
  protocol_title?: string | null;
} | null | undefined): boolean {
  if (!plan) return false;
  if (plan.status === "Completed" || plan.status === "Skipped") return false;
  if (plan.type !== "Workout") return false;
  return (plan.exercises?.length ?? 0) > 0 || Boolean(plan.protocol_title);
}
