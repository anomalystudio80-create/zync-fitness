import type { ReactNode } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";

import { ZYNC } from "@/lib/theme";

export const ONBOARD = ZYNC;

export type SelectAccent = "orange" | "steel";

type SelectCardProps = {
  children: ReactNode;
  selected?: boolean;
  accent?: SelectAccent;
  onPress?: () => void;
  compact?: boolean;
  accessibilityLabel?: string;
  accessibilityRole?: "button" | "radio";
};

export function SelectCard({
  children,
  selected = false,
  accent = "orange",
  onPress,
  compact = false,
  accessibilityLabel,
  accessibilityRole = "button",
}: SelectCardProps) {
  const glow = accent === "steel" ? ONBOARD.steel : ONBOARD.orange;
  const body = (
    <View
      style={[
        styles.card,
        compact && styles.compact,
        selected && { borderColor: glow, ...glowStyle(glow) },
      ]}
    >
      {children}
    </View>
  );

  if (!onPress) return body;

  return (
    <Pressable
      accessibilityRole={accessibilityRole}
      accessibilityState={{ selected }}
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => [
        compact && styles.compactHit,
        pressed && styles.pressed,
      ]}
    >
      {body}
    </Pressable>
  );
}

function glowStyle(color: string) {
  return Platform.select({
    web: {
      boxShadow: `0 0 18px 2px ${color}66`,
    },
    default: {
      shadowColor: color,
      shadowOpacity: 0.65,
      shadowRadius: 14,
      shadowOffset: { width: 0, height: 0 },
      elevation: 10,
    },
  });
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: ONBOARD.surface,
    borderColor: ONBOARD.line,
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  compact: {
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 10,
    alignSelf: "flex-start",
  },
  compactHit: {
    alignSelf: "flex-start",
  },
  pressed: {
    opacity: 0.85,
  },
});
