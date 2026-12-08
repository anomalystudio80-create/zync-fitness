import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Pressable, StyleSheet, View } from "react-native";

import { Text } from "@/components/ui/ScaledText";
import { Label } from "@/components/ui/Typography";
import { TYPE } from "@/lib/fonts";
import { readinessAccent, type ReadinessKind } from "@/lib/readiness";
import { ZYNC } from "@/lib/theme";
import { t } from "@/i18n";

export type ReadinessPillProps = {
  score: number | null;
  kind?: ReadinessKind;
  /** `onOrange` = dark glass over the ENTRENO DE HOY gradient; `surface` for dark cards. */
  variant?: "onOrange" | "surface";
  onPress: () => void;
  testID?: string;
};

/**
 * Compact readiness chip: heart + score + LISTA/READY.
 * Opens the readiness sheet; a11y label matches the former Today Chip.
 */
export function ReadinessPill({
  score,
  kind = "clear",
  variant = "onOrange",
  onPress,
  testID = "readiness-pill",
}: ReadinessPillProps) {
  const label = score === null ? "—" : `${score}`;
  const hint = t("today.ready");
  const tint = readinessAccent(kind);
  const onOrange = variant === "onOrange";

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={t("today.openReadiness", { label, hint })}
      onPress={onPress}
      style={[styles.pill, onOrange ? styles.onOrange : styles.surface]}
    >
      <View style={[styles.icon, { backgroundColor: `${tint}33` }]}>
        <MaterialCommunityIcons name="heart-pulse" size={14} color={tint} />
      </View>
      <Text style={[styles.value, { color: tint }]} maxFontSizeMultiplier={1.15}>
        {label}
      </Text>
      <Label style={[styles.hint, onOrange ? styles.hintOnOrange : null]}>{hint}</Label>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 5,
    paddingLeft: 6,
    paddingRight: 10,
    maxWidth: 132,
    flexShrink: 0,
  },
  onOrange: {
    backgroundColor: "rgba(18,19,26,0.78)",
    borderColor: "rgba(255,255,255,0.22)",
  },
  surface: {
    backgroundColor: ZYNC.surface,
    borderColor: "rgba(255,92,0,0.30)",
  },
  icon: {
    width: 22,
    height: 22,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  value: {
    ...TYPE.clash,
    fontSize: 15,
    letterSpacing: -0.3,
  },
  hint: {
    fontSize: 9,
    letterSpacing: 0.9,
    color: ZYNC.ghost,
  },
  hintOnOrange: {
    color: "rgba(255,255,255,0.72)",
  },
});
