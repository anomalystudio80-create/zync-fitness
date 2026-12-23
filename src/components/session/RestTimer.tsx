import { useEffect, useRef, useState } from "react";
import { Image, Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/ui/ScaledText";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from "react-native-reanimated";

import { useSplitTheme } from "@/hooks/SplitThemeProvider";
import { useWorkoutPrefs } from "@/hooks/useWorkoutPrefs";
import { TYPE } from "@/lib/fonts";
import { REST_SECONDS, restSecondsForExercise, shouldDismissActiveRest } from "@/lib/workoutRunner";
import { ZYNC } from "@/lib/theme";
import { t } from "@/i18n";

import stopwatchMascot from "../../../assets/mascot-poses/stopwatch.webp";

const PULSE_MS = 900;

type RestTimerProps = {
  onDismiss: () => void;
  /** Configured rest for the lift that just finished. Unset → 90s. */
  seconds?: number | null;
};

/**
 * Docked rest clock. Parent remounts this (via `key`) to restart after each
 * logged set, using that lift's restSeconds (90s only when unset). Turning
 * the rest-timer toggle off dismisses an in-progress countdown. Finish
 * Session sets the parent nonce to 0 so this unmounts and the interval is
 * cleared — it never stays alive across tabs.
 */
export function RestTimer({ onDismiss, seconds }: RestTimerProps) {
  const theme = useSplitTheme();
  const { restTimerEnabled } = useWorkoutPrefs();
  const [left, setLeft] = useState(() => restSecondsForExercise({ restSeconds: seconds }, REST_SECONDS));
  const [closing, setClosing] = useState(false);
  const dismissed = useRef(false);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const scale = useSharedValue(1);

  const stopTick = () => {
    if (tickRef.current) {
      clearInterval(tickRef.current);
      tickRef.current = null;
    }
  };

  useEffect(() => {
    if (closing) return;
    tickRef.current = setInterval(() => {
      setLeft((current) => Math.max(0, current - 1));
    }, 1000);
    return stopTick;
  }, [closing]);

  useEffect(() => {
    return () => {
      dismissed.current = true;
      stopTick();
    };
  }, []);

  useEffect(() => {
    if (!shouldDismissActiveRest(restTimerEnabled, true) || dismissed.current) return;
    dismissed.current = true;
    stopTick();
    onDismiss();
  }, [onDismiss, restTimerEnabled]);

  useEffect(() => {
    if (left > 0 || closing || dismissed.current) return;
    setClosing(true);
    scale.value = withSequence(
      withTiming(1.14, { duration: 160, easing: Easing.out(Easing.quad) }),
      withTiming(0.94, { duration: 160 }),
      withTiming(1.1, { duration: 160 }),
      withTiming(1, { duration: 160 }),
    );
    const hide = setTimeout(() => {
      if (dismissed.current) return;
      dismissed.current = true;
      onDismiss();
    }, PULSE_MS);
    return () => clearTimeout(hide);
  }, [closing, left, onDismiss, scale]);

  const ringStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const skip = () => {
    if (dismissed.current) return;
    dismissed.current = true;
    stopTick();
    onDismiss();
  };

  const nudge = (delta: number) => {
    if (closing) return;
    setLeft((current) => Math.max(0, current + delta));
  };

  return (
    <View pointerEvents="box-none" style={styles.dock} testID="rest-timer">
      <Image source={stopwatchMascot} style={styles.mascot} resizeMode="contain" />
      <View
        style={[
          styles.bar,
          {
            borderColor: `${theme.a}4D`,
            shadowColor: theme.a,
          },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("rest.minus30")}
          onPress={() => nudge(-30)}
          style={styles.nudge}
        >
          <Text style={styles.nudgeLabel}>−30s</Text>
        </Pressable>

        <Animated.View
          style={[
            styles.ring,
            ringStyle,
            {
              borderColor: theme.a,
              backgroundColor: `${theme.a}14`,
              shadowColor: theme.a,
            },
          ]}
        >
          <Text style={styles.clock}>{formatClock(left)}</Text>
          <Text style={[styles.caption, { color: theme.hi }]}>{left === 0 ? t("rest.go") : t("rest.rest")}</Text>
        </Animated.View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("rest.plus30")}
          onPress={() => nudge(30)}
          style={styles.nudge}
        >
          <Text style={styles.nudgeLabel}>+30s</Text>
        </Pressable>
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("rest.skipRest")}
        onPress={skip}
        style={styles.skip}
      >
        <Text style={styles.skipLabel}>{t("rest.skip")}</Text>
      </Pressable>
    </View>
  );
}

function formatClock(total: number): string {
  const safe = Math.max(0, Math.round(total));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

const styles = StyleSheet.create({
  dock: {
    position: "absolute",
    right: 16,
    bottom: 10,
    left: 16,
    alignItems: "center",
    zIndex: 40,
    elevation: 20,
  },
  mascot: {
    width: 72,
    height: 72,
    marginBottom: -10,
    zIndex: 1,
  },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 28,
    borderWidth: 1,
    backgroundColor: "rgba(22,23,31,0.96)",
    shadowOpacity: 0.25,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 6 },
  },
  ring: {
    height: 88,
    width: 88,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 44,
    borderWidth: 3,
    shadowOpacity: 0.45,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 0 },
    elevation: 8,
  },
  clock: {
    ...TYPE.clash,
    fontSize: 22,
    letterSpacing: -0.4,
    color: ZYNC.ink,
  },
  caption: {
    ...TYPE.satoshiBold,
    marginTop: 1,
    fontSize: 9,
    letterSpacing: 1.4,
    textTransform: "uppercase",
  },
  nudge: {
    minWidth: 56,
    alignItems: "center",
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    backgroundColor: ZYNC.surface,
  },
  nudgeLabel: {
    ...TYPE.satoshiBold,
    fontSize: 13,
    color: ZYNC.ink,
  },
  skip: {
    marginTop: 8,
    paddingVertical: 6,
    paddingHorizontal: 14,
  },
  skipLabel: {
    ...TYPE.satoshi,
    fontSize: 12,
    letterSpacing: 0.4,
    color: ZYNC.ghost,
  },
});
