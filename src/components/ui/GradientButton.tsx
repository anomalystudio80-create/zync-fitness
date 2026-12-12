import { MaterialCommunityIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { ActivityIndicator, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { Text } from "@/components/ui/ScaledText";

import { TYPE } from "@/lib/fonts";
import { V5 } from "@/lib/splitTheme";
import { ZYNC } from "@/lib/theme";

type IconName = keyof typeof MaterialCommunityIcons.glyphMap;

type GradientButtonProps = {
  label: string;
  onPress: () => void;
  /**
   * primary = brand-orange high-level CTA;
   * glass = quiet secondary;
   * neutral = in-session CTA (Serie hecha / Listo) — graphite, optional accent border.
   */
  variant?: "primary" | "glass" | "neutral";
  /** Optional split accent for neutral border/icon tint. */
  accent?: string;
  size?: "lg" | "md";
  icon?: IconName;
  leadingIcon?: IconName;
  disabled?: boolean;
  loading?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
};

export const PRIMARY_GRADIENT = ["#FF7A1A", ZYNC.orange, ZYNC.ember] as const;

/** Pill CTA. Brand orange only for high-level actions — not in-workout. */
export function GradientButton({
  label,
  onPress,
  variant = "primary",
  accent,
  size = "lg",
  icon,
  leadingIcon,
  disabled = false,
  loading = false,
  accessibilityLabel,
  style,
}: GradientButtonProps) {
  const inert = disabled || loading;
  const height = size === "lg" ? 58 : 46;
  const fontSize = size === "lg" ? 18 : 15;
  const primary = variant === "primary";
  const neutral = variant === "neutral";
  const color = V5.ctaNeutral.label;
  const iconColor = neutral && accent ? accent : color;

  const body = loading ? (
    <ActivityIndicator color={color} />
  ) : (
    <View style={styles.row}>
      {leadingIcon ? (
        <MaterialCommunityIcons name={leadingIcon} size={size === "lg" ? 20 : 17} color={iconColor} />
      ) : null}
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.85}
        style={[
          primary ? TYPE.clash : TYPE.satoshiBold,
          {
            flexShrink: 1,
            fontSize: primary ? fontSize : fontSize - 1,
            color,
            letterSpacing: 0.3,
          },
        ]}
      >
        {label}
      </Text>
      {icon ? <MaterialCommunityIcons name={icon} size={size === "lg" ? 20 : 17} color={iconColor} /> : null}
    </View>
  );

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: inert, busy: loading }}
      onPress={onPress}
      disabled={inert}
      style={({ pressed }) => [
        primary && !disabled ? styles.glow : null,
        disabled && { opacity: 0.45 },
        pressed && !inert && { transform: [{ scale: 0.98 }] },
        style,
      ]}
    >
      {primary && !disabled ? (
        <LinearGradient
          colors={PRIMARY_GRADIENT}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.pill, { minHeight: height, paddingVertical: 8 }]}
        >
          {body}
        </LinearGradient>
      ) : (
        <View
          style={[
            styles.pill,
            neutral ? styles.neutral : styles.glass,
            neutral && accent ? { borderColor: accent } : null,
            { minHeight: height, paddingVertical: 8 },
          ]}
        >
          {body}
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  glow: {
    borderRadius: 999,
    shadowColor: ZYNC.orange,
    shadowOpacity: 0.45,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
  },
  pill: { borderRadius: 999, alignItems: "center", justifyContent: "center", paddingHorizontal: 20 },
  glass: {
    backgroundColor: "rgba(255,255,255,0.07)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
  },
  neutral: {
    backgroundColor: V5.ctaNeutral.fillStrong,
    borderWidth: 1,
    borderColor: V5.ctaNeutral.border,
  },
  row: { maxWidth: "100%", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
});
