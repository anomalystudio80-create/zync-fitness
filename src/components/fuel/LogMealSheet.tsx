import { type ReactNode, useEffect, useState } from "react";
import {
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { GradientButton } from "@/components/ui/GradientButton";
import { Body, Heading, Label } from "@/components/ui/Typography";
import { TYPE } from "@/lib/fonts";
import {
  applyCalorieCorrection,
  formatFoodCalories,
  mealReadyToSave,
  parseMealText,
  type ParsedFood,
} from "@/lib/fuel/parseMealText";
import { ZYNC } from "@/lib/theme";
import type { FuelSlot } from "@/types/database";
import { t } from "@/i18n";

const SLOT_LABEL: Record<FuelSlot, string> = {
  get breakfast() { return t("fuel.slot.breakfast"); },
  get lunch() { return t("fuel.slot.lunch"); },
  get dinner() { return t("fuel.slot.dinner"); },
  get snack() { return t("fuel.slot.snack"); },
  get pre_workout() { return t("fuel.slot.pre_workout"); },
  get post_workout() { return t("fuel.slot.post_workout"); },
};

export function LogMealSheet({
  open,
  slot,
  preset,
  onClose,
  onSave,
}: {
  open: boolean;
  slot: FuelSlot;
  preset: ParsedFood[] | null;
  onClose: () => void;
  onSave: (foods: ParsedFood[]) => void;
}) {
  const insets = useSafeAreaInsets();
  const [text, setText] = useState("");
  const [foods, setFoods] = useState<ParsedFood[]>([]);

  useEffect(() => {
    if (!open) return;
    setText("");
    setFoods(preset ?? []);
    // Preset is read when the sheet opens. Including the array would wipe kcal edits on each parent render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, slot]);

  const canSave = mealReadyToSave(foods);

  const sheet = (
    <Pressable accessibilityLabel={t("fuel.dismissLog")} onPress={onClose} style={styles.overlay}>
      <Pressable
        onPress={(event) => event.stopPropagation()}
        className="rounded-t-[32px] border-t border-orange/30 bg-surface px-5 pt-3"
        style={{ paddingBottom: Math.max(insets.bottom, 16) + 8 }}
      >
        <View className="mb-4 items-center">
          <View className="h-1.5 w-12 rounded-full bg-white/20" />
        </View>
        <Label style={styles.kicker}>{SLOT_LABEL[slot]}</Label>
        <Heading style={styles.title}>{t("fuel.logFood")}</Heading>
        <Body style={styles.hint}>{t("fuel.photoLater")}</Body>

        {preset ? null : (
          <>
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder={t("fuel.mealPlaceholder")}
              placeholderTextColor={ZYNC.ghost}
              style={styles.input}
              autoCorrect
              returnKeyType="done"
              onSubmitEditing={() => setFoods(parseMealText(text))}
            />
            <Pressable
              accessibilityRole="button"
              onPress={() => setFoods(parseMealText(text))}
              style={styles.secondary}
            >
              <Text style={styles.secondaryLabel}>{t("fuel.readIt")}</Text>
            </Pressable>
          </>
        )}

        <View className="mt-3 gap-2">
          {foods.map((food, index) => (
            <View key={`${food.name}-${index}`} style={styles.row}>
              <View className="min-w-0 flex-1">
                <Body numberOfLines={1} style={{ fontSize: 14 }}>
                  {food.name}
                </Body>
                <Body style={styles.macros}>
                  {food.certainty === "catalog"
                    ? `${food.protein_g ?? "—"}p · ${food.carbs_g ?? "—"}c · ${food.fat_g ?? "—"}f · ${t("fuel.estimateLabel")}`
                    : food.certainty === "corrected"
                      ? food.protein_g == null
                        ? t("fuel.macrosIncomplete")
                        : `${food.protein_g}p · ${food.carbs_g}c · ${food.fat_g}f`
                      : food.certainty === "ambiguous"
                        ? t("fuel.ambiguousPortion")
                        : t("fuel.notInList")}
                </Body>
                {food.noteKey ? (
                  <Body style={[styles.macros, { marginTop: 2 }]}>{t(food.noteKey)}</Body>
                ) : null}
              </View>
              <TextInput
                value={formatFoodCalories(food)}
                placeholder={t("fuel.enterKcal")}
                placeholderTextColor={ZYNC.ghost}
                keyboardType="number-pad"
                onChangeText={(value) => {
                  const digits = value.replace(/[^\d]/g, "");
                  const calories =
                    digits.length === 0 ? null : Number.parseInt(digits, 10);
                  setFoods((current) =>
                    current.map((item, itemIndex) =>
                      itemIndex === index
                        ? applyCalorieCorrection(
                            item,
                            calories != null && Number.isFinite(calories) ? calories : null,
                          )
                        : item,
                    ),
                  );
                }}
                style={styles.kcal}
              />
            </View>
          ))}
        </View>

        {foods.length > 0 && !canSave ? (
          <Body style={[styles.macros, { marginTop: 10 }]}>{t("fuel.cannotSaveUnknown")}</Body>
        ) : null}

        <GradientButton
          label={t("fuel.addTo", { slot: SLOT_LABEL[slot].toLowerCase() })}
          leadingIcon="plus"
          disabled={!canSave}
          onPress={() => onSave(foods)}
          style={{ marginTop: 16 }}
        />
      </Pressable>
    </Pressable>
  );

  if (Platform.OS === "web") {
    return open ? <WebPortal>{sheet}</WebPortal> : null;
  }

  return (
    <Modal
      visible={open}
      transparent
      animationType="slide"
      presentationStyle="overFullScreen"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      {sheet}
    </Modal>
  );
}

function WebPortal({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState<Element | null>(null);

  useEffect(() => {
    setTarget(document.body);
  }, []);

  if (!target) return null;

  const { createPortal } = require("react-dom") as {
    createPortal: (node: ReactNode, container: Element) => ReactNode;
  };
  return createPortal(children, target) as ReactNode;
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(6,7,12,0.72)",
    ...(Platform.OS === "web"
      ? {
          position: "fixed" as const,
          top: 0,
          right: 0,
          bottom: 0,
          left: 0,
          zIndex: 1000,
        }
      : null),
  },
  kicker: {
    fontSize: 10,
    letterSpacing: 1.4,
  },
  title: {
    marginTop: 4,
    fontSize: 22,
  },
  hint: {
    marginTop: 4,
    fontSize: 12,
    color: ZYNC.ghost,
  },
  input: {
    ...TYPE.satoshi,
    marginTop: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    backgroundColor: "rgba(28,30,38,0.88)",
    color: ZYNC.ink,
    fontSize: 15,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  secondary: {
    marginTop: 8,
    alignSelf: "flex-start",
    borderRadius: 999,
    borderWidth: 1,
    borderColor: ZYNC.line,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  secondaryLabel: {
    ...TYPE.satoshiBold,
    fontSize: 12,
    color: ZYNC.ink,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    backgroundColor: "rgba(28,30,38,0.88)",
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  macros: {
    marginTop: 2,
    fontSize: 11,
    color: ZYNC.ghost,
  },
  kcal: {
    ...TYPE.satoshiBold,
    width: 64,
    borderRadius: 10,
    backgroundColor: ZYNC.obsidian,
    color: ZYNC.ink,
    fontSize: 14,
    textAlign: "center",
    paddingVertical: 6,
  },
});
