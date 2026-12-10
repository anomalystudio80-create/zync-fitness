import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import ViewShot, { type ViewShotRef } from "react-native-view-shot";

import { RewardModal } from "@/components/reward/RewardModal";
import { Text } from "@/components/ui/ScaledText";
import { useSplitTheme } from "@/hooks/SplitThemeProvider";
import type { FlexCardData } from "@/lib/flexCard";
import { TYPE } from "@/lib/fonts";
import { UI, ZYNC } from "@/lib/theme";
import { shareCardImage } from "@/services/shareCard";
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
 */
export function WorkoutCompleteModal({
  data,
  info,
  onClose,
}: {
  data: FlexCardData | null;
  info: WorkoutCompleteInfo | null;
  onClose: () => void;
}) {
  const theme = useSplitTheme();
  const shot = useRef<ViewShotRef>(null);
  const [sharing, setSharing] = useState(false);
  if (!data) return null;

  const name = info?.name ?? data.title;
  const kcal = info?.kcal ?? 0;
  const streakLine = t("complete.streakDays", { count: data.streak });

  const share = async () => {
    setSharing(true);
    try {
      await shareCardImage(
        shot.current,
        t("complete.shareText", { name, minutes: data.durationMin, kcal, streak: data.streak }),
      );
    } finally {
      setSharing(false);
    }
  };

  return (
    <RewardModal
      visible
      showMascot
      icon={data.isRecovery ? "spa-outline" : "trophy-outline"}
      titleTop={t("complete.titleTop")}
      titleAccent={t("complete.titleAccent")}
      shareLabel={t("complete.share")}
      sharing={sharing}
      onShare={() => void share()}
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

      <ViewShot ref={shot} options={{ format: "png", quality: 1, result: "tmpfile" }} style={styles.shotWrap}>
        <View
          style={[
            styles.shareCard,
            { borderColor: `${theme.a}73`, backgroundColor: theme.deep },
          ]}
        >
          <View style={styles.brandRow}>
            <MaterialCommunityIcons name="lightning-bolt" size={18} color={theme.hi} />
            <Text style={styles.word}>ZYNC</Text>
          </View>
          <Text style={styles.wo}>{name}</Text>
          {data.insight ? <Text style={styles.insight}>{data.insight}</Text> : null}
          <View style={styles.facts}>
            <Fact label={t("complete.factMin", { count: data.durationMin })} accent={theme.a} />
            {kcal > 0 ? <Fact label={`${kcal.toLocaleString()} kcal`} accent={theme.a} /> : null}
            <Fact label={streakLine} accent={theme.a} />
          </View>
        </View>
      </ViewShot>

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

function Fact({ label, accent = ZYNC.orange }: { label: string; accent?: string }) {
  return (
    <View
      style={[
        styles.fact,
        { borderColor: `${accent}47`, backgroundColor: `${accent}24` },
      ]}
    >
      <Text style={styles.factText} maxFontSizeMultiplier={1.15}>
        {label}
      </Text>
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
  shotWrap: { marginTop: 16, borderRadius: 20, backgroundColor: ZYNC.obsidian },
  shareCard: {
    borderRadius: 20,
    borderWidth: 1.5,
    paddingTop: 16,
    paddingHorizontal: 18,
    paddingBottom: 14,
  },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  word: { ...TYPE.clash, fontSize: 15, letterSpacing: 1.2, color: ZYNC.ink },
  wo: { ...TYPE.clash, marginTop: 12, fontSize: 22, lineHeight: 24, letterSpacing: -0.6, color: ZYNC.ink },
  insight: { ...TYPE.satoshi, marginTop: 6, fontSize: 13, lineHeight: 18, color: UI.softInk },
  facts: { marginTop: 12, flexDirection: "row", flexWrap: "wrap", gap: 6 },
  fact: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  factText: { ...TYPE.satoshiBold, fontSize: 11, color: ZYNC.ink },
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
