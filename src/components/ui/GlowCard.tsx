import type { ReactNode } from "react";
import type { StyleProp, ViewStyle } from "react-native";

import { ThemePanel } from "@/components/ui/ThemePanel";

type Accent = "none" | "orange" | "steel";

type GlowCardProps = {
  children: ReactNode;
  /** Mapped onto ThemePanel accents (orange/steel → split theme). */
  accent?: Accent;
  selected?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
};

/**
 * Back-compat wrapper around ThemePanel (merged-card chrome).
 * `orange` / `steel` accents now follow the active split theme so free
 * (brand) and Premium screens share one surface language.
 */
export function GlowCard({
  children,
  accent = "none",
  selected = false,
  onPress,
  accessibilityLabel,
  style,
  contentStyle,
}: GlowCardProps) {
  const tone = accent === "none" ? "none" : "theme";
  return (
    <ThemePanel
      accent={tone}
      selected={selected}
      onPress={onPress}
      accessibilityLabel={accessibilityLabel}
      style={style}
      contentStyle={contentStyle}
    >
      {children}
    </ThemePanel>
  );
}
