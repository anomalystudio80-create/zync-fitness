import { LinearGradient } from "expo-linear-gradient";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { GLASS, ZYNC } from "@/lib/theme";

type SurfaceCardProps = {
  children: ReactNode;
  className?: string;
  selected?: boolean;
  onPress?: () => void;
};

/**
 * Glass panel with a top sheen and hairline border (GlowCard look, className API).
 * Selected cards get the orange border, warm fill, and a soft glow.
 */
export function SurfaceCard({
  children,
  className = "",
  selected = false,
  onPress,
}: SurfaceCardProps) {
  const content = (
    <View style={[styles.shell, selected && styles.glow]}>
      <View
        className={`overflow-hidden rounded-[22px] border ${className}`}
        style={{
          borderColor: selected ? GLASS.orangeBorder : GLASS.border,
          backgroundColor: selected ? "rgba(255,92,0,0.10)" : GLASS.surface,
        }}
      >
        <LinearGradient
          pointerEvents="none"
          colors={["rgba(255,255,255,0.05)", "rgba(255,255,255,0)"]}
          style={styles.sheen}
        />
        {children}
      </View>
    </View>
  );

  if (!onPress) return content;

  return (
    <Pressable onPress={onPress} className="active:opacity-80">
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  shell: { borderRadius: 22 },
  glow: {
    shadowColor: ZYNC.orange,
    shadowOpacity: 0.28,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  sheen: { position: "absolute", top: 0, left: 0, right: 0, height: 56 },
});
