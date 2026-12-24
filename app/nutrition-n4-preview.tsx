/**
 * Unauthenticated Phase N4 screenshot surface.
 * ?screen=dashboard|scanner|memory  &lang=en|es  &mode=standard|macros_only|qualitative  &state=normal|incomplete
 */
import { useLocalSearchParams } from "expo-router";
import { useEffect } from "react";
import { ScrollView, View } from "react-native";

import { NutritionDashboard } from "@/components/nutrition/NutritionDashboard";
import { ScannerConfirmation } from "@/components/nutrition/ScannerConfirmation";
import { Screen } from "@/components/ui/Screen";
import { setLanguage } from "@/i18n";
import {
  previewIncompleteDashboard,
  previewMemories,
  previewNormalDashboard,
  previewScannerResult,
} from "@/lib/nutritionIntelligence/previewFixtures";
import type { CalorieVisibilityMode } from "@/lib/nutritionIntelligence/types";

function param(value: string | string[] | undefined, fallback: string): string {
  if (Array.isArray(value)) return value[0] ?? fallback;
  return value ?? fallback;
}

export default function NutritionN4Preview() {
  const params = useLocalSearchParams<{
    screen?: string;
    lang?: string;
    mode?: string;
    state?: string;
  }>();
  const screen = param(params.screen, "dashboard");
  const lang = param(params.lang, "en") === "es" ? "es" : "en";
  const modeParam = param(params.mode, "standard");
  const mode: CalorieVisibilityMode =
    modeParam === "qualitative" || modeParam === "macros_only" ? modeParam : "standard";
  const state = param(params.state, "normal");

  useEffect(() => {
    void setLanguage(lang);
  }, [lang]);

  const dashboard =
    state === "incomplete" ? previewIncompleteDashboard() : previewNormalDashboard(mode);

  return (
    <Screen glow="data">
      <ScrollView
        testID="nutrition-n4-preview"
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: 40 }}
      >
        {screen === "scanner" ? (
          <ScannerConfirmation
            result={previewScannerResult()}
            state="uncertain"
            mode={mode}
            regionOptions={[
              { id: "CO", label: "Torta dulce (CO)" },
              { id: "MX", label: "Torta sándwich (MX)" },
            ]}
          />
        ) : screen === "manual" ? (
          <ScannerConfirmation result={null} state="unavailable" mode={mode} />
        ) : (
          <View>
            <NutritionDashboard model={dashboard} memories={previewMemories()} />
            {screen === "memory" ? (
              <View testID="nutrition-n4-memory" style={{ marginTop: 8 }} />
            ) : null}
          </View>
        )}
      </ScrollView>
    </Screen>
  );
}
