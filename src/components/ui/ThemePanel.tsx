import { LinearGradient } from "expo-linear-gradient";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

import { useSplitTheme } from "@/hooks/SplitThemeProvider";
import { MERGED } from "@/lib/mergedChrome";
import { hexAlpha } from "@/lib/routines/splitVisual";

type Accent = "none" | "theme" | "soft";

type ThemePanelProps = {
  children: ReactNode;
  /**
   * `theme` — split-accent border + soft glow (brand orange when free).
   * `soft` — stronger glass, no accent.
   * `none` — default muted panel.
   */
  accent?: Accent;
  selected?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  /** Skip default content padding (caller owns layout). */
  bare?: boolean;
  testID?: string;
};

/**
 * Shared free-path / app-wide surface matching HoyMergedHero secondary chrome.
 * Prefer this over ad-hoc GlowCard copies.
 */
export function ThemePanel({
  children,
  accent = "none",
  selected = false,
  onPress,
  accessibilityLabel,
  style,
  contentStyle,
  bare = false,
  testID,
}: ThemePanelProps) {
  const theme = useSplitTheme();
  const tone: Accent = selected ? "theme" : accent;
  const border =
    tone === "theme" ? hexAlpha(theme.a, selected ? 0.5 : 0.32) : MERGED.border;
  const fill =
    selected ? hexAlpha(theme.a, 0.12) : tone === "soft" ? MERGED.panelRaised : MERGED.panel;
  const glow = tone === "theme" || selected ? theme.a : null;

  const inner = (
    <View
      style={[
        styles.card,
        { borderColor: border, backgroundColor: fill },
      ]}
      testID={testID}
    >
      <LinearGradient
        pointerEvents="none"
        colors={["rgba(255,255,255,0.06)", "rgba(255,255,255,0)"]}
        style={styles.sheen}
      />
      <View style={[bare ? null : styles.content, contentStyle]}>{children}</View>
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
      style={({ pressed }) => [shell, pressed && { opacity: 0.88, transform: [{ scale: 0.99 }] }]}
    >
      {inner}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  shell: { borderRadius: MERGED.radius.panel },
  glow: {
    shadowOpacity: 0.22,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 5,
  },
  card: {
    borderRadius: MERGED.radius.panel,
    borderWidth: 1,
    overflow: "hidden",
  },
  sheen: { position: "absolute", top: 0, left: 0, right: 0, height: 56 },
  content: { padding: 16 },
});
