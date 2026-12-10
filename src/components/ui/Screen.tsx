import type { ReactNode } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ScreenBackground } from "@/components/ui/ScreenBackground";
import { useSplitThemeTransition } from "@/hooks/SplitThemeProvider";
import { ZYNC } from "@/lib/theme";

type ScreenProps = {
  children: ReactNode;
  /** Skip bottom inset when the screen owns a docked footer. */
  edges?: { top?: boolean; bottom?: boolean };
  /**
   * When true/"subtle"/"strong"/variant name, paints the split-themed
   * ScreenBackground. `false` keeps a flat obsidian canvas.
   */
  glow?: boolean | "subtle" | "strong" | "stage" | "focus" | "celebrate" | "data" | "heat";
};

/** Full-bleed Obsidian canvas with safe-area padding and split-themed backdrop. */
export function Screen({ children, edges, glow = false }: ScreenProps) {
  const insets = useSafeAreaInsets();
  const top = edges?.top === false ? 0 : insets.top;
  const bottom = edges?.bottom === false ? 0 : insets.bottom;
  const { theme, previous, blend } = useSplitThemeTransition();
  const variant =
    glow === "strong" || glow === "celebrate"
      ? "celebrate"
      : glow === "focus"
        ? "focus"
        : glow === "data" || glow === "subtle"
          ? "data"
          : glow === "heat"
            ? "heat"
            : glow
              ? "stage"
              : null;

  return (
    <View className="flex-1 bg-obsidian" style={{ backgroundColor: ZYNC.obsidian }}>
      {variant ? (
        <ScreenBackground
          color={theme.a}
          secondary={theme.b}
          nextColor={previous.a}
          nextSecondary={previous.b}
          blend={blend}
          variant={variant}
        />
      ) : null}
      <View className="flex-1" style={{ paddingTop: top, paddingBottom: bottom }}>
        {children}
      </View>
    </View>
  );
}
