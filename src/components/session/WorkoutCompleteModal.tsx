import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { RewardModal } from "@/components/reward/RewardModal";
import { WorkoutShareSheet } from "@/components/share/WorkoutShareSheet";
import { Text } from "@/components/ui/ScaledText";
import { useSplitTheme } from "@/hooks/SplitThemeProvider";
import type { FlexCardData } from "@/lib/flexCard";
import { TYPE } from "@/lib/fonts";
import { UI, ZYNC } from "@/lib/theme";
import type { WorkoutWithExercises } from "@/types/database";
import { t } from "@/i18n";

export type WorkoutCompleteInfo = {
  /** Session name shown on Today (protocol day title when known). */
  name: string;
  kcal: number;
  exerciseCount: number;
};

/**
 * Frame 04: shown after Finish (replaces the old Flex Card sheet). Closing it
 * clears `flexCard`, which is what lets the existing paywall moments run.
 * Compartir opens the 9:16 Stories card.
 */
export function WorkoutCompleteModal({
  data,
  info,
  workout = null,
  history = [],
  onClose,
}: {
  data: FlexCardData | null;
  info: WorkoutCompleteInfo | null;
  workout?: WorkoutWithExercises | null;
  history?: readonly WorkoutWithExercises[];
  onClose: () => void;
}) {
  const theme = useSplitTheme();
  const [shareOpen, setShareOpen] = useState(false);
  if (!data) return null;

  const name = info?.name ?? data.title;
  const kcal = info?.kcal ?? 0;

  return (
    <>
      <RewardModal
        visible
        showMascot
        icon={data.isRecovery ? "spa-outline" : "trophy-outline"}
        titleTop={t("complete.titleTop")}
        titleAccent={t("complete.titleAccent")}
        shareLabel={t("complete.share")}
        onShare={() => setShareOpen(true)}
        doneLabel={t("complete.done")}
        onDone={onClose}
        footer={
          <View style={styles.apps} accessible={false} importantForAccessibility="no-hide-descendants">
            <Text style={styles.appsText}>{t("complete.shareApps")}</Text>
            {(["instagram", "music-note", "whatsapp"] as const).map((icon) => (
              <View key={icon} style={styles.appIco}>
                <MaterialCommunityIcons name={icon} size={12} color={ZYNC.ghost} />
              </View>
            ))}
          </View>
        }
      >
        <Text style={styles.woLine}>{name}</Text>
        <View style={styles.highlightWrap}>
          <View
            style={[
              styles.highlight,
              { borderColor: `${theme.a}59`, backgroundColor: `${theme.a}24` },
            ]}
          >
            <Text style={styles.highlightText}>
              {kcal > 0 ? `+${kcal.toLocaleString()} kcal · ` : ""}
              {t("complete.streakExtended")}
            </Text>
            <MaterialCommunityIcons name="fire" size={16} color={theme.hi} />
          </View>
        </View>

        <View style={styles.recap}>
          <Stat value={String(data.durationMin)} label={t("complete.min")} />
          <Stat value={String(info?.exerciseCount ?? 0)} label={t("complete.exercises")} divider />
          <Stat value={String(data.streak)} label={t("complete.streakLabel")} divider />
        </View>

        {data.insight ? <Text style={styles.insight}>{data.insight}</Text> : null}

        {data.recapLines && data.recapLines.length > 0 ? (
          <View style={styles.recapBox}>
            <Text style={[styles.recapKicker, { color: theme.hi }]}>{t("recap.afterSession")}</Text>
            {data.recapLines.map((line) => (
              <Text key={line} style={styles.recapLine}>
                {line}
              </Text>
            ))}
          </View>
        ) : null}
      </RewardModal>

      {shareOpen && workout ? (
        <WorkoutShareSheet
          visible
          workout={workout}
          title={name}
          history={history}
          onClose={() => setShareOpen(false)}
        />
      ) : null}
    </>
  );
}

function Stat({ value, label, divider }: { value: string; label: string; divider?: boolean }) {
  return (
    <View style={[styles.cell, divider && styles.cellDivider]}>
      <Text style={styles.n} maxFontSizeMultiplier={1.15}>
        {value}
      </Text>
      <Text style={styles.l}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  woLine: {
    ...TYPE.satoshiBold,
    marginTop: 8,
    textAlign: "center",
    fontSize: 17,
    letterSpacing: 0.2,
    color: ZYNC.ink,
    textShadowColor: "rgba(0,0,0,0.55)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  highlightWrap: { alignItems: "center" },
  highlight: {
    marginTop: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  highlightText: { ...TYPE.satoshiBold, fontSize: 15, color: ZYNC.ink },
  recap: {
    marginTop: 16,
    flexDirection: "row",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    backgroundColor: ZYNC.surface,
    overflow: "hidden",
  },
  cell: { flex: 1, alignItems: "center", paddingVertical: 12, paddingHorizontal: 8 },
  cellDivider: { borderLeftWidth: 1, borderLeftColor: "rgba(255,255,255,0.08)" },
  n: { ...TYPE.clash, fontSize: 22, letterSpacing: -0.6, color: ZYNC.ink },
  l: { ...TYPE.satoshi, marginTop: 4, fontSize: 11, color: ZYNC.ghost },
  insight: {
    ...TYPE.satoshi,
    marginTop: 14,
    fontSize: 13,
    lineHeight: 18,
    color: UI.softInk,
    textAlign: "center",
  },
  apps: { marginTop: 10, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  appsText: { ...TYPE.satoshi, fontSize: 11, color: ZYNC.ghost, marginRight: 4 },
  appIco: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: UI.surface2,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
  },
  recapBox: {
    marginTop: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: UI.cardBorder,
    backgroundColor: ZYNC.surface,
    padding: 12,
    gap: 4,
  },
  recapKicker: { ...TYPE.satoshiBold, fontSize: 10, letterSpacing: 1.2, textTransform: "uppercase" },
  recapLine: { ...TYPE.satoshi, fontSize: 13, lineHeight: 18, color: ZYNC.ink },
});
