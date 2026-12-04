import { MaterialCommunityIcons } from "@expo/vector-icons";
import type { ReactNode } from "react";
import { Modal, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import Animated, { FadeInDown, useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Confetti, RewardBackdrop } from "@/components/reward/RewardBackdrop";
import { RewardHero } from "@/components/reward/RewardHero";
import { GradientButton } from "@/components/ui/GradientButton";
import { Text } from "@/components/ui/ScaledText";
import { TYPE } from "@/lib/fonts";
import { UI, ZYNC } from "@/lib/theme";

type IconName = keyof typeof MaterialCommunityIcons.glyphMap;

/**
 * Shared shell for reward moments (workout complete, macros complete):
 * indigo/orange wash, paywall-style emblem hero, two-tone title, content,
 * glass "Compartir" and primary "Listo".
 */
export function RewardModal({
  visible,
  icon,
  titleTop,
  titleAccent,
  children,
  shareLabel,
  onShare,
  sharing,
  doneLabel,
  onDone,
  footer,
}: {
  visible: boolean;
  icon: IconName;
  titleTop: string;
  titleAccent: string;
  children: ReactNode;
  shareLabel: string;
  onShare: () => void;
  sharing?: boolean;
  doneLabel: string;
  onDone: () => void;
  footer?: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const enter = (delay: number) => (reduceMotion ? undefined : FadeInDown.delay(delay).duration(420));

  return (
    <Modal visible={visible} animationType="fade" presentationStyle="overFullScreen" transparent statusBarTranslucent onRequestClose={onDone}>
      <View style={styles.root}>
        <RewardBackdrop heightFraction={0.7} animateIn breathe />
        <Confetti play topInset={insets.top} />
        <ScrollView
          contentContainerStyle={{ paddingTop: insets.top, paddingBottom: Math.max(insets.bottom, 16) + 8, paddingHorizontal: 22 }}
          showsVerticalScrollIndicator={false}
        >
          <View style={{ marginHorizontal: -22 }}>
            <RewardHero icon={icon} />
          </View>
          <Animated.View entering={enter(120)} style={{ alignItems: "center" }}>
            <Text accessibilityRole="header" style={styles.title}>
              {titleTop}
              {"\n"}
              <Text style={styles.accent}>{titleAccent}</Text>
            </Text>
          </Animated.View>
          <Animated.View entering={enter(220)}>{children}</Animated.View>
          <Animated.View entering={enter(320)}>
            <Pressable
              accessibilityRole="button"
              disabled={sharing}
              onPress={onShare}
              style={({ pressed }) => [styles.share, (pressed || sharing) && { opacity: 0.7 }]}
            >
              <MaterialCommunityIcons name="share-outline" size={18} color={ZYNC.ink} />
              <Text style={styles.shareText}>{shareLabel}</Text>
            </Pressable>
            {footer}
            <GradientButton label={doneLabel} onPress={onDone} style={{ marginTop: 12 }} />
          </Animated.View>
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: ZYNC.obsidian,
    ...(Platform.OS === "web" ? ({ position: "fixed", inset: 0, zIndex: 1000 } as object) : null),
  },
  title: { ...TYPE.clash, marginTop: -8, textAlign: "center", fontSize: 32, lineHeight: 36, letterSpacing: -0.9, color: ZYNC.ink },
  accent: { ...TYPE.clash, color: ZYNC.orange },
  share: {
    marginTop: 16,
    height: 46,
    borderRadius: UI.radius.pill,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: UI.glassFill,
    borderWidth: 1,
    borderColor: UI.glassBorder,
  },
  shareText: { ...TYPE.satoshiBold, fontSize: 15, color: ZYNC.ink },
});
