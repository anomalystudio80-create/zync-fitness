/**
 * Bounds match the check constraints in `supabase/migrations/0001_init.sql`.
 * Keep onboarding and Profile on the same limits so invalid input is rejected
 * in the UI instead of failing at the database.
 */
export const PROFILE_LIMITS = {
  age: { min: 13, max: 100 },
  weight: { min: 20, max: 400 },
  height: { min: 80, max: 260 },
} as const;

export function inProfileRange(
  value: number | null,
  limits: { min: number; max: number },
): boolean {
  return value !== null && value >= limits.min && value <= limits.max;
}
