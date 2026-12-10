import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { Text } from "@/components/ui/ScaledText";

import { TYPE } from "@/lib/fonts";
import { UI, ZYNC } from "@/lib/theme";

type Tone = "orange" | "steel" | "ghost" | "solid";

type PillProps = {
  label: string;
  tone?: Tone;
  /** Override label/icon color (e.g. split theme `hi`). */
  color?: string;
  icon?: keyof typeof MaterialCommunityIcons.glyphMap;
  uppercase?: boolean;
  selected?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
};

const GLASS_ORANGE = { bg: "rgba(255,92,0,0.12)", border: "rgba(255,92,0,0.45)" };

const TONES: Record<Tone, { bg: string; border: string; fg: string }> = {
  orange: { bg: GLASS_ORANGE.bg, border: GLASS_ORANGE.border, fg: ZYNC.orange },
  steel: { bg: "rgba(10,132,255,0.14)", border: "rgba(10,132,255,0.35)", fg: ZYNC.steel },
  ghost: { bg: UI.glassFill, border: UI.glassBorder, fg: ZYNC.ghost },
  solid: { bg: ZYNC.orange, border: ZYNC.orange, fg: ZYNC.ink },
};

/** Small rounded label: kickers, badges, filter chips. Pressable when `onPress` is set. */
export function Pill({
  label,
  tone = "ghost",
  color,
  icon,
  uppercase = false,
  selected,
  onPress,
  accessibilityLabel,
  style,
}: PillProps) {
  const t = TONES[selected ? "orange" : tone];
  const fg = selected === false ? ZYNC.ghost : color ?? t.fg;
  const body = (
    <>
      {icon ? <MaterialCommunityIcons name={icon} size={12} color={fg} /> : null}
      <Text style={[styles.label, { color: fg }, uppercase && styles.upper]}>{label}</Text>
    </>
  );
  const shell = [styles.pill, { backgroundColor: t.bg, borderColor: t.border }, style];
  if (!onPress) return <View style={shell}>{body}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={selected === undefined ? undefined : { selected }}
      onPress={onPress}
      style={({ pressed }) => [shell, styles.tap, pressed && { opacity: 0.7 }]}
    >
      {body}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  tap: { paddingHorizontal: 14, paddingVertical: 9 },
  label: { ...TYPE.satoshiBold, fontSize: 12, letterSpacing: 0.3 },
  upper: { fontSize: 11, letterSpacing: 1.4, textTransform: "uppercase" },
});
