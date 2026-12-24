import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/ui/ScaledText";

import { Pill } from "@/components/ui/Pill";
import { SurfaceCard } from "@/components/ui/SurfaceCard";
import { Body, Heading, Label } from "@/components/ui/Typography";
import { t } from "@/i18n";
import { TYPE } from "@/lib/fonts";
import type { NutritionDashboardModel } from "@/lib/nutritionIntelligence/dashboard";
import { hidesCalories } from "@/lib/nutritionIntelligence/calorieVisibility";
import type { MealMemoryTemplateV1 } from "@/lib/nutritionIntelligence/mealMemory";
import { ZYNC } from "@/lib/theme";

const OBSERVATION_LABEL: Record<string, string> = {
  "nutrition.logging_coverage": "nutrition.observationCoverage",
  "nutrition.protein_consistency": "nutrition.observationProtein",
  "nutrition.weekend_weekday_pattern": "nutrition.observationWeekend",
  "nutrition.evidence_quality": "nutrition.observationEvidence",
};

function honestyKey(honesty: NutritionDashboardModel["q1"]["honesty"]): string {
  return t(`nutrition.honesty.${honesty}`);
}

function energyText(model: NutritionDashboardModel, kcal: number | null): string {
  if (hidesCalories(model.mode)) return t("nutrition.energyHidden");
  if (kcal == null) return t("nutrition.unknownValue");
  return `${kcal} kcal`;
}

export function NutritionDashboard({
  model,
  memories = [],
  onRepeatMemory,
  repeatingId = null,
}: {
  model: NutritionDashboardModel;
  memories?: readonly MealMemoryTemplateV1[];
  onRepeatMemory?: (memory: MealMemoryTemplateV1) => void;
  repeatingId?: string | null;
}) {
  const hidden = hidesCalories(model.mode);
  return (
    <View
      accessibilityLabel={t("nutrition.a11yDashboard")}
      testID="nutrition-n4-dashboard"
      style={styles.stack}
    >
      <View>
        <Label style={styles.kicker}>{t("nutrition.kicker")}</Label>
        <Heading accessibilityRole="header" style={styles.title}>
          {t("nutrition.title")}
        </Heading>
      </View>

      <SurfaceCard>
        <View accessibilityLabel={t("nutrition.a11yQ1")}>
          <Label style={styles.q}>{t("nutrition.q1")}</Label>
          <Body style={styles.honesty}>{honestyKey(model.q1.honesty)}</Body>
          {hidden ? (
            <Body accessibilityLabel={t("nutrition.a11yHidden")} style={styles.hiddenNote}>
              {t("nutrition.energyHidden")}
            </Body>
          ) : (
            <Text style={styles.metric}>{energyText(model, model.q1.recorded_kcal)}</Text>
          )}
          {model.q1.meals.length === 0 ? (
            <Body style={styles.note}>{t("nutrition.emptyMeals")}</Body>
          ) : (
            model.q1.meals.map((meal, index) => (
              <View key={`${meal.meal_id}-${index}`} style={styles.mealRow}>
                <Body numberOfLines={1} style={styles.mealName}>
                  {meal.name}
                </Body>
                <Pill
                  label={
                    meal.confirmation === "confirmed"
                      ? t("nutrition.confirmedBadge")
                      : meal.confirmation === "unresolved"
                        ? t("nutrition.unresolvedBadge")
                        : t("nutrition.estimatedBadge")
                  }
                  tone={meal.confirmation === "confirmed" ? "steel" : "orange"}
                />
                <Body style={styles.mealEnergy}>
                  {hidden
                    ? t("nutrition.energyHidden")
                    : meal.confirmation === "unresolved" || meal.calories == null
                      ? t("nutrition.unknownValue")
                      : `${meal.calories} kcal`}
                </Body>
              </View>
            ))
          )}
        </View>
      </SurfaceCard>

      <SurfaceCard>
        <View accessibilityLabel={t("nutrition.a11yQ2")}>
          <Label style={styles.q}>{t("nutrition.q2")}</Label>
          {model.q2.weekly_suppressed ? (
            <Body style={styles.honesty}>{t("nutrition.weeklySuppressed")}</Body>
          ) : (
            <Body style={styles.note}>{t("nutrition.coverageOk")}</Body>
          )}
          {model.q2.observations.length === 0 ? (
            <Body style={styles.note}>{t("nutrition.noObservations")}</Body>
          ) : (
            model.q2.observations.map((obs) => (
              <View key={obs.insight_id} style={styles.obsRow}>
                <MaterialCommunityIcons name="eye-outline" size={16} color={ZYNC.steel} />
                <Body style={styles.obsText}>
                  {t(OBSERVATION_LABEL[obs.insight_type] ?? "nutrition.observationCoverage")}
                </Body>
              </View>
            ))
          )}
        </View>
      </SurfaceCard>

      <SurfaceCard>
        <View accessibilityLabel={t("nutrition.a11yQ3")}>
          <Label style={styles.q}>{t("nutrition.q3")}</Label>
          {model.q3.shown ? (
            <>
              <Body style={styles.honesty}>{t("nutrition.trainingShown")}</Body>
              <Body style={styles.note}>{t("nutrition.causalBan")}</Body>
              <Body style={styles.note}>{t("nutrition.noExerciseKcal")}</Body>
            </>
          ) : (
            <Body style={styles.honesty}>
              {model.q3.suppressed_reason === "no_training_context"
                ? t("nutrition.trainingHiddenMuscle")
                : t("nutrition.trainingHiddenCoverage")}
            </Body>
          )}
        </View>
      </SurfaceCard>

      <SurfaceCard>
        <View accessibilityLabel={t("nutrition.a11yMemory")}>
          <Label style={styles.q}>{t("nutrition.memoryTitle")}</Label>
          <Body style={styles.note}>{t("nutrition.memoryRepeatHint")}</Body>
          {memories.length === 0 ? (
            <Body style={styles.note}>{t("nutrition.memoryEmpty")}</Body>
          ) : (
            memories.map((memory) => (
              <View key={memory.meal_memory_id} style={styles.memoryRow}>
                <Body style={styles.mealName}>{memory.title}</Body>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t("nutrition.repeatMeal")}
                  disabled={repeatingId === memory.meal_memory_id}
                  onPress={() => onRepeatMemory?.(memory)}
                  style={({ pressed }) => [styles.repeat, pressed && { opacity: 0.7 }]}
                >
                  <Text style={styles.repeatLabel}>
                    {repeatingId === memory.meal_memory_id ? t("nutrition.repeating") : t("nutrition.repeatMeal")}
                  </Text>
                </Pressable>
              </View>
            ))
          )}
        </View>
      </SurfaceCard>
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 12 },
  kicker: { fontSize: 11, letterSpacing: 1.4 },
  title: { marginTop: 4, fontSize: 28, lineHeight: 32 },
  q: { fontSize: 11, letterSpacing: 1.2, marginBottom: 8 },
  honesty: { fontSize: 14, lineHeight: 20, color: ZYNC.ink },
  note: { marginTop: 8, fontSize: 13, lineHeight: 18, color: ZYNC.ghost },
  hiddenNote: { marginTop: 8, fontSize: 13, color: ZYNC.steel },
  metric: { ...TYPE.clash, marginTop: 10, fontSize: 28, color: ZYNC.ink },
  mealRow: {
    marginTop: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  mealName: { flex: 1, fontSize: 13, minWidth: 0 },
  mealEnergy: { fontSize: 12, color: ZYNC.ghost },
  obsRow: { marginTop: 10, flexDirection: "row", alignItems: "center", gap: 8 },
  obsText: { fontSize: 13, flex: 1 },
  memoryRow: { marginTop: 12, flexDirection: "row", alignItems: "center", gap: 10 },
  repeat: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: "rgba(255,92,0,0.14)",
  },
  repeatLabel: { ...TYPE.satoshiBold, fontSize: 12, color: ZYNC.orange },
});
