/** Stored weight is always kilograms. Profile may display pounds. */

export type WeightUnit = "kg" | "lbs";

const LBS_PER_KG = 2.2046226218;

export function kgToLbs(kg: number): number {
  return kg * LBS_PER_KG;
}

export function lbsToKg(lbs: number): number {
  return lbs / LBS_PER_KG;
}

export function roundUnit(value: number, precision: number): number {
  const factor = 10 ** precision;
  return Math.round(value * factor) / factor;
}
