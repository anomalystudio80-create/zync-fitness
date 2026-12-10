import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

import { Text } from "@/components/ui/ScaledText";
import { TYPE } from "@/lib/fonts";

type Props = {
  word: string;
  /** Card / host width used to size the outline letters. */
  width: number;
  /**
   * Outline strength. Carousel uses ~22% white; Hoy/Rutinas stay in the
   * 15–25% band so title copy on the dark scrim stays readable.
   */
  opacity?: number;
  style?: StyleProp<ViewStyle>;
};

/**
 * Giant outlined ghost word from the v5 split cards — clipped by the parent,
 * never ellipsized, sits behind the mascot and under live title copy.
 */
export function SplitGhostWord({ word, width, opacity = 0.2, style }: Props) {
  const label = word.trim();
  if (!label || width <= 0) return null;
  const ghostSize = Math.min(width * 0.42, (width * 1.7) / Math.max(label.length, 1));
  const stroke = `rgba(255,255,255,${Math.min(0.28, Math.max(0.12, opacity))})`;
  return (
    <View pointerEvents="none" style={[styles.wrap, style]} testID="split-ghost-word">
      <Text
        style={[
          styles.ghost,
          {
            fontSize: ghostSize,
            width: width * 1.55,
            marginLeft: -width * 0.275,
            ...(Platform.OS === "web"
              ? ({ WebkitTextStrokeColor: stroke } as object)
              : {
                  textShadowColor: stroke,
                  color: `rgba(255,255,255,${Math.min(0.12, opacity * 0.45)})`,
                }),
          },
        ]}
        {...(Platform.OS === "web"
          ? {}
          : { numberOfLines: 1 as const, ellipsizeMode: "clip" as const })}
      >
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: "absolute",
    top: "6%",
    left: 0,
    right: 0,
    overflow: "hidden",
    alignItems: "center",
    zIndex: 1,
  },
  ghost: {
    ...TYPE.clash,
    color: "transparent",
    letterSpacing: 2,
    textAlign: "center",
    ...(Platform.OS === "web"
      ? ({
          WebkitTextStrokeWidth: 1.5,
          WebkitTextStrokeColor: "rgba(255,255,255,0.2)",
          overflow: "visible",
          textOverflow: "clip",
          whiteSpace: "nowrap",
        } as object)
      : {
          textShadowColor: "rgba(255,255,255,0.2)",
          textShadowOffset: { width: 0, height: 0 },
          textShadowRadius: 1.5,
          color: "rgba(255,255,255,0.08)",
        }),
  },
});
