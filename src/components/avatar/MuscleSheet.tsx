import { MaterialCommunityIcons } from "@expo/vector-icons";
import { type ReactNode, useEffect, useState } from "react";
import { Modal, Platform, Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/ui/ScaledText";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { IconTile } from "@/components/ui/IconRow";
import { SHEET_KICKER, SHEET_TITLE, SheetChrome } from "@/components/ui/SheetChrome";
import { TYPE } from "@/lib/fonts";
import { tapGroupLabel, type MuscleGroup } from "@/lib/muscles";
import { UI, ZYNC } from "@/lib/theme";
import { t } from "@/i18n";

type MuscleSheetProps = {
  muscles: MuscleGroup[] | null;
  onClose: () => void;
  onMarkSore: (muscles: MuscleGroup[]) => void;
  onMarkRecovered: (muscles: MuscleGroup[]) => void;
  onTargetToday: (muscles: MuscleGroup[]) => void;
};

/**
 * Dark bottom sheet for avatar taps. Native uses Modal; web portals to
 * document.body so Expo Router's transformed tab screens cannot offset it.
 */
export function MuscleSheet({
  muscles,
  onClose,
  onMarkSore,
  onMarkRecovered,
  onTargetToday,
}: MuscleSheetProps) {
  const insets = useSafeAreaInsets();
  const open = muscles !== null && muscles.length > 0;
  const title = muscles ? tapGroupLabel(muscles) : "";

  const act = (handler: (muscles: MuscleGroup[]) => void) => {
    if (!muscles) return;
    handler(muscles);
    onClose();
  };

  const sheet = (
    <SheetChrome dismissLabel={t("muscleSheet.dismiss")} onDismiss={onClose} bottomInset={insets.bottom}>
        <Text style={styles.kicker}>{t("labels.muscle.generic")}</Text>
        <Text accessibilityRole="header" style={styles.title}>{title}</Text>
        <Text style={styles.body}>{t("muscleSheet.body")}</Text>

        <View className="mt-5 gap-2">
          <SheetAction
            icon="fire"
            label={t("muscleSheet.sore")}
            hint={t("muscleSheet.soreHint")}
            tone="ember"
            onPress={() => act(onMarkSore)}
          />
          <SheetAction
            icon="snowflake"
            label={t("muscleSheet.recovered")}
            hint={t("muscleSheet.recoveredHint")}
            tone="ice"
            onPress={() => act(onMarkRecovered)}
          />
          <SheetAction
            icon="target"
            label={t("muscleSheet.target")}
            hint={t("muscleSheet.targetHint")}
            tone="ink"
            onPress={() => act(onTargetToday)}
          />
        </View>
    </SheetChrome>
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

function SheetAction({
  icon,
  label,
  hint,
  tone,
  onPress,
}: {
  icon: "fire" | "snowflake" | "target";
  label: string;
  hint: string;
  tone: "ember" | "ice" | "ink";
  onPress: () => void;
}) {
  const color =
    tone === "ember" ? ZYNC.ember : tone === "ice" ? ZYNC.steel : ZYNC.ink;

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.action, pressed && { opacity: 0.8 }]}
    >
      <IconTile icon={icon} tint={color} size={40} />
      <View className="flex-1">
        <Text style={styles.actionLabel}>{label}</Text>
        <Text style={styles.actionHint}>{hint}</Text>
      </View>
    </Pressable>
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
  kicker: SHEET_KICKER,
  title: { ...TYPE.clash, ...SHEET_TITLE, color: ZYNC.ink },
  body: { ...TYPE.satoshi, marginTop: 6, fontSize: 14, lineHeight: 20, color: ZYNC.ghost },
  action: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderRadius: UI.radius.row,
    borderWidth: 1,
    borderColor: UI.cardBorder,
    backgroundColor: UI.sunken,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  actionLabel: { ...TYPE.satoshiBold, fontSize: 15, color: ZYNC.ink },
  actionHint: { ...TYPE.satoshi, marginTop: 2, fontSize: 12, lineHeight: 17, color: ZYNC.ghost },
});
