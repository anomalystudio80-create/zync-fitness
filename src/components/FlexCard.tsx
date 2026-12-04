import { MaterialCommunityIcons } from "@expo/vector-icons";
import { forwardRef } from "react";
import { Image, Platform, StyleSheet, View } from "react-native";
import { Text } from "@/components/ui/ScaledText";
import ViewShot, { type ViewShotRef } from "react-native-view-shot";

import silhouetteBack from "@/assets/silhouette-back.png";
import silhouetteFront from "@/assets/silhouette-front.png";
import { FONTS, useZyncFonts } from "@/lib/fonts";
import type { FlexCardData } from "@/lib/flexCard";
import { muscleLabel, type MuscleGroup } from "@/lib/muscles";
import { ZYNC } from "@/lib/theme";
import { t } from "@/i18n";

export { ZYNC };

type HeatSpot = {
  muscle: MuscleGroup;
  top: `${number}%`;
  left: `${number}%`;
  width: `${number}%`;
  height: `${number}%`;
};

/**
 * Percentage spots aligned to the 3:4 anatomical PNGs (864×1152). Front uses
 * Ember; back uses Steel. Only logged muscles light up.
 */
const FRONT_SPOTS: HeatSpot[] = [
  { muscle: "shoulders", top: "25%", left: "27%", width: "15%", height: "8%" },
  { muscle: "shoulders", top: "25%", left: "58%", width: "15%", height: "8%" },
  { muscle: "chest", top: "30%", left: "36%", width: "28%", height: "12%" },
  { muscle: "biceps", top: "33%", left: "22%", width: "11%", height: "13%" },
  { muscle: "biceps", top: "33%", left: "67%", width: "11%", height: "13%" },
  { muscle: "core", top: "41%", left: "39%", width: "22%", height: "13%" },
  { muscle: "forearms", top: "45%", left: "16%", width: "10%", height: "13%" },
  { muscle: "forearms", top: "45%", left: "74%", width: "10%", height: "13%" },
  { muscle: "quads", top: "54%", left: "37%", width: "12%", height: "17%" },
  { muscle: "quads", top: "54%", left: "51%", width: "12%", height: "17%" },
  { muscle: "calves", top: "74%", left: "39%", width: "10%", height: "12%" },
  { muscle: "calves", top: "74%", left: "51%", width: "10%", height: "12%" },
];

const BACK_SPOTS: HeatSpot[] = [
  { muscle: "shoulders", top: "25%", left: "27%", width: "15%", height: "8%" },
  { muscle: "shoulders", top: "25%", left: "58%", width: "15%", height: "8%" },
  { muscle: "back", top: "28%", left: "36%", width: "28%", height: "12%" },
  { muscle: "triceps", top: "32%", left: "21%", width: "11%", height: "14%" },
  { muscle: "triceps", top: "32%", left: "68%", width: "11%", height: "14%" },
  { muscle: "lats", top: "36%", left: "31%", width: "14%", height: "14%" },
  { muscle: "lats", top: "36%", left: "55%", width: "14%", height: "14%" },
  { muscle: "forearms", top: "46%", left: "15%", width: "10%", height: "13%" },
  { muscle: "forearms", top: "46%", left: "75%", width: "10%", height: "13%" },
  { muscle: "glutes", top: "50%", left: "37%", width: "26%", height: "10%" },
  { muscle: "hamstrings", top: "58%", left: "37%", width: "12%", height: "15%" },
  { muscle: "hamstrings", top: "58%", left: "51%", width: "12%", height: "15%" },
  { muscle: "calves", top: "74%", left: "39%", width: "10%", height: "12%" },
  { muscle: "calves", top: "74%", left: "51%", width: "10%", height: "12%" },
];

export type FlexCardProps = {
  data: FlexCardData;
  /** Logged muscles visible on the anterior silhouette. Defaults to `data.frontMuscles`. */
  frontMuscles?: readonly MuscleGroup[];
  /** Logged muscles visible on the posterior silhouette. Defaults to `data.backMuscles`. */
  backMuscles?: readonly MuscleGroup[];
};

/**
 * Post-workout share card. Metrics come from the session that was just
 * written to AsyncStorage (readiness delta, volume, duration, heatmap).
 * The ViewShot ref is the PNG capture target for native share.
 */
export const FlexCard = forwardRef<ViewShotRef, FlexCardProps>(function FlexCard(
  { data, frontMuscles, backMuscles },
  ref,
) {
  useZyncFonts();

  const front = frontMuscles ?? data.frontMuscles;
  const back = backMuscles ?? data.backMuscles;
  const volume = data.volumeKg > 0 ? formatVolume(data.volumeKg) : "—";
  const frontLabels = front.slice(0, 2).map(muscleLabel);
  const backLabels = back.slice(0, 2).map(muscleLabel);

  return (
    <ViewShot
      ref={ref}
      options={{ format: "png", quality: 1, result: "tmpfile" }}
      style={styles.shot}
    >
      <View style={styles.card} collapsable={false}>
        <View style={styles.header}>
          <View style={styles.brand}>
            <View style={styles.mark}>
              <Text style={styles.markGlyph}>Z</Text>
            </View>
            <Text style={styles.wordmark}>ZYNC</Text>
          </View>
          <View style={styles.streak}>
            <Text style={styles.streakLabel}>
              {data.streak} DAY STREAK{" "}
            </Text>
            <Text style={styles.streakFire}>🔥</Text>
          </View>
        </View>

        <View style={styles.bodies}>
          <AvatarSlot
            facing="front"
            glow={ZYNC.ember}
            muscles={front}
            labels={frontLabels}
          />
          <AvatarSlot
            facing="back"
            glow={ZYNC.steel}
            muscles={back}
            labels={backLabels}
          />
        </View>

        <View style={styles.metrics}>
          <View style={styles.metric}>
            <Text style={styles.metricLabel}>{t("flexCard.readiness")}</Text>
            <View style={styles.readinessRow}>
              <Text style={styles.readinessBefore}>{data.readinessBefore}</Text>
              <Text style={styles.readinessArrow}>→</Text>
              <Text style={styles.readinessAfter}>{data.readinessAfter}</Text>
            </View>
            <Text style={styles.metricUnit}>{t("flexCard.afterSession")}</Text>
          </View>

          <View style={styles.metric}>
            <Text style={styles.metricLabel}>{t("flexCard.volume")}</Text>
            <Text style={styles.metricNumber}>{volume}</Text>
            <Text style={styles.metricUnit}>KG</Text>
          </View>

          <View style={styles.metric}>
            <Text style={styles.metricLabel}>{t("flexCard.duration")}</Text>
            <Text style={styles.metricNumber}>{data.durationMin}</Text>
            <Text style={styles.metricUnit}>MIN</Text>
          </View>
        </View>

        <View style={styles.insight}>
          <View style={styles.insightDot} />
          <Text style={styles.insightText}>{data.insight}</Text>
          <MaterialCommunityIcons
            name="chevron-right"
            size={16}
            color={ZYNC.ghost}
          />
        </View>
      </View>
      <Text style={styles.domain}>zync.app</Text>
    </ViewShot>
  );
});

function AvatarSlot({
  facing,
  glow,
  muscles,
  labels,
}: {
  facing: "front" | "back";
  glow: string;
  muscles: readonly MuscleGroup[];
  labels: string[];
}) {
  return (
    <View style={styles.silhouette}>
      <View style={styles.placeholder}>
        <Image
          source={facing === "front" ? silhouetteFront : silhouetteBack}
          resizeMode="contain"
          style={styles.figure}
        />
        <MuscleHeatOverlay facing={facing} glow={glow} muscles={muscles} />
      </View>
      <View style={styles.caption}>
        <View style={[styles.captionDot, { backgroundColor: glow }]} />
        <Text style={[styles.captionFacing, { color: glow }]}>
          {facing.toUpperCase()}
        </Text>
      </View>
      {labels.length > 0 ? (
        <View style={styles.captionMuscles}>
          <View style={[styles.captionDot, { backgroundColor: glow }]} />
          <Text style={[styles.captionMuscleText, { color: glow }]}>
            {labels.map((label) => label.toUpperCase()).join(" · ")}
          </Text>
        </View>
      ) : (
        <Text style={styles.captionEmpty}>—</Text>
      )}
    </View>
  );
}

function MuscleHeatOverlay({
  facing,
  glow,
  muscles,
}: {
  facing: "front" | "back";
  glow: string;
  muscles: readonly MuscleGroup[];
}) {
  if (muscles.length === 0) return null;
  const active = new Set(muscles);
  const spots = (facing === "front" ? FRONT_SPOTS : BACK_SPOTS).filter((spot) =>
    active.has(spot.muscle),
  );

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {spots.map((spot, index) => (
        <View
          key={`${spot.muscle}-${index}`}
          style={[
            styles.heatBlob,
            muscleGlow(glow),
            {
              top: spot.top,
              left: spot.left,
              width: spot.width,
              height: spot.height,
              backgroundColor: `${glow}73`,
            },
          ]}
        />
      ))}
    </View>
  );
}

function muscleGlow(color: string) {
  return Platform.select({
    web: {
      boxShadow: `0 0 14px 6px ${color}cc`,
      mixBlendMode: "screen" as const,
    },
    default: {
      shadowColor: color,
      shadowOpacity: 0.95,
      shadowRadius: 10,
      shadowOffset: { width: 0, height: 0 },
      elevation: 8,
    },
  });
}

function formatVolume(kg: number): string {
  return Math.round(kg).toLocaleString("en-US");
}

const styles = StyleSheet.create({
  shot: {
    width: "100%",
    maxWidth: 380,
    alignSelf: "center",
    backgroundColor: ZYNC.obsidian,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 18,
    borderRadius: 28,
    overflow: "visible",
  },
  card: {
    backgroundColor: ZYNC.obsidian,
    overflow: "visible",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  brand: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  mark: {
    height: 28,
    width: 28,
    borderRadius: 8,
    backgroundColor: ZYNC.orange,
    alignItems: "center",
    justifyContent: "center",
  },
  markGlyph: {
    fontFamily: "ClashDisplay-Bold",
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "700",
    marginTop: 1,
  },
  wordmark: {
    fontFamily: "ClashDisplay-Bold",
    color: ZYNC.ink,
    fontSize: 20,
    letterSpacing: 1.4,
    fontWeight: "700",
  },
  streak: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: ZYNC.orange,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  streakLabel: {
    fontFamily: FONTS.satoshiBold,
    color: ZYNC.orange,
    fontSize: 9,
    letterSpacing: 0.8,
    fontWeight: "700",
  },
  streakFire: {
    fontSize: 9,
  },
  bodies: {
    marginTop: 22,
    marginBottom: 8,
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 16,
    overflow: "visible",
  },
  silhouette: {
    flex: 1,
    alignItems: "center",
  },
  placeholder: {
    width: "100%",
    aspectRatio: 3 / 4,
    borderRadius: 16,
    backgroundColor: ZYNC.obsidian,
    overflow: "hidden",
  },
  figure: {
    width: "100%",
    height: "100%",
  },
  heatBlob: {
    position: "absolute",
    borderRadius: 999,
  },
  caption: {
    marginTop: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  captionDot: {
    height: 5,
    width: 5,
    borderRadius: 3,
  },
  captionFacing: {
    fontFamily: FONTS.satoshiBold,
    fontSize: 9,
    letterSpacing: 1.2,
    fontWeight: "700",
  },
  captionMuscles: {
    marginTop: 3,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    justifyContent: "center",
  },
  captionMuscleText: {
    fontFamily: FONTS.satoshiBold,
    fontSize: 9,
    letterSpacing: 0.6,
    fontWeight: "700",
  },
  captionEmpty: {
    marginTop: 3,
    fontFamily: FONTS.satoshi,
    fontSize: 9,
    color: ZYNC.ghost,
  },
  metrics: {
    marginTop: 16,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "stretch",
    backgroundColor: ZYNC.surface,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 6,
  },
  metric: {
    flex: 1,
    alignItems: "center",
  },
  metricLabel: {
    fontFamily: FONTS.satoshiMedium,
    fontSize: 8,
    letterSpacing: 1.1,
    color: ZYNC.ghost,
    fontWeight: "500",
  },
  readinessRow: {
    marginTop: 4,
    flexDirection: "row",
    alignItems: "baseline",
    gap: 4,
  },
  readinessBefore: {
    fontFamily: "Satoshi-Bold",
    fontSize: 22,
    color: ZYNC.ember,
    fontWeight: "700",
    letterSpacing: -0.6,
  },
  readinessArrow: {
    fontFamily: "Satoshi-Bold",
    fontSize: 14,
    color: ZYNC.ghost,
  },
  readinessAfter: {
    fontFamily: "Satoshi-Bold",
    fontSize: 22,
    color: "#FFFFFF",
    fontWeight: "700",
    letterSpacing: -0.6,
  },
  metricNumber: {
    marginTop: 4,
    fontFamily: "Satoshi-Bold",
    fontSize: 22,
    color: "#FFFFFF",
    fontWeight: "700",
    letterSpacing: -0.6,
  },
  metricUnit: {
    marginTop: 2,
    fontFamily: FONTS.satoshiMedium,
    fontSize: 8,
    letterSpacing: 1.1,
    color: ZYNC.ghost,
    fontWeight: "500",
  },
  insight: {
    marginTop: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 999,
    backgroundColor: ZYNC.surface,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  insightDot: {
    height: 6,
    width: 6,
    borderRadius: 3,
    backgroundColor: ZYNC.ember,
  },
  insightText: {
    flex: 1,
    fontFamily: FONTS.satoshi,
    fontSize: 12,
    color: ZYNC.ink,
  },
  domain: {
    marginTop: 14,
    textAlign: "center",
    fontFamily: FONTS.satoshi,
    fontSize: 11,
    letterSpacing: 0.6,
    color: ZYNC.ghost,
    opacity: 0.55,
  },
});
