import { MaterialCommunityIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { StyleSheet, View } from "react-native";

import { COACH_ACCENT_GRADIENT, type CoachAccent } from "@/lib/coachStyle";
import { ZYNC } from "@/lib/theme";
import { useCoachStyle } from "@/services/deviceStores";

/** Gradient coach mark (the athlete's chosen accent; orange by default) used in the Coach header and on coach bubbles. */
export function CoachAvatar({
  size = 28,
  online = false,
  accent,
}: {
  size?: number;
  online?: boolean;
  /** Override (onboarding picker); otherwise the accent the athlete chose. */
  accent?: CoachAccent;
}) {
  const chosen = useCoachStyle().accent;
  const colors = COACH_ACCENT_GRADIENT[accent ?? chosen];
  return (
    <View style={{ width: size, height: size }} importantForAccessibility="no-hide-descendants">
      <LinearGradient
        colors={colors}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.mark, { width: size, height: size, borderRadius: size / 2 }, size >= 40 && [styles.glow, { shadowColor: colors[1] }]]}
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
    shadowColor: ZYNC.orange,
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
