import { forwardRef } from "react";
import { Image, StyleSheet, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import ViewShot, { type ViewShotRef } from "react-native-view-shot";

import { ShareBodyMap } from "@/components/share/ShareBodyMap";
import { Text } from "@/components/ui/ScaledText";
import { TYPE } from "@/lib/fonts";
import { STORY_SIZE, type WorkoutShareCardData } from "@/lib/shareCard";
import { UI, ZYNC } from "@/lib/theme";
import type { BiologicalSex } from "@/types/database";
import { t } from "@/i18n";

const appIcon = require("../../../assets/icon.png") as number;

export type WorkoutShareCardProps = {
  data: WorkoutShareCardData;
  sex?: BiologicalSex | null;
};

/**
 * 9:16 Stories card. Capture target is 1080×1920 PNG. Chrome around this
 * (toggle, share button) stays outside ViewShot.
 */
export const WorkoutShareCard = forwardRef<ViewShotRef, WorkoutShareCardProps>(
  function WorkoutShareCard({ data, sex = "male" }, ref) {
    const dual = data.mapFacing === "both";
    const faces: Array<"front" | "back"> = dual
      ? ["front", "back"]
      : [data.mapFacing === "back" ? "back" : "front"];

    return (
      <ViewShot
        ref={ref}
        options={{
          format: "png",
          quality: 1,
          result: "tmpfile",
          width: STORY_SIZE.width,
          height: STORY_SIZE.height,
        }}
        style={styles.shot}
      >
        <View collapsable={false} style={styles.card}>
          <LinearGradient
            colors={["rgba(255,92,0,0.28)", "rgba(255,92,0,0.00)", "rgba(18,19,26,0)"]}
            locations={[0, 0.38, 1]}
            style={styles.glow}
          />
          <View style={styles.orb} />

          <Text style={styles.date}>{data.formattedDate}</Text>
          <Text style={styles.title} numberOfLines={2}>
            {data.title}
          </Text>
          {data.topMuscles.length > 0 ? (
            <Text style={styles.muscles} numberOfLines={1}>
              {data.topMuscles.map((row) => row.label).join(" · ")}
            </Text>
          ) : data.empty ? (
            <Text style={styles.muscles}>{t("shareStory.emptyHint")}</Text>
          ) : null}

          <View style={[styles.maps, dual ? styles.mapsDual : styles.mapsSolo]}>
            {faces.map((facing) => (
              <View key={facing} style={styles.mapSlot} collapsable={false}>
                <ShareBodyMap facing={facing} states={data.states} targeted={data.targeted} sex={sex} />
                <Text style={styles.faceLabel}>
                  {facing === "front" ? t("avatar.front") : t("avatar.back")}
                </Text>
              </View>
            ))}
          </View>

          <View style={styles.pills}>
            {data.showWeights && data.volumeKg > 0 ? (
              <StatPill value={data.volumeLabel} label={t("shareStory.volume")} />
            ) : null}
            <StatPill value={String(data.completedSets)} label={t("shareStory.sets")} />
            <StatPill value={String(data.exerciseCount)} label={t("shareStory.exercises")} />
            {data.durationMin > 0 ? (
              <StatPill value={String(data.durationMin)} label={t("shareStory.duration")} />
            ) : null}
          </View>

          {data.prs.length > 0 ? (
            <View style={styles.prs}>
              {data.prs.slice(0, 3).map((badge) => (
                <View key={badge.label} style={styles.pr}>
                  <Text style={styles.prText} numberOfLines={1}>
                    {badge.label}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}

          <View style={styles.footer}>
            <Image source={appIcon} style={styles.badge} />
            <View style={{ flex: 1 }}>
              <Text style={styles.wordmark}>{data.brand.wordmark}</Text>
              <Text style={styles.tagline}>{data.brand.tagline}</Text>
            </View>
            <Text style={styles.domain}>{data.brand.domain}</Text>
          </View>
        </View>
      </ViewShot>
    );
  },
);

function StatPill({ value, label }: { value: string; label: string }) {
  return (
    <View style={styles.pill}>
      <Text style={styles.pillValue}>{value}</Text>
      <Text style={styles.pillLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  shot: {
    width: "100%",
    aspectRatio: STORY_SIZE.ratio,
    backgroundColor: ZYNC.obsidian,
    borderRadius: 28,
    overflow: "hidden",
  },
  card: {
    flex: 1,
    backgroundColor: ZYNC.obsidian,
    paddingHorizontal: 22,
    paddingTop: 28,
    paddingBottom: 18,
  },
  glow: {
    ...StyleSheet.absoluteFill,
  },
  orb: {
    position: "absolute",
    top: -80,
    alignSelf: "center",
    width: 280,
    height: 280,
    borderRadius: 140,
    backgroundColor: "rgba(255,92,0,0.18)",
  },
  date: {
    ...TYPE.satoshi,
    fontSize: 11,
    letterSpacing: 1.4,
    textTransform: "uppercase",
    color: ZYNC.ghost,
    textAlign: "center",
  },
  title: {
    ...TYPE.clash,
    marginTop: 8,
    fontSize: 32,
    lineHeight: 34,
    letterSpacing: 0.2,
    color: ZYNC.ink,
    textAlign: "center",
  },
  muscles: {
    ...TYPE.satoshi,
    marginTop: 8,
    fontSize: 13,
    color: UI.peach,
    textAlign: "center",
  },
  maps: {
    flex: 1,
    marginTop: 12,
    minHeight: 180,
  },
  mapsDual: {
    flexDirection: "row",
    gap: 8,
  },
  mapsSolo: {
    flexDirection: "row",
    justifyContent: "center",
  },
  mapSlot: {
    flex: 1,
    minHeight: 160,
  },
  faceLabel: {
    ...TYPE.satoshiBold,
    marginTop: 4,
    fontSize: 9,
    letterSpacing: 1.4,
    textTransform: "uppercase",
    color: ZYNC.ghost,
    textAlign: "center",
  },
  pills: {
    marginTop: 8,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    justifyContent: "center",
  },
  pill: {
    minWidth: 72,
    alignItems: "center",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(255,92,0,0.35)",
    backgroundColor: "rgba(255,92,0,0.10)",
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  pillValue: {
    ...TYPE.clash,
    fontSize: 16,
    letterSpacing: 0.2,
    color: ZYNC.ink,
  },
  pillLabel: {
    ...TYPE.satoshi,
    marginTop: 2,
    fontSize: 10,
    color: ZYNC.ghost,
  },
  prs: {
    marginTop: 10,
    gap: 6,
  },
  pr: {
    alignSelf: "stretch",
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(255,69,58,0.45)",
    backgroundColor: "rgba(255,69,58,0.12)",
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  prText: {
    ...TYPE.satoshiBold,
    fontSize: 12,
    color: ZYNC.ink,
    textAlign: "center",
  },
  footer: {
    marginTop: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  badge: {
    width: 28,
    height: 28,
    borderRadius: 8,
  },
  wordmark: {
    ...TYPE.clash,
    fontSize: 14,
    letterSpacing: 1.4,
    color: ZYNC.ink,
  },
  tagline: {
    ...TYPE.satoshi,
    fontSize: 10,
    color: ZYNC.ghost,
  },
  domain: {
    ...TYPE.satoshi,
    fontSize: 10,
    color: ZYNC.ghost,
  },
});
