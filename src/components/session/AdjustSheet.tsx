import { useState } from "react";
import {
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { GradientButton } from "@/components/ui/GradientButton";
import { Body, Heading, Label } from "@/components/ui/Typography";
import { TYPE } from "@/lib/fonts";
import type { AdjustmentPreview } from "@/lib/sessionAdjustments";
import { ZYNC } from "@/lib/theme";
import { t } from "@/i18n";
import type { WorkoutWithExercises } from "@/types/database";

type AdjustKind = "shorten" | "missed" | "equipment";

export function AdjustSheet({
  open,
  kind,
  pending,
  preview,
  confirming,
  onClose,
  onConfirm,
  onPickLift,
}: {
  open: boolean;
  kind: AdjustKind | null;
  pending: WorkoutWithExercises | null;
  preview: AdjustmentPreview | null;
  confirming: boolean;
  onClose: () => void;
  onConfirm: () => void;
  onPickLift: (name: string) => void;
}) {
  const insets = useSafeAreaInsets();
  const [picked, setPicked] = useState<string | null>(null);

  const title =
    kind === "shorten"
      ? t("adjust.shortTitle")
      : kind === "missed"
        ? t("adjust.missedTitle")
        : t("adjust.equipTitle");

  const sheet = (
    <Pressable accessibilityLabel={t("adjust.dismiss")} onPress={onClose} style={styles.overlay}>
      <Pressable
        onPress={(event) => event.stopPropagation()}
        style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}
      >
        <View style={styles.grab} />
        <Label style={styles.kicker}>{t("adjust.kicker")}</Label>
        <Heading style={styles.title}>{title}</Heading>
        <Body style={styles.legal}>{t("adjust.notMedical")}</Body>

        {kind === "equipment" && pending ? (
          <View style={styles.lifts}>
            {pending.exercises.map((exercise) => {
              const selected = picked === exercise.exercise_name;
              return (
                <Pressable
                  key={exercise.id}
                  accessibilityRole="button"
                  onPress={() => {
                    setPicked(exercise.exercise_name);
                    onPickLift(exercise.exercise_name);
                  }}
                  style={[styles.lift, selected && styles.liftOn]}
                >
                  <Text style={styles.liftLabel}>{exercise.exercise_name}</Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}

        {preview ? (
          <Body style={styles.body}>
            {preview.ok
              ? t(preview.summaryKey, preview.summaryParams)
              : t(preview.reasonKey, preview.reasonParams)}
          </Body>
        ) : null}

        {preview?.ok ? (
          <GradientButton
            label={confirming ? t("adjust.saving") : t("adjust.confirm")}
            loading={confirming}
            onPress={onConfirm}
            style={{ marginTop: 16 }}
          />
        ) : null}

        <Pressable accessibilityRole="button" onPress={onClose} style={styles.skip}>
          <Text style={styles.skipLabel}>{t("adjust.close")}</Text>
        </Pressable>
      </Pressable>
    </Pressable>
  );

  if (Platform.OS === "web") {
    return open ? sheet : null;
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
      {open ? sheet : null}
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(6,7,12,0.72)",
  },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    borderColor: ZYNC.line,
    backgroundColor: ZYNC.obsidian,
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  grab: {
    alignSelf: "center",
    width: 40,
    height: 4,
    borderRadius: 999,
    backgroundColor: ZYNC.line,
    marginBottom: 12,
  },
  kicker: { fontSize: 10, letterSpacing: 1.4, color: ZYNC.orange },
  title: { marginTop: 6, fontSize: 22 },
  legal: { marginTop: 6, fontSize: 12, color: ZYNC.ghost },
  body: { marginTop: 14, fontSize: 14, lineHeight: 20, color: ZYNC.ink },
  lifts: { marginTop: 12, gap: 8 },
  lift: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    backgroundColor: "rgba(28,30,38,0.88)",
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  liftOn: { borderColor: ZYNC.orange, backgroundColor: "rgba(255,92,0,0.10)" },
  liftLabel: { ...TYPE.satoshiBold, fontSize: 14, color: ZYNC.ink },
  skip: { marginTop: 10, alignItems: "center", paddingVertical: 10 },
  skipLabel: { ...TYPE.satoshiBold, fontSize: 13, color: ZYNC.ghost },
});
