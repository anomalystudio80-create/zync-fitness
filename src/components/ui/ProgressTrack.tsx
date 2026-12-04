import { LinearGradient } from "expo-linear-gradient";
import { View } from "react-native";

import { PRIMARY_GRADIENT } from "@/components/ui/GradientButton";

/** Segmented progress bar for the onboarding steps. */
export function ProgressTrack({
  total,
  current,
  now,
}: {
  total: number;
  /** Last filled segment (0-based). */
  current: number;
  /** Step number read by VoiceOver; defaults to current + 1. */
  now?: number;
}) {
  return (
    <View
      className="flex-row gap-2"
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 1, max: total, now: now ?? current + 1 }}
    >
      {Array.from({ length: total }, (_, index) =>
        index <= current ? (
          <LinearGradient
            key={index}
            colors={PRIMARY_GRADIENT}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={{ height: 5, flex: 1, borderRadius: 999 }}
          />
        ) : (
          <View
            key={index}
            style={{ height: 5, flex: 1, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.08)" }}
          />
        ),
      )}
    </View>
  );
}
