import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/ui/ScaledText";

import { GradientButton } from "@/components/ui/GradientButton";
import { Pill } from "@/components/ui/Pill";
import { SurfaceCard } from "@/components/ui/SurfaceCard";
import { Body, Heading, Label } from "@/components/ui/Typography";
import { t } from "@/i18n";
import { TYPE } from "@/lib/fonts";
import { hidesCalories } from "@/lib/nutritionIntelligence/calorieVisibility";
import type { GroundedItem, GroundedScanResult } from "@/lib/nutritionIntelligence/scanner";
import type { CalorieVisibilityMode } from "@/lib/nutritionIntelligence/types";
import { ZYNC } from "@/lib/theme";

export type ScannerViewState = "confirm" | "unavailable" | "uncertain" | "manual";

function itemStatus(item: GroundedItem): "confirmed" | "estimated" | "unresolved" {
  if (item.unresolved) return "unresolved";
  if (item.needs_clarification || item.confirmation_state === "unconfirmed") return "estimated";
  return "confirmed";
}

export function ScannerConfirmation({
  result,
  state,
  mode = "standard",
  regionOptions = [],
  onConfirm,
  onCorrect,
  onRemove,
  onManual,
  onPickRegion,
}: {
  result: GroundedScanResult | null;
  state: ScannerViewState;
  mode?: CalorieVisibilityMode;
  regionOptions?: Array<{ id: string; label: string }>;
  onConfirm?: (itemId: string) => void;
  onCorrect?: (itemId: string) => void;
  onRemove?: (itemId: string) => void;
  onManual?: () => void;
  onPickRegion?: (id: string) => void;
}) {
  const hidden = hidesCalories(mode);
  const fallback = state === "unavailable" || state === "manual" || result == null;
  return (
    <View
      accessibilityLabel={fallback ? t("nutrition.a11yManualFallback") : t("nutrition.a11yScanner")}
      testID="nutrition-n4-scanner"
      style={styles.stack}
    >
      <Label style={styles.kicker}>{t("nutrition.kicker")}</Label>
      <Heading accessibilityRole="header" style={styles.title}>
        {fallback ? t("nutrition.fallbackTitle") : t("nutrition.scannerTitle")}
      </Heading>
      <Body style={styles.sub}>
        {state === "unavailable"
          ? t("nutrition.scannerUnavailable")
          : state === "uncertain"
            ? t("nutrition.scannerUncertain")
            : t("nutrition.scannerSubtitle")}
      </Body>

      {fallback ? (
        <SurfaceCard>
          <Body style={styles.note}>{t("nutrition.scannerManual")}</Body>
          <GradientButton
            label={t("nutrition.scannerManual")}
            size="md"
            leadingIcon="text-search"
            onPress={() => onManual?.()}
            style={{ marginTop: 14 }}
          />
        </SurfaceCard>
      ) : (
        result.items.map((item) => {
          const status = itemStatus(item);
          return (
            <SurfaceCard key={item.item_id}>
              <View style={styles.row}>
                <Body style={styles.name}>{item.name}</Body>
                <Pill
                  label={
                    status === "confirmed"
                      ? t("nutrition.confirmedBadge")
                      : status === "unresolved"
                        ? t("nutrition.unresolvedBadge")
                        : t("nutrition.estimatedBadge")
                  }
                  tone={status === "confirmed" ? "steel" : "orange"}
                />
              </View>
              <Body style={styles.note}>
                {item.grams != null ? `${item.grams} g` : t("nutrition.unknownValue")}
                {hidden
                  ? ` · ${t("nutrition.energyHidden")}`
                  : item.unresolved
                    ? ` · ${t("nutrition.unknownValue")}`
                    : ` · ${item.calories} kcal`}
              </Body>
              {item.clarification_question ? (
                <Body style={styles.question}>{item.clarification_question}</Body>
              ) : null}
              {item.needs_clarification &&
              regionOptions.length > 0 &&
              /torta|colombia|m[eé]xico/i.test(`${item.name} ${item.clarification_question ?? ""}`) ? (
                <View style={styles.chips}>
                  <Body style={styles.note}>{t("nutrition.disambiguate")}</Body>
                  {regionOptions.map((option) => (
                    <Pressable
                      key={option.id}
                      accessibilityRole="button"
                      onPress={() => onPickRegion?.(option.id)}
                      style={({ pressed }) => [styles.chip, pressed && { opacity: 0.7 }]}
                    >
                      <Text style={styles.chipLabel}>{option.label}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
              <View style={styles.actions}>
                <Pressable accessibilityRole="button" onPress={() => onConfirm?.(item.item_id)}>
                  <Text style={styles.action}>{t("nutrition.confirmItem")}</Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={() => onCorrect?.(item.item_id)}>
                  <Text style={styles.action}>{t("nutrition.correctItem")}</Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={() => onRemove?.(item.item_id)}>
                  <Text style={styles.remove}>{t("nutrition.removeItem")}</Text>
                </Pressable>
              </View>
            </SurfaceCard>
          );
        })
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 12 },
  kicker: { fontSize: 11, letterSpacing: 1.4 },
  title: { marginTop: 4, fontSize: 28, lineHeight: 32 },
  sub: { fontSize: 14, lineHeight: 20, color: ZYNC.ghost },
  note: { marginTop: 6, fontSize: 13, color: ZYNC.ghost },
  question: { marginTop: 8, fontSize: 13, lineHeight: 18, color: ZYNC.orange },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  name: { flex: 1, fontSize: 15 },
  chips: { marginTop: 10, gap: 8 },
  chip: {
    alignSelf: "flex-start",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(10,132,255,0.35)",
    backgroundColor: "rgba(10,132,255,0.12)",
  },
  chipLabel: { ...TYPE.satoshiBold, fontSize: 12, color: ZYNC.steel },
  actions: { marginTop: 12, flexDirection: "row", gap: 16 },
  action: { ...TYPE.satoshiBold, fontSize: 12, color: ZYNC.orange },
  remove: { ...TYPE.satoshiBold, fontSize: 12, color: ZYNC.ghost },
});
