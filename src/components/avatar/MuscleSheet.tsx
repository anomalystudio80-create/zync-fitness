import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useEffect } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  useAnimatedProps,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle } from "react-native-svg";

import { Text } from "@/components/ui/ScaledText";
import {
  bandLabel,
  lastTrainedLabel,
  readyInLabel,
  tipLabel,
  type MuscleDetail,
} from "@/lib/bodyMap";
import { TYPE } from "@/lib/fonts";
import { haptics } from "@/lib/haptics";
import { BODY_GLASS, heatPaint } from "@/lib/heat";
import type { MuscleGroup } from "@/lib/muscles";
import {
  formatRecoveryLine,
  formatVolumeLine,
  type MuscleInsight,
} from "@/lib/muscleIntelligence/insights";
import { UI, ZYNC } from "@/lib/theme";
import { t } from "@/i18n";

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

type MuscleSheetProps = {
  detail: MuscleDetail;
  insights?: MuscleInsight[];
  onClose: () => void;
  onMarkSore: (muscles: MuscleGroup[]) => void;
  onMarkRecovered: (muscles: MuscleGroup[]) => void;
  onTargetToday: (muscles: MuscleGroup[]) => void;
};

/**
 * Inline detail for a tapped muscle group, shown under the body so the lifted
 * muscle stays visible: recovery ring, last session, ready-in, one suggestion,
 * then the three coach actions. Stays open after an action so the colour change
 * on the body and the new numbers are the confirmation.
 */
export function MuscleSheet({
  detail,
  insights = [],
  onClose,
  onMarkSore,
  onMarkRecovered,
  onTargetToday,
}: MuscleSheetProps) {
  const accent = bandAccent(detail.fatigue);

  const act = (handler: (muscles: MuscleGroup[]) => void) => {
    haptics.success();
    handler(detail.muscles);
  };

  return (
    <Animated.View entering={FadeInDown.duration(260)} style={styles.panel}>
      <View style={styles.head}>
        <RecoveryRing recovery={detail.recovery} color={accent} />
        <View style={styles.headText}>
          <Text style={[styles.band, { color: accent }]}>{bandLabel(detail.band)}</Text>
          <Text accessibilityRole="header" numberOfLines={1} style={styles.title}>
            {detail.label}
          </Text>
          {detail.members.length > 0 ? (
            <Text numberOfLines={1} style={styles.members}>
              {detail.members.map((member) => `${member.label} ${member.recovery}%`).join(" · ")}
            </Text>
          ) : null}
          {detail.targeted ? (
            <View style={styles.planChip}>
              <MaterialCommunityIcons name="target" size={11} color={BODY_GLASS.cyan} />
              <Text style={styles.planLabel}>{t("muscleSheet.inPlan")}</Text>
            </View>
          ) : null}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("muscleSheet.dismiss")}
          hitSlop={10}
          onPress={onClose}
          style={({ pressed }) => [styles.close, pressed && { opacity: 0.7 }]}
        >
          <MaterialCommunityIcons name="close" size={16} color={ZYNC.ghost} />
        </Pressable>
      </View>

      <View style={styles.stats}>
        <Stat label={t("muscleSheet.lastTrained")} value={lastTrainedLabel(detail.lastTrained)} />
        <View style={styles.statDivider} />
        <Stat label={t("muscleSheet.readyIn")} value={readyInLabel(detail)} accent={detail.hoursUntilReady > 0 ? accent : undefined} />
      </View>

      {insights.length > 0 ? (
        <View style={styles.insightBlock} testID="mi-muscle-insight">
          {insights.map((insight) => (
            <View key={insight.muscle_group} style={styles.insightRow}>
              {insights.length > 1 ? (
                <Text style={styles.insightMuscle}>{t(`labels.muscle.${insight.muscle_group}`)}</Text>
              ) : null}
              <Text style={styles.insightLine}>{formatVolumeLine(insight)}</Text>
              <Text style={styles.insightLine}>{formatRecoveryLine(insight)}</Text>
            </View>
          ))}
        </View>
      ) : null}

      <Animated.View key={detail.tip} entering={FadeIn.duration(200)} style={styles.tipRow}>
        <MaterialCommunityIcons name="lightning-bolt" size={14} color={ZYNC.orange} />
        <Text style={styles.tip}>{tipLabel(detail.tip)}</Text>
      </Animated.View>

      <View style={styles.actions}>
        <ActionButton
          icon="fire"
          label={t("muscleSheet.soreShort")}
          a11yLabel={t("muscleSheet.sore")}
          hint={t("muscleSheet.soreHint")}
          tint={ZYNC.orange}
          onPress={() => act(onMarkSore)}
        />
        <ActionButton
          icon="snowflake"
          label={t("muscleSheet.recoveredShort")}
          a11yLabel={t("muscleSheet.recovered")}
          hint={t("muscleSheet.recoveredHint")}
          tint={BODY_GLASS.frost}
          onPress={() => act(onMarkRecovered)}
        />
        <ActionButton
          icon="target"
          label={t("muscleSheet.targetShort")}
          a11yLabel={t("muscleSheet.target")}
          hint={t("muscleSheet.targetHint")}
          tint={BODY_GLASS.cyan}
          onPress={() => act(onTargetToday)}
        />
      </View>
      <Text style={styles.body}>{t("muscleSheet.body")}</Text>
    </Animated.View>
  );
}

/** Ring and kicker colour: the ramp's own hue at full strength (cool when ready). */
function bandAccent(fatigue: number): string {
  return heatPaint(fatigue).color;
}

function RecoveryRing({ recovery, color }: { recovery: number; color: string }) {
  const reduceMotion = useReducedMotion();
  const size = 58;
  const stroke = 5;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const progress = useSharedValue(reduceMotion ? recovery / 100 : 0);

  useEffect(() => {
    const next = recovery / 100;
    progress.value = reduceMotion ? next : withTiming(next, { duration: 600, easing: Easing.out(Easing.cubic) });
  }, [progress, recovery, reduceMotion]);

  const arcProps = useAnimatedProps(() => ({
    strokeDashoffset: circumference * (1 - progress.value),
  }));

  return (
    <View
      accessible
      accessibilityLabel={`${t("muscleSheet.recovery")} ${recovery} %`}
      style={{ width: size, height: size }}
    >
      <Svg width={size} height={size} style={{ transform: [{ rotate: "-90deg" }] }}>
        <Circle cx={size / 2} cy={size / 2} r={radius} stroke={UI.surface2} strokeWidth={stroke} fill="none" />
        <AnimatedCircle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${circumference} ${circumference}`}
          animatedProps={arcProps}
          fill="none"
        />
      </Svg>
      <View style={[StyleSheet.absoluteFill, styles.ringCenter]}>
        <Text style={styles.ringValue}>
          {recovery}
          <Text style={styles.ringUnit}>%</Text>
        </Text>
      </View>
    </View>
  );
}

function Stat({ label, value, accent }: { label: string; value: string; accent?: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text numberOfLines={1} style={[styles.statValue, accent ? { color: accent } : null]}>
        {value}
      </Text>
    </View>
  );
}

function ActionButton({
  icon,
  label,
  a11yLabel,
  hint,
  tint,
  onPress,
}: {
  icon: "fire" | "snowflake" | "target";
  label: string;
  a11yLabel: string;
  hint: string;
  tint: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11yLabel}
      accessibilityHint={hint}
      onPress={onPress}
      style={({ pressed }) => [styles.action, pressed && styles.actionPressed]}
    >
      <View style={[styles.actionIcon, { backgroundColor: `${tint}22` }]}>
        <MaterialCommunityIcons name={icon} size={16} color={tint} />
      </View>
      <Text numberOfLines={1} style={styles.actionLabel}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  panel: {
    gap: 12,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: UI.cardBorder,
    backgroundColor: UI.sunken,
    padding: 14,
  },
  head: { flexDirection: "row", alignItems: "center", gap: 12 },
  headText: { flex: 1, minWidth: 0 },
  band: {
    ...TYPE.satoshiBold,
    fontSize: 10,
    letterSpacing: 1.2,
    textTransform: "uppercase",
  },
  title: { ...TYPE.clash, marginTop: 1, fontSize: 22, lineHeight: 27, letterSpacing: -0.4, color: ZYNC.ink },
  members: { ...TYPE.satoshiBold, marginTop: 2, fontSize: 12, color: ZYNC.ghost },
  planChip: {
    marginTop: 4,
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 4,
    borderRadius: 999,
    backgroundColor: "rgba(63,217,245,0.14)",
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  planLabel: { ...TYPE.satoshiBold, fontSize: 10, letterSpacing: 0.4, color: BODY_GLASS.cyan },
  close: {
    height: 30,
    width: 30,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 15,
    backgroundColor: UI.glassFill,
  },
  ringCenter: { alignItems: "center", justifyContent: "center" },
  ringValue: { ...TYPE.clash, fontSize: 16, color: ZYNC.ink },
  ringUnit: { ...TYPE.satoshiBold, fontSize: 10, color: ZYNC.ghost },
  stats: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 14,
    backgroundColor: UI.panel,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  insightBlock: {
    gap: 8,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(10,132,255,0.28)",
    backgroundColor: "rgba(10,132,255,0.08)",
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  insightRow: { gap: 2 },
  insightMuscle: {
    ...TYPE.satoshiBold,
    fontSize: 10,
    letterSpacing: 1,
    textTransform: "uppercase",
    color: ZYNC.steel,
  },
  insightLine: { ...TYPE.satoshiBold, fontSize: 13, lineHeight: 18, color: ZYNC.ink },
  stat: { flex: 1, minWidth: 0 },
  statDivider: { width: 1, alignSelf: "stretch", marginHorizontal: 12, backgroundColor: ZYNC.line },
  statLabel: {
    ...TYPE.satoshiBold,
    fontSize: 10,
    letterSpacing: 1,
    textTransform: "uppercase",
    color: ZYNC.ghost,
  },
  statValue: { ...TYPE.satoshiBold, marginTop: 3, fontSize: 15, color: ZYNC.ink },
  tipRow: { flexDirection: "row", alignItems: "flex-start", gap: 6 },
  tip: { ...TYPE.satoshi, flex: 1, fontSize: 13, lineHeight: 18, color: UI.softInk },
  actions: { flexDirection: "row", gap: 8 },
  action: {
    flex: 1,
    minHeight: 64,
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: UI.radius.row,
    borderWidth: 1,
    borderColor: UI.cardBorder,
    backgroundColor: UI.surface2,
    paddingHorizontal: 6,
    paddingVertical: 10,
  },
  actionPressed: { opacity: 0.8, transform: [{ scale: 0.97 }] },
  actionIcon: { height: 28, width: 28, alignItems: "center", justifyContent: "center", borderRadius: 9 },
  actionLabel: { ...TYPE.satoshiBold, fontSize: 12, color: ZYNC.ink },
  body: { ...TYPE.satoshi, fontSize: 11, lineHeight: 15, color: ZYNC.ghost },
});
