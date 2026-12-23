import type { ReactNode } from "react";
import { View } from "react-native";

import { ThemePanel } from "@/components/ui/ThemePanel";

type SurfaceCardProps = {
  children: ReactNode;
  className?: string;
  selected?: boolean;
  onPress?: () => void;
};

/**
 * ClassName-friendly ThemePanel (Fuel + NativeWind screens).
 * Same merged chrome as GlowCard / HoyStatsRow.
 */
export function SurfaceCard({
  children,
  className = "",
  selected = false,
  onPress,
}: SurfaceCardProps) {
  return (
    <ThemePanel
      accent={selected ? "theme" : "none"}
      selected={selected}
      onPress={onPress}
      bare
    >
      <View className={`px-4 py-4 ${className}`}>{children}</View>
    </ThemePanel>
  );
}
