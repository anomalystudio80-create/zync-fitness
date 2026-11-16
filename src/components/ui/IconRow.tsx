import { MaterialCommunityIcons } from "@expo/vector-icons";
import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";

import { Body } from "@/components/ui/Typography";
import { ZYNC } from "@/lib/theme";

type IconName = keyof typeof MaterialCommunityIcons.glyphMap;

/** Rounded tinted tile holding an icon. */
export function IconTile({ icon, tint = ZYNC.orange, size = 30 }: { icon: IconName; tint?: string; size?: number }) {
  return (
    <View
      style={[
        styles.tile,
        { width: size, height: size, borderRadius: size / 3, backgroundColor: `${tint}24` },
      ]}
    >
      <MaterialCommunityIcons name={icon} size={Math.round(size * 0.53)} color={tint} />
    </View>
  );
}

type IconRowProps = {
  icon: IconName;
  title: string;
  subtitle?: string | null;
  tint?: string;
  /** Title colour override, e.g. ember for destructive rows. */
  titleColor?: string;
  right?: ReactNode;
  chevron?: boolean;
  loading?: boolean;
  divider?: boolean;
  onPress?: () => void;
  disabled?: boolean;
  accessibilityLabel?: string;
  accessibilityRole?: "button" | "link";
};

/** Icon tile + title/subtitle row, used in feature lists and settings cards. */
export function IconRow({
  icon,
  title,
  subtitle,
  tint = ZYNC.orange,
  titleColor = ZYNC.ink,
  right,
  chevron = false,
  loading = false,
  divider = false,
  onPress,
  disabled,
  accessibilityLabel,
  accessibilityRole = "button",
}: IconRowProps) {
  const content = (
    <>
      <IconTile icon={icon} tint={tint} />
      <View style={styles.text}>
        <Body style={[styles.title, { color: titleColor }]}>{title}</Body>
        {subtitle ? <Body style={styles.subtitle}>{subtitle}</Body> : null}
      </View>
      {loading ? <ActivityIndicator color={ZYNC.ghost} size="small" /> : right}
      {chevron && !loading ? <MaterialCommunityIcons name="chevron-right" size={20} color={ZYNC.ghost} /> : null}
    </>
  );

  const rowStyle = [styles.row, divider && styles.divider];
  if (!onPress) return <View style={rowStyle}>{content}</View>;
  return (
    <Pressable
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: Boolean(disabled || loading), busy: loading }}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [rowStyle, (pressed || disabled) && { opacity: 0.6 }]}
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tile: { alignItems: "center", justifyContent: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 11 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: ZYNC.line },
  text: { flex: 1, minWidth: 0 },
  title: { fontSize: 15, lineHeight: 20 },
  subtitle: { marginTop: 2, fontSize: 13, lineHeight: 18, color: ZYNC.ghost },
});
