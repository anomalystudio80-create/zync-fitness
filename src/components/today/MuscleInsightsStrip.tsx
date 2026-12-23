import { MaterialCommunityIcons } from "@expo/vector-icons";
import { StyleSheet, View } from "react-native";

import { Text } from "@/components/ui/ScaledText";
import { TYPE } from "@/lib/fonts";
import {
  formatInsightNames,
  type MuscleInsightsSnapshot,
} from "@/lib/muscleIntelligence/insights";
import { UI, ZYNC } from "@/lib/theme";
import { t } from "@/i18n";

type MuscleInsightsStripProps = {
  snapshot: MuscleInsightsSnapshot | null;
};

/**
 * Compact high-contrast Muscle Intelligence summary under the Body Map:
 * ready vs recovering, plus the week's most under-stimulated groups.
 */
export function MuscleInsightsStrip({ snapshot }: MuscleInsightsStripProps) {
  if (!snapshot) return null;

  const readyLine =
    snapshot.ready.length > 0
      ? formatInsightNames(snapshot.ready.slice(0, 4))
      : t("insights.noneReady");
  const recoveringLine =
    snapshot.recovering.length > 0
      ? formatInsightNames(snapshot.recovering.slice(0, 4))
      : t("insights.noneRecovering");
  const underLine =
    snapshot.undertrained.length > 0
      ? formatInsightNames(snapshot.undertrained)
      : t("insights.noWeekVolume");

  return (
    <View accessibilityRole="summary" style={styles.card} testID="mi-insights-strip">
      <View style={styles.head}>
        <MaterialCommunityIcons name="lightning-bolt" size={14} color={ZYNC.steel} />
        <Text style={styles.kicker}>{t("insights.title")}</Text>
      </View>
      <View style={styles.row}>
        <Text style={[styles.label, { color: ZYNC.steel }]}>{t("insights.ready")}</Text>
        <Text style={styles.value} numberOfLines={2}>
          {readyLine}
        </Text>
      </View>
      <View style={styles.row}>
        <Text style={[styles.label, { color: ZYNC.orange }]}>{t("insights.recovering")}</Text>
        <Text style={styles.value} numberOfLines={2}>
          {recoveringLine}
        </Text>
      </View>
      <View style={styles.under}>
        <Text style={styles.underKicker}>{t("insights.underKicker")}</Text>
        <Text style={styles.underValue} numberOfLines={2}>
          {underLine}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginTop: 10,
    gap: 8,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(10,132,255,0.35)",
    backgroundColor: "rgba(10,132,255,0.10)",
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  head: { flexDirection: "row", alignItems: "center", gap: 6 },
  kicker: {
    ...TYPE.satoshiBold,
    fontSize: 11,
    letterSpacing: 1.4,
    textTransform: "uppercase",
    color: ZYNC.steel,
  },
  row: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  label: {
    ...TYPE.satoshiBold,
    width: 88,
    fontSize: 11,
    letterSpacing: 0.4,
    textTransform: "uppercase",
  },
  value: { ...TYPE.satoshi, flex: 1, fontSize: 13, lineHeight: 18, color: ZYNC.ink },
  under: {
    marginTop: 2,
    borderRadius: 12,
    backgroundColor: "rgba(255,69,58,0.12)",
    borderWidth: 1,
    borderColor: "rgba(255,69,58,0.35)",
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 2,
  },
  underKicker: {
    ...TYPE.satoshiBold,
    fontSize: 10,
    letterSpacing: 1.2,
    textTransform: "uppercase",
    color: ZYNC.ember,
  },
  underValue: { ...TYPE.satoshiBold, fontSize: 13, lineHeight: 18, color: UI.softInk },
});
