import { MaterialCommunityIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { StyleSheet, View } from "react-native";

import { useSplitTheme } from "@/hooks/SplitThemeProvider";
import { COACH_ACCENT_GRADIENT, type CoachAccent } from "@/lib/coachStyle";
import { splitAccentGradient } from "@/lib/splitTheme";
import { ZYNC } from "@/lib/theme";

/**
 * Coach mark: follows the active split accent by default so Coach matches Hoy /
 * Progreso / Workout. Optional `accent` keeps the onboarding picker preview.
 */
export function CoachAvatar({
  size = 28,
  online = false,
  accent,
}: {
  size?: number;
  online?: boolean;
  /** Override for onboarding picker only. */
  accent?: CoachAccent;
}) {
  const theme = useSplitTheme();
  const colors = accent ? COACH_ACCENT_GRADIENT[accent] : splitAccentGradient(theme);
  return (
    <View style={{ width: size, height: size }} importantForAccessibility="no-hide-descendants">
      <LinearGradient
        colors={[...colors]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[
          styles.mark,
          { width: size, height: size, borderRadius: size / 2 },
          size >= 40 && [styles.glow, { shadowColor: colors[1] }],
        ]}
      >
        <MaterialCommunityIcons name="lightning-bolt" size={Math.round(size * 0.5)} color={ZYNC.ink} />
      </LinearGradient>
      {online ? <View style={[styles.dot, { right: -1, bottom: -1 }]} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  mark: { alignItems: "center", justifyContent: "center" },
  glow: {
    shadowOpacity: 0.45,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  dot: {
    position: "absolute",
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: "#30D158",
    borderWidth: 2,
    borderColor: ZYNC.obsidian,
  },
});
