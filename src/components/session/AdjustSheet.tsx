import { useState } from "react";
import {
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { Text } from "@/components/ui/ScaledText";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { GradientButton } from "@/components/ui/GradientButton";
import { SHEET_KICKER, SHEET_TITLE, SheetChrome } from "@/components/ui/SheetChrome";
import { Body, Heading } from "@/components/ui/Typography";
import { TYPE } from "@/lib/fonts";
import type { AdjustmentPreview } from "@/lib/sessionAdjustments";
import { MERGED } from "@/lib/mergedChrome";
import { UI, ZYNC } from "@/lib/theme";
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
    <SheetChrome dismissLabel={t("adjust.dismiss")} onDismiss={onClose} bottomInset={insets.bottom}>
        <Text style={styles.kicker}>{t("adjust.kicker")}</Text>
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
          <View style={styles.preview}>
            <Body style={styles.body}>
              {preview.ok
                ? t(preview.summaryKey, preview.summaryParams)
                : t(preview.reasonKey, preview.reasonParams)}
            </Body>
          </View>
        ) : null}

        {preview?.ok ? (
          <GradientButton
            label={confirming ? t("adjust.saving") : t("adjust.confirm")}
            loading={confirming}
            onPress={onConfirm}
            style={{ marginTop: 16 }}
          />
        ) : null}

        <GradientButton
          label={t("adjust.close")}
          variant="glass"
          size="md"
          onPress={onClose}
          style={{ marginTop: 10 }}
        />
    </SheetChrome>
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
  kicker: { ...SHEET_KICKER, color: UI.peach },
  title: SHEET_TITLE,
  legal: { marginTop: 6, fontSize: 13, lineHeight: 18, color: ZYNC.ghost },
  body: { fontSize: 14, lineHeight: 20, color: UI.softInk },
  preview: {
    marginTop: 14,
    borderRadius: MERGED.radius.chip,
    borderWidth: 1,
    borderColor: MERGED.border,
    backgroundColor: MERGED.panel,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  lifts: { marginTop: 12, gap: 8 },
  lift: {
    borderRadius: MERGED.radius.chip,
    borderWidth: 1,
    borderColor: MERGED.border,
    backgroundColor: MERGED.panel,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  liftOn: { borderColor: UI.orangeLine, backgroundColor: UI.orangeTint },
  liftLabel: { ...TYPE.satoshiBold, fontSize: 15, color: ZYNC.ink },
});
