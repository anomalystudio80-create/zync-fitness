import type { ReactNode } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { HeroGlow } from "@/components/ui/HeroGlow";
import { ZYNC } from "@/lib/theme";

type ScreenProps = {
  children: ReactNode;
  /** Skip bottom inset when the screen owns a docked footer. */
  edges?: { top?: boolean; bottom?: boolean };
  /** Indigo/orange light wash behind the top of the screen. */
  glow?: boolean | "subtle" | "strong";
};

/** Full-bleed Obsidian canvas with safe-area padding and an optional top glow. */
export function Screen({ children, edges, glow = false }: ScreenProps) {
  const insets = useSafeAreaInsets();
  const top = edges?.top === false ? 0 : insets.top;
  const bottom = edges?.bottom === false ? 0 : insets.bottom;

  return (
    <View className="flex-1 bg-obsidian" style={{ backgroundColor: ZYNC.obsidian }}>
      {glow ? <HeroGlow height={340 + top} variant={glow === "strong" ? "strong" : "subtle"} focusY={0.3} /> : null}
      <View className="flex-1" style={{ paddingTop: top, paddingBottom: bottom }}>
        {children}
      </View>
    </View>
  );
}
