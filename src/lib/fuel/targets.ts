import type { Objective, UserProfile } from "@/types/database";

export type ComputedFuelTarget = {
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  /** True when biological sex is missing and the male Mifflin formula was used. */
  approximate: boolean;
};

type TargetInput = Pick<
  UserProfile,
  "biological_sex" | "age" | "weight_kg" | "height_cm" | "objective"
>;

/**
 * Mifflin–St Jeor BMR, then a 3-day lifting activity factor (1.375).
 * Male:   10*kg + 6.25*cm − 5*age + 5
 * Female: 10*kg + 6.25*cm − 5*age − 161
 * Unknown sex uses the male formula and is marked approximate.
 */
export function computeFuelTarget(profile: TargetInput | null): ComputedFuelTarget | null {
  if (!profile) return null;
  const kg = profile.weight_kg;
  const cm = profile.height_cm;
  const age = profile.age;
  if (kg == null || cm == null || age == null) return null;
  if (kg <= 0 || cm <= 0 || age <= 0) return null;

  const approximate = profile.biological_sex == null;
  const sexOffset = profile.biological_sex === "female" ? -161 : 5;
  const bmr = 10 * kg + 6.25 * cm - 5 * age + sexOffset;
  const tdee = bmr * 1.375;
  const plan = planFor(profile.objective);
  const calories = roundTo10(Math.max(1400, tdee + plan.delta));
  const protein_g = Math.round(kg * plan.proteinPerKg);
  const fatShare = plan.fatShare;
  let fat_g = Math.round((calories * fatShare) / 9);
  let carbKcal = calories - protein_g * 4 - fat_g * 9;
  if (carbKcal < 0) {
    fat_g = Math.max(0, Math.floor((calories - protein_g * 4) / 9));
    carbKcal = calories - protein_g * 4 - fat_g * 9;
  }
  const carbs_g = Math.max(0, Math.round(carbKcal / 4));

  return { calories, protein_g, carbs_g, fat_g, approximate };
}

function planFor(objective: Objective): {
  delta: number;
  proteinPerKg: number;
  fatShare: number;
} {
  switch (objective) {
    case "Hypertrophy":
    case "Strength":
      return { delta: 250, proteinPerKg: 2, fatShare: 0.25 };
    case "Fat Loss":
      return { delta: -400, proteinPerKg: 2.2, fatShare: 0.25 };
    case "Marathon":
      return { delta: 150, proteinPerKg: 1.6, fatShare: 0.2 };
    case "General Health":
      return { delta: 0, proteinPerKg: 1.6, fatShare: 0.25 };
  }
}

function roundTo10(value: number): number {
  return Math.round(value / 10) * 10;
}
