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

/**
 * Age / weight / height are Profile-only and never collected in onboarding.
 * Blank is valid; a filled value must sit inside the database check bounds.
 */
export function isOptionalMetricOk(
  value: number | null,
  limits: { min: number; max: number },
): boolean {
  return value === null || inProfileRange(value, limits);
}

/**
 * Save is allowed when something actually changed, equipment is still
 * selected, and any filled metrics are in range. Blank metrics do not block
 * name / goal / equipment edits.
 */
export function profileSaveAllowed(input: {
  dirty: boolean;
  equipmentCount: number;
  age: number | null;
  weight: number | null;
  height: number | null;
}): boolean {
  if (!input.dirty) return false;
  if (input.equipmentCount < 1) return false;
  return (
    isOptionalMetricOk(input.age, PROFILE_LIMITS.age) &&
    isOptionalMetricOk(input.weight, PROFILE_LIMITS.weight) &&
    isOptionalMetricOk(input.height, PROFILE_LIMITS.height)
  );
}
