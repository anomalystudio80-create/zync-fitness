import type { ReactNode } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ZYNC } from "@/lib/theme";

type ScreenProps = {
  children: ReactNode;
  /** Skip bottom inset when the screen owns a docked footer. */
  edges?: { top?: boolean; bottom?: boolean };
};

/** Full-bleed Obsidian canvas with safe-area padding. No glass wash. */
export function Screen({ children, edges }: ScreenProps) {
  const insets = useSafeAreaInsets();
  const top = edges?.top === false ? 0 : insets.top;
  const bottom = edges?.bottom === false ? 0 : insets.bottom;

  return (
    <View className="flex-1 bg-obsidian" style={{ backgroundColor: ZYNC.obsidian }}>
      <View className="flex-1" style={{ paddingTop: top, paddingBottom: bottom }}>
        {children}
      </View>
    </View>
  );
}
