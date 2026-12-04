import { LinearGradient } from "expo-linear-gradient";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

import { UI, ZYNC } from "@/lib/theme";

type Accent = "none" | "orange" | "steel";

type GlowCardProps = {
  children: ReactNode;
  /** Tinted border + soft outer glow. */
  accent?: Accent;
  /** Selected cards get the orange accent and a warm fill. */
  selected?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
};

const ACCENT_BORDER: Record<Accent, string> = {
  none: UI.cardBorder,
  orange: "rgba(255,92,0,0.45)",
  steel: "rgba(10,132,255,0.4)",
};

const ACCENT_GLOW: Record<Accent, string | null> = {
  none: null,
  orange: ZYNC.orange,
  steel: ZYNC.steel,
};

/** Surface panel with a top sheen, hairline border, and optional accent glow. */
export function GlowCard({
  children,
  accent = "none",
  selected = false,
  onPress,
  accessibilityLabel,
  style,
  contentStyle,
}: GlowCardProps) {
  const tone: Accent = selected ? "orange" : accent;
  const glow = ACCENT_GLOW[tone];

  const inner = (
    <View
      style={[
        styles.card,
        { borderColor: ACCENT_BORDER[tone] },
        selected && { backgroundColor: UI.orangeTint },
      ]}
    >
      <LinearGradient
        pointerEvents="none"
        colors={["rgba(255,255,255,0.05)", "rgba(255,255,255,0)"]}
        style={styles.sheen}
      />
      <View style={[styles.content, contentStyle]}>{children}</View>
    </View>
  );

  const shell = [styles.shell, glow ? [styles.glow, { shadowColor: glow }] : null, style];

  if (!onPress) return <View style={shell}>{inner}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => [shell, pressed && { opacity: 0.85, transform: [{ scale: 0.99 }] }]}
    >
      {inner}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  shell: { borderRadius: UI.radius.card },
  glow: { shadowOpacity: 0.28, shadowRadius: 18, shadowOffset: { width: 0, height: 6 }, elevation: 6 },
  card: {
    borderRadius: UI.radius.card,
    borderWidth: 1,
    backgroundColor: ZYNC.surface,
    overflow: "hidden",
  },
  sheen: { position: "absolute", top: 0, left: 0, right: 0, height: 60 },
  content: { padding: 16 },
});
