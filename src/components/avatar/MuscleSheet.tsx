import { MaterialCommunityIcons } from "@expo/vector-icons";
import { type ReactNode, useEffect, useState } from "react";
import { Modal, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { TYPE } from "@/lib/fonts";
import { tapGroupLabel, type MuscleGroup } from "@/lib/muscles";
import { ZYNC } from "@/lib/theme";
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
    <Pressable
      accessibilityLabel={t("muscleSheet.dismiss")}
      onPress={onClose}
      style={styles.overlay}
    >
      <Pressable
        onPress={(event) => event.stopPropagation()}
        className="rounded-t-[32px] border-t border-orange/30 bg-surface px-5 pt-3"
        style={{ paddingBottom: Math.max(insets.bottom, 16) + 8 }}
      >
        <View className="mb-4 items-center">
          <View className="h-1.5 w-12 rounded-full bg-white/20" />
        </View>

        <Text style={styles.kicker}>
          {t("labels.muscle.generic")}
        </Text>
        <Text style={styles.title}>
          {title}
        </Text>
        <Text style={styles.body}>
          Tell the coach how this group feels, or pin it as today&apos;s target.
        </Text>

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
      className="flex-row items-center gap-3 rounded-[22px] border border-white/10 bg-white/5 px-4 py-3.5 active:opacity-80"
    >
      <View className="h-10 w-10 items-center justify-center rounded-[14px] bg-orange/15">
        <MaterialCommunityIcons name={icon} size={18} color={color} />
      </View>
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
    ...TYPE.satoshiBold,
    fontSize: 11,
    letterSpacing: 1.4,
    textTransform: "uppercase",
    color: ZYNC.ghost,
  },
  title: {
    ...TYPE.clash,
    marginTop: 4,
    fontSize: 22,
    color: ZYNC.ink,
  },
  body: {
    ...TYPE.satoshi,
    marginTop: 4,
    fontSize: 13,
    color: ZYNC.ghost,
  },
  actionLabel: {
    ...TYPE.satoshiBold,
    fontSize: 14,
    color: ZYNC.ink,
  },
  actionHint: {
    ...TYPE.satoshi,
    marginTop: 2,
    fontSize: 11,
    color: ZYNC.ghost,
  },
});
