import { MaterialCommunityIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/ui/ScaledText";

import { AnatomyAvatar } from "@/components/avatar/AnatomyAvatar";
import { MuscleSheet } from "@/components/avatar/MuscleSheet";
import type { AnatomyFacing } from "@/components/avatar/anatomySvg";
import { useUserProfile } from "@/hooks/UserProfileProvider";
import { TYPE } from "@/lib/fonts";
import { tapTargets, type MuscleGroup } from "@/lib/muscles";
import { ZYNC, HEAT_GRADIENT } from "@/lib/theme";
import type { MuscleStateMap } from "@/services/database";
import { t } from "@/i18n";

type AvatarStageProps = {
  states: Partial<MuscleStateMap>;
  caption?: string;
  height?: number;
  targetMuscles?: MuscleGroup[];
  onMarkSore?: (muscles: MuscleGroup[]) => void;
  onMarkRecovered?: (muscles: MuscleGroup[]) => void;
  onTargetToday?: (muscles: MuscleGroup[]) => void;
};

const MIN_STAGE_HEIGHT = 400;

export function AvatarStage({
  states,
  caption,
  height = MIN_STAGE_HEIGHT,
  targetMuscles = [],
  onMarkSore,
  onMarkRecovered,
  onTargetToday,
}: AvatarStageProps) {
  const { bio } = useUserProfile();
  const [facing, setFacing] = useState<AnatomyFacing>("front");
  const [picked, setPicked] = useState<MuscleGroup[] | null>(null);
  const stageHeight = Math.max(height, MIN_STAGE_HEIGHT);
  const tappable =
    onMarkSore !== undefined &&
    onMarkRecovered !== undefined &&
    onTargetToday !== undefined;

  const selectMuscle = (muscle: MuscleGroup) => {
    setPicked(tapTargets(muscle));
  };

  return (
    <View style={[styles.card, { height: stageHeight }]}>
      <LinearGradient
        colors={["rgba(10,132,255,0.10)", "rgba(18,19,26,0)", "rgba(255,92,0,0.08)"]}
        start={{ x: 0.1, y: 0 }}
        end={{ x: 0.9, y: 1 }}
        style={StyleSheet.absoluteFill}
      />

      <View style={styles.canvasHost}>
        <AnatomyAvatar
          states={states}
          facing={facing}
          targeted={targetMuscles}
          sex={bio?.biologicalSex ?? "male"}
          onSelectMuscle={tappable ? selectMuscle : undefined}
        />
      </View>

      <View pointerEvents="box-none" style={styles.topOverlay}>
        <Legend />
        <View style={styles.pill}>
          <PillButton
            label={t("avatar.front")}
            active={facing === "front"}
            onPress={() => setFacing("front")}
          />
          <PillButton
            label={t("avatar.back")}
            active={facing === "back"}
            onPress={() => setFacing("back")}
          />
        </View>
      </View>

      <View pointerEvents="box-none" style={styles.bottomOverlay}>
        {caption ? (
          <View style={styles.captionRow}>
            <MaterialCommunityIcons name="fire" size={13} color={ZYNC.orange} />
            <Text style={styles.caption}>{caption}</Text>
          </View>
        ) : (
          <View style={styles.captionSpacer} />
        )}
        {tappable ? (
          <Text style={styles.tapHint}>{t("avatar.tapMuscle")}</Text>
        ) : null}
      </View>

      {onMarkSore && onMarkRecovered && onTargetToday ? (
        <MuscleSheet
          muscles={picked}
          onClose={() => setPicked(null)}
          onMarkSore={onMarkSore}
          onMarkRecovered={onMarkRecovered}
          onTargetToday={onTargetToday}
        />
      ) : null}
    </View>
  );
}

function Legend() {
  return (
    <View style={styles.legend}>
      <LegendRow color="#8B1510" label={t("avatar.fatigued")} />
      <LegendRow color={HEAT_GRADIENT.warm} label={t("avatar.recovering")} />
      <LegendRow color="rgba(10,132,255,0.4)" label={t("avatar.fresh")} />
      <LegendRow color={ZYNC.steel} label={t("avatar.target")} />
    </View>
  );
}

function LegendRow({ color, label }: { color: string; label: string }) {
  return (
    <View style={styles.legendRow}>
      <View style={[styles.legendDot, { backgroundColor: color }]} />
      <Text style={styles.legendLabel}>{label}</Text>
    </View>
  );
}

function PillButton({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={[styles.pillBtn, active && styles.pillBtnActive]}
    >
      <Text style={[styles.pillLabel, active && styles.pillLabelActive]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    overflow: "hidden",
    width: "100%",
    minHeight: MIN_STAGE_HEIGHT,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: ZYNC.line,
    backgroundColor: ZYNC.surface,
  },
  canvasHost: {
    flex: 1,
    width: "100%",
    minHeight: MIN_STAGE_HEIGHT,
    paddingTop: 36,
    paddingBottom: 28,
  },
  topOverlay: {
    position: "absolute",
    left: 16,
    right: 16,
    top: 12,
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
  },
  pill: {
    flexDirection: "row",
    borderRadius: 999,
    borderWidth: 1,
    borderColor: ZYNC.line,
    backgroundColor: ZYNC.obsidian,
    padding: 3,
  },
  pillBtn: {
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  pillBtnActive: {
    backgroundColor: "rgba(255,92,0,0.18)",
  },
  pillLabel: {
    ...TYPE.satoshiBold,
    fontSize: 10,
    letterSpacing: 1,
    textTransform: "uppercase",
    color: ZYNC.ghost,
  },
  pillLabelActive: {
    color: ZYNC.orange,
  },
  bottomOverlay: {
    position: "absolute",
    left: 16,
    right: 16,
    bottom: 12,
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
  },
  captionRow: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingRight: 12,
  },
  captionSpacer: {
    flex: 1,
  },
  caption: {
    ...TYPE.satoshi,
    flex: 1,
    fontSize: 11,
    lineHeight: 16,
    color: ZYNC.ghost,
  },
  tapHint: {
    ...TYPE.satoshiBold,
    fontSize: 10,
    letterSpacing: 1,
    textTransform: "uppercase",
    color: ZYNC.ghost,
  },
  legend: {
    gap: 4,
  },
  legendRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  legendDot: {
    height: 6,
    width: 6,
    borderRadius: 3,
  },
  legendLabel: {
    ...TYPE.satoshiBold,
    fontSize: 10,
    letterSpacing: 1,
    textTransform: "uppercase",
    color: ZYNC.ghost,
  },
});
