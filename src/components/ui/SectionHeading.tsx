import type { ReactNode } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { Text } from "@/components/ui/ScaledText";

import { Body, Heading } from "@/components/ui/Typography";
import { CLASH_TRACKING, TYPE } from "@/lib/fonts";
import { ZYNC } from "@/lib/theme";

/** Uppercase section label with an optional trailing action. */
export function SectionHeading({ label, right, style }: { label: string; right?: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.row, style]}>
      <Text style={styles.label}>{label}</Text>
      {right}
    </View>
  );
}

/** Screen title block: kicker, Clash headline, optional subtitle and trailing node. */
export function PageHeader({
  kicker,
  title,
  subtitle,
  right,
  style,
}: {
  kicker?: string;
  title: string;
  subtitle?: string | null;
  right?: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.header, style]}>
      <View style={{ flex: 1, minWidth: 0 }}>
        {kicker ? <Text style={styles.kicker}>{kicker}</Text> : null}
        <Heading accessibilityRole="header" numberOfLines={2} style={styles.title}>
          {title}
        </Heading>
        {subtitle ? <Body style={styles.subtitle}>{subtitle}</Body> : null}
      </View>
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10, paddingHorizontal: 4 },
  label: { ...TYPE.satoshiBold, fontSize: 11, letterSpacing: 1.4, color: ZYNC.ghost, textTransform: "uppercase" },
  header: { flexDirection: "row", alignItems: "flex-end", gap: 12 },
  // Same header as the Today mockup: quiet grey line over a big Clash title.
  kicker: { ...TYPE.satoshi, fontSize: 14, letterSpacing: 0.15, color: ZYNC.ghost },
  title: { marginTop: 4, fontSize: 32, lineHeight: 36, letterSpacing: CLASH_TRACKING.display },
  subtitle: { marginTop: 4, fontSize: 14, lineHeight: 20, color: ZYNC.ghost },
});
