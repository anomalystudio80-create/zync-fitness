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

import { Body, Heading, Label } from "@/components/ui/Typography";
import { TYPE } from "@/lib/fonts";
import { parseMealText, type ParsedFood } from "@/lib/fuel/parseMealText";
import { ZYNC } from "@/lib/theme";
import type { FuelSlot } from "@/types/database";

const SLOT_LABEL: Record<FuelSlot, string> = {
  breakfast: "Breakfast",
  lunch: "Lunch",
  dinner: "Dinner",
  snack: "Snack",
  pre_workout: "Before you train",
  post_workout: "After you trained",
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

  const canSave = foods.length > 0 && foods.every((food) => food.calories > 0);

  const sheet = (
    <Pressable accessibilityLabel="Dismiss food log" onPress={onClose} style={styles.overlay}>
      <Pressable
        onPress={(event) => event.stopPropagation()}
        className="rounded-t-3xl border-t border-line bg-obsidian px-5 pt-4"
        style={{ paddingBottom: Math.max(insets.bottom, 16) + 8 }}
      >
        <View className="mb-4 items-center">
          <View className="h-1 w-10 rounded-full bg-line" />
        </View>
        <Label style={styles.kicker}>{SLOT_LABEL[slot]}</Label>
        <Heading style={styles.title}>Log food</Heading>
        <Body style={styles.hint}>Photo log comes later.</Body>

        {preset ? null : (
          <>
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder="chicken, rice, broccoli"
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
              <Text style={styles.secondaryLabel}>Read it</Text>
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
                  {food.matched
                    ? `${food.protein_g}p · ${food.carbs_g}c · ${food.fat_g}f`
                    : "Not in the list — set kcal"}
                </Body>
              </View>
              <TextInput
                value={`${food.calories}`}
                keyboardType="number-pad"
                onChangeText={(value) => {
                  const calories = Number.parseInt(value.replace(/[^\d]/g, ""), 10);
                  setFoods((current) =>
                    current.map((item, itemIndex) =>
                      itemIndex === index
                        ? { ...item, calories: Number.isFinite(calories) ? calories : 0 }
                        : item,
                    ),
                  );
                }}
                style={styles.kcal}
              />
            </View>
          ))}
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: !canSave }}
          disabled={!canSave}
          onPress={() => onSave(foods)}
          style={[styles.cta, !canSave && styles.ctaOff]}
        >
          <Text style={styles.ctaLabel}>Add to {SLOT_LABEL[slot].toLowerCase()}</Text>
        </Pressable>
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
    backgroundColor: "rgba(18,19,26,0.88)",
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
    borderColor: ZYNC.line,
    backgroundColor: ZYNC.surface,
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
    borderColor: ZYNC.line,
    backgroundColor: ZYNC.surface,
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
  cta: {
    marginTop: 16,
    alignItems: "center",
    borderRadius: 14,
    backgroundColor: ZYNC.orange,
    paddingVertical: 12,
  },
  ctaOff: {
    opacity: 0.4,
  },
  ctaLabel: {
    ...TYPE.satoshiBold,
    fontSize: 14,
    color: ZYNC.ink,
  },
});
