import { MaterialCommunityIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useEffect } from "react";
import { ActivityIndicator, StyleSheet, View, type DimensionValue, type StyleProp, type ViewStyle } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";

import { GradientButton } from "@/components/ui/GradientButton";
import { Text } from "@/components/ui/ScaledText";
import { useSplitTheme } from "@/hooks/SplitThemeProvider";
import { TYPE } from "@/lib/fonts";
import { MERGED } from "@/lib/mergedChrome";
import { UI, ZYNC } from "@/lib/theme";
import { t } from "@/i18n";

type IconName = keyof typeof MaterialCommunityIcons.glyphMap;

type StateProps = {
  title: string;
  body?: string | null;
  icon?: IconName;
  actionLabel?: string;
  onAction?: () => void;
  /** Card (default) sits inside a scroll; "plain" has no card chrome (full-screen fills). */
  variant?: "card" | "plain";
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
};

/**
 * Shared empty / loading / error states (round-3 language): obsidian card,
 * tinted icon medallion, Clash title, muted body, optional glass/orange action.
 */
export function EmptyState({ icon = "star-four-points-outline", ...rest }: StateProps) {
  return <StateShell tone="orange" icon={icon} {...rest} />;
}

export function ErrorState({
  title,
  body,
  icon = "wifi-alert",
  onRetry,
  retryLabel,
  ...rest
}: Omit<StateProps, "title" | "onAction" | "actionLabel"> & {
  title?: string;
  onRetry?: () => void;
  retryLabel?: string;
}) {
  return (
    <StateShell
      tone="ember"
      icon={icon}
      title={title ?? t("states.errorTitle")}
      body={body === undefined ? t("states.errorBody") : body}
      actionLabel={onRetry ? (retryLabel ?? t("states.retry")) : undefined}
      onAction={onRetry}
      glassAction
      {...rest}
    />
  );
}

/** Spinner + label for whole-screen or card loads; pair with Skeleton rows for lists. */
export function LoadingState({
  label,
  variant = "card",
  style,
  rows = 0,
}: {
  label?: string;
  variant?: "card" | "plain";
  style?: StyleProp<ViewStyle>;
  /** Optional skeleton rows under the spinner. */
  rows?: number;
}) {
  const theme = useSplitTheme();
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={label ?? t("states.loading")}
      style={[variant === "card" ? styles.card : styles.plain, styles.loading, style]}
    >
      <View style={styles.loadingRow}>
        <ActivityIndicator size="small" color={theme.a} />
        <Text style={styles.loadingLabel}>{label ?? t("states.loading")}</Text>
      </View>
      {rows > 0 ? (
        <View style={{ gap: 10, marginTop: 14, alignSelf: "stretch" }}>
          {Array.from({ length: rows }, (_, i) => (
            <Skeleton key={i} height={14} width={i % 2 ? "62%" : "88%"} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** Soft breathing placeholder block. Static when Reduce Motion is on. */
export function Skeleton({
  height = 16,
  width = "100%",
  radius = 8,
  style,
}: {
  height?: number;
  width?: DimensionValue;
  radius?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const reduceMotion = useReducedMotion();
  const pulse = useSharedValue(0.55);
  useEffect(() => {
    if (reduceMotion) return;
    pulse.value = withRepeat(withTiming(1, { duration: 900, easing: Easing.inOut(Easing.quad) }), -1, true);
    return () => cancelAnimation(pulse);
  }, [pulse, reduceMotion]);
  const animated = useAnimatedStyle(() => ({ opacity: pulse.value }));
  return (
    <Animated.View
      importantForAccessibility="no"
      style={[{ height, width, borderRadius: radius, backgroundColor: UI.surface2 }, animated, style]}
    />
  );
}

/** Small inline error line (forms, sheets). */
export function InlineError({ message, style }: { message: string; style?: StyleProp<ViewStyle> }) {
  return (
    <View accessibilityRole="alert" style={[styles.inline, style]}>
      <MaterialCommunityIcons name="alert-circle-outline" size={15} color={ZYNC.ember} />
      <Text style={styles.inlineText}>{message}</Text>
    </View>
  );
}

function StateShell({
  title,
  body,
  icon,
  actionLabel,
  onAction,
  variant = "card",
  compact = false,
  style,
  tone,
  glassAction = false,
}: StateProps & { icon: IconName; tone: "orange" | "ember"; glassAction?: boolean }) {
  const theme = useSplitTheme();
  const tint = tone === "orange" ? theme.a : ZYNC.ember;
  const size = compact ? 44 : 56;
  return (
    <View style={[variant === "card" ? styles.card : styles.plain, compact && styles.compact, style]}>
      <View style={[styles.medal, { width: size, height: size, borderRadius: size / 2, borderColor: `${tint}55` }]}>
        <LinearGradient
          colors={[`${tint}38`, `${tint}0D`]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <MaterialCommunityIcons name={icon} size={compact ? 20 : 26} color={tint} />
      </View>
      <Text accessibilityRole="header" style={[styles.title, compact && { fontSize: 17, lineHeight: 22 }]}>
        {title}
      </Text>
      {body ? <Text style={styles.body}>{body}</Text> : null}
      {actionLabel && onAction ? (
        <View style={{ marginTop: 16, alignSelf: "stretch" }}>
          <GradientButton label={actionLabel} onPress={onAction} variant={glassAction ? "glass" : "primary"} size="md" />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    alignItems: "center",
    borderRadius: MERGED.radius.panel,
    borderWidth: 1,
    borderColor: MERGED.border,
    backgroundColor: MERGED.panel,
    paddingHorizontal: 22,
    paddingVertical: 26,
  },
  plain: { alignItems: "center", paddingHorizontal: 28, paddingVertical: 32 },
  compact: { paddingVertical: 18, paddingHorizontal: 18 },
  medal: { alignItems: "center", justifyContent: "center", overflow: "hidden", borderWidth: 1, marginBottom: 14 },
  title: { ...TYPE.clash, fontSize: 20, lineHeight: 25, color: ZYNC.ink, textAlign: "center", letterSpacing: -0.3 },
  body: { ...TYPE.satoshi, marginTop: 6, fontSize: 14, lineHeight: 20, color: ZYNC.ghost, textAlign: "center" },
  loading: { alignItems: "center" },
  loadingRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  loadingLabel: { ...TYPE.satoshi, fontSize: 14, color: ZYNC.ghost },
  inline: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: UI.radius.row,
    borderWidth: 1,
    borderColor: "rgba(255,69,58,0.35)",
    backgroundColor: "rgba(255,69,58,0.08)",
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  inlineText: { ...TYPE.satoshi, flex: 1, fontSize: 13, lineHeight: 18, color: ZYNC.ember },
});
