/**
 * Mirrors `touch_workout_lock` DELETE rules in
 * `supabase/migrations/20261221004000_allow_account_delete_cascade_on_workouts.sql`.
 *
 * Completed / locked workouts stay immutable for `authenticated` / `anon`.
 * Account deletion (parent `public.users` row gone, or service_role / postgres)
 * must cascade.
 */
export type WorkoutDeleteRole =
  | "authenticated"
  | "anon"
  | "service_role"
  | "postgres"
  | "supabase_admin"
  | "supabase_auth_admin"
  | string;

export function isWorkoutDeleteLocked(input: {
  status: string;
  lockedAt?: string | null;
}): boolean {
  if (input.status === "Completed") return true;
  return input.lockedAt != null && input.lockedAt !== "";
}

export function shouldAllowLockedWorkoutDelete(input: {
  status: string;
  lockedAt?: string | null;
  parentUserExists: boolean;
  role: WorkoutDeleteRole;
}): boolean {
  if (!isWorkoutDeleteLocked(input)) return true;
  if (!input.parentUserExists) return true;
  return isPrivilegedWorkoutDeleteRole(input.role);
}

export function isPrivilegedWorkoutDeleteRole(role: WorkoutDeleteRole): boolean {
  return (
    role === "postgres" ||
    role === "service_role" ||
    role === "supabase_admin" ||
    role === "supabase_auth_admin"
  );
}
