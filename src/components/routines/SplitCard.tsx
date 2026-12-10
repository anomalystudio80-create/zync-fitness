import { useEffect } from "react";
import {
  Image,
  Platform,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";

import { Text } from "@/components/ui/ScaledText";
import { TYPE } from "@/lib/fonts";
import { EXPERIENCE_LABELS } from "@/lib/profilePrefs";
import {
  SPLIT_OPTIONS,
  WEEK_DAY_LETTERS,
  hexAlpha,
  splitDayBlueprints,
  splitDayLabel,
  splitVisual,
  type SplitKind,
} from "@/lib/routines";
import { t } from "@/i18n";

type Props = {
  kind: SplitKind;
  /** Full picker card vs compact paywall/peek card. */
  variant?: "full" | "compact";
  focused?: boolean;
  width: number;
  height?: number;
  /** Optional carousel scroll drivers for parallax. */
  scrollX?: SharedValue<number>;
  cardIndex?: number;
  step?: number;
  /**
   * Optional fixed scroll progress (card-relative) for mid-swipe screenshots when
   * Reanimated scrollX isn't driven by web scrollLeft.
   */
  swipeProgress?: number;
  style?: StyleProp<ViewStyle>;
  dimmed?: boolean;
};

/**
 * v5 split card — gradient, mascot breakout, ghost word, chips, week strip.
 * Text always sits on the deep panel, never on the bright gradient.
 */
export function SplitCard({
  kind,
  variant = "full",
  focused = true,
  width,
  height,
  scrollX,
  cardIndex = 0,
  step = 1,
  swipeProgress,
  style,
  dimmed = false,
}: Props) {
  const visual = splitVisual(kind);
  const option = SPLIT_OPTIONS.find((row) => row.kind === kind)!;
  const compact = variant === "compact";
  const cardH = height ?? (compact ? Math.round(width * 1.46) : Math.round(width * 1.76));
  const reduceMotion = useReducedMotion();

  const bob = useSharedValue(0);
  const halo = useSharedValue(0.35);

  useEffect(() => {
    if (reduceMotion || !focused || compact) {
      bob.value = 0;
      halo.value = 0.35;
      return;
    }
    bob.value = withRepeat(
      withSequence(
        withTiming(-6, { duration: 1400, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: 1400, easing: Easing.inOut(Easing.sin) }),
      ),
      -1,
      false,
    );
    halo.value = withRepeat(
      withSequence(
        withTiming(0.45, { duration: 1400, easing: Easing.inOut(Easing.sin) }),
        withTiming(0.3, { duration: 1400, easing: Easing.inOut(Easing.sin) }),
      ),
      -1,
      false,
    );
  }, [bob, compact, focused, halo, reduceMotion]);

  const forcedP = swipeProgress;

  const mascotParallax = useAnimatedStyle(() => {
    const p = forcedP !== undefined ? forcedP : scrollX ? scrollX.value / step - cardIndex : 0;
    const tx = reduceMotion ? 0 : interpolate(p, [-1, 0, 1], [-26, 0, 26], Extrapolation.CLAMP);
    const scale = interpolate(p, [-1, 0, 1], [0.92, 1, 0.92], Extrapolation.CLAMP);
    return {
      transform: [{ translateX: tx }, { translateY: bob.value }, { scale }],
    };
  });

  const ghostParallax = useAnimatedStyle(() => {
    const p = forcedP !== undefined ? forcedP : scrollX ? scrollX.value / step - cardIndex : 0;
    const tx = reduceMotion ? 0 : interpolate(p, [-1, 0, 1], [-60, 0, 60], Extrapolation.CLAMP);
    // Fade ghost off-center so mid-swipe never stacks twin words.
    const opacity = interpolate(Math.abs(p), [0, 0.3, 0.55], [1, 0.35, 0], Extrapolation.CLAMP);
    return { opacity, transform: [{ translateX: tx }] };
  });

  const metaFade = useAnimatedStyle(() => {
    // Only the near-center card shows chips/tagline — prevents mid-swipe text pileups.
    if (forcedP === undefined && !scrollX) return { opacity: focused ? 1 : 0 };
    const p = Math.abs(
      forcedP !== undefined ? forcedP : scrollX ? scrollX.value / step - cardIndex : 0,
    );
    return {
      opacity: interpolate(p, [0, 0.18, 0.35], [1, 0.2, 0], Extrapolation.CLAMP),
    };
  });

  const titleFade = useAnimatedStyle(() => {
    if (compact) return { opacity: 1 };
    if (forcedP === undefined && !scrollX) return { opacity: 1 };
    const p = Math.abs(
      forcedP !== undefined ? forcedP : scrollX ? scrollX.value / step - cardIndex : 0,
    );
    // Mid-swipe: hide titles once a card leaves center — no stacked / twin labels.
    return {
      opacity: interpolate(p, [0, 0.22, 0.4], [1, 0.15, 0], Extrapolation.CLAMP),
    };
  });

  const haloStyle = useAnimatedStyle(() => ({ opacity: halo.value }));

  const days = splitDayBlueprints(kind);
  const focusLine = days.map((day) => splitDayLabel(kind, day.id)).join(" • ");
  const title = t(`routines.splits.${kind}`);
  const tagline = t(`routines.splits.${kind}Tagline`);
  const levelLabel = EXPERIENCE_LABELS[option.level];
  const a11yDays = option.weekDays
    .map((d) => WEEK_DAY_LETTERS[d])
    .join(", ");

  const mascotW = Math.round(width * (compact && cardH < 220 ? 0.78 : 0.95));

  const radius = compact ? 28 : 34;
  // Paywall: break out of the card top, but stay clear of the subtitle on short cards.
  const tightPaywall = compact && cardH < 220;
  const breakout = compact
    ? Math.round(cardH * (tightPaywall ? 0.18 : 0.28))
    : Math.round(cardH * 0.2);
  const ghostSize = Math.min(width * 0.4, (width * 1.7) / Math.max(visual.ghostWord.length, 1));

  return (
    <View
      style={[
        styles.wrap,
        {
          width,
          height: cardH + breakout,
          shadowColor: "#000",
          marginTop: -breakout,
        },
        style,
      ]}
      accessibilityLabel={t("routines.splitA11y", {
        name: title,
        days: option.defaultDays,
        level: levelLabel,
        minutes: option.sessionMinutes,
        week: a11yDays,
      })}
    >
      <View
        style={[
          styles.card,
          {
            marginTop: breakout,
            height: cardH,
            borderRadius: radius,
          },
        ]}
      >
        <View style={[styles.clip, { borderRadius: radius }]}>
          <LinearGradient
            colors={[visual.a, visual.b, visual.deep]}
            locations={[0, 0.52, 1]}
            start={{ x: 0.15, y: 0 }}
            end={{ x: 0.85, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          <LinearGradient
            colors={["rgba(255,255,255,0.28)", "transparent"]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.shine}
          />
          <LinearGradient
            colors={["transparent", hexAlpha(visual.deep, 0.55), visual.deep]}
            locations={[0, 0.35, 1]}
            style={styles.deepPanel}
          />
          <View style={[styles.deepGlow, { backgroundColor: hexAlpha(visual.b, 0.28) }]} />

          <Animated.View style={[styles.ghostWrap, ghostParallax]} pointerEvents="none">
            {/*
              Clip at the card edge — never ellipsize ("ARN...").
              Avoid numberOfLines on web (RN-web maps it to text-overflow:ellipsis).
              Native uses ellipsizeMode="clip" (iOS) / overflow hidden parent (Android).
            */}
            <Text
              style={[styles.ghost, { fontSize: ghostSize, width: width * 1.55, marginLeft: -width * 0.275 }]}
              {...(Platform.OS === "web"
                ? {}
                : { numberOfLines: 1 as const, ellipsizeMode: "clip" as const })}
            >
              {visual.ghostWord}
            </Text>
          </Animated.View>

          <Animated.View style={[styles.halo, haloStyle]} pointerEvents="none" />
        </View>

        <View style={[styles.textBlock, compact && styles.textBlockCompact]} pointerEvents="none">
          <Animated.View style={titleFade}>
            <Text
              style={[styles.name, compact && styles.nameCompact, title.length > 11 && { fontSize: compact ? 20 : 29 }]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
            >
              {title}
            </Text>
          </Animated.View>
          {/* Full cards: meta only near center so mid-swipe never stacks copy. */}
          {!compact ? (
            <Animated.View style={metaFade}>
              <Text style={styles.tagline} numberOfLines={1}>
                {tagline}
              </Text>
              <View style={styles.chips}>
                <Chip icon="calendar-month-outline" label={t("routines.daysChip", { count: option.defaultDays })} />
                <Chip icon="signal-cellular-2" label={levelLabel} />
                <Chip icon="clock-outline" label={t("routines.metaMinutes", { count: option.sessionMinutes })} />
              </View>
              <WeekStrip
                accentA={visual.a}
                accentB={visual.b}
                training={option.weekDays}
                active={focused}
              />
              <Text style={styles.focus} numberOfLines={1}>
                {focusLine}
              </Text>
            </Animated.View>
          ) : null}
        </View>

        {dimmed ? <View style={[styles.dim, { borderRadius: radius }]} pointerEvents="none" /> : null}
      </View>

      {/* Mascot sits above the clipped card so it can break the top edge. */}
      <Animated.View
        style={[
          styles.mascotWrap,
          {
            top: Math.round(breakout * (tightPaywall ? 0.08 : compact ? -0.28 : 0.05)),
            width: mascotW,
            left: (width - mascotW) / 2,
            height: Math.round(cardH * (tightPaywall ? 0.68 : compact ? 0.82 : 0.62)),
          },
          mascotParallax,
        ]}
        pointerEvents="none"
      >
        <Image source={visual.mascot} style={styles.mascot} resizeMode="contain" />
      </Animated.View>
    </View>
  );
}

function Chip({
  icon,
  label,
}: {
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  label: string;
}) {
  return (
    <View style={styles.chip}>
      <MaterialCommunityIcons name={icon} size={13} color="rgba(255,255,255,0.92)" />
      <Text style={styles.chipText} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

function WeekStrip({
  accentA,
  accentB,
  training,
  active,
}: {
  accentA: string;
  accentB: string;
  training: readonly number[];
  active: boolean;
}) {
  const reduceMotion = useReducedMotion();
  const set = new Set(training);
  return (
    <View style={styles.week}>
      {WEEK_DAY_LETTERS.map((letter, i) => (
        <DayPill
          key={letter}
          letter={letter}
          on={set.has(i)}
          accentA={accentA}
          accentB={accentB}
          index={i}
          active={active}
          reduceMotion={!!reduceMotion}
        />
      ))}
    </View>
  );
}

function DayPill({
  letter,
  on,
  accentA,
  accentB,
  index,
  active,
  reduceMotion,
}: {
  letter: string;
  on: boolean;
  accentA: string;
  accentB: string;
  index: number;
  active: boolean;
  reduceMotion: boolean;
}) {
  const scale = useSharedValue(1);
  useEffect(() => {
    if (!active || reduceMotion || !on) {
      scale.value = 1;
      return;
    }
    scale.value = 0.6;
    scale.value = withDelay(index * 50, withSpring(1, { damping: 12, stiffness: 180 }));
  }, [active, index, on, reduceMotion, scale]);

  const anim = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  if (on) {
    return (
      <Animated.View style={anim}>
        <LinearGradient
          colors={[accentA, accentB]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[
            styles.pill,
            {
              shadowColor: accentA,
              shadowOpacity: 0.55,
              shadowRadius: 8,
              shadowOffset: { width: 0, height: 4 },
            },
          ]}
        >
          <Text style={styles.pillOnText}>{letter}</Text>
        </LinearGradient>
      </Animated.View>
    );
  }
  return (
    <View style={[styles.pill, styles.pillOff]}>
      <Text style={styles.pillOffText}>{letter}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    shadowOpacity: 0.45,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 22 },
    elevation: 12,
  },
  card: {
    backgroundColor: "transparent",
    overflow: "visible",
  },
  clip: {
    ...StyleSheet.absoluteFill,
    overflow: "hidden",
  },
  shine: {
    position: "absolute",
    top: 0,
    left: 0,
    width: "70%",
    height: "45%",
  },
  deepPanel: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: "54%",
  },
  deepGlow: {
    position: "absolute",
    left: "8%",
    right: "8%",
    bottom: -28,
    height: 96,
    borderRadius: 999,
    opacity: 0.45,
  },
  ghostWrap: {
    position: "absolute",
    top: "5%",
    left: 0,
    right: 0,
    overflow: "hidden",
    alignItems: "center",
  },
  ghost: {
    ...TYPE.clash,
    color: "transparent",
    letterSpacing: 2,
    textAlign: "center",
    ...(Platform.OS === "web"
      ? ({
          WebkitTextStrokeWidth: 1.5,
          WebkitTextStrokeColor: "rgba(255,255,255,0.22)",
          overflow: "visible",
          textOverflow: "clip",
          whiteSpace: "nowrap",
        } as object)
      : {
          textShadowColor: "rgba(255,255,255,0.22)",
          textShadowOffset: { width: 0, height: 0 },
          textShadowRadius: 1.5,
          color: "rgba(255,255,255,0.08)",
        }),
  },
  halo: {
    position: "absolute",
    alignSelf: "center",
    top: "8%",
    width: "88%",
    aspectRatio: 1,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.12)",
  },
  mascotWrap: {
    position: "absolute",
    zIndex: 6,
  },
  mascot: {
    width: "100%",
    height: "100%",
  },
  textBlock: {
    position: "absolute",
    left: 20,
    right: 20,
    bottom: 18,
    zIndex: 4,
  },
  textBlockCompact: {
    left: 14,
    right: 14,
    bottom: 14,
  },
  name: {
    ...TYPE.clash,
    fontSize: 34,
    color: "#FFFFFF",
    letterSpacing: -0.4,
  },
  nameCompact: {
    fontSize: 22,
  },
  tagline: {
    ...TYPE.satoshi,
    marginTop: 4,
    fontSize: 13.5,
    color: "rgba(255,255,255,0.78)",
  },
  chips: {
    marginTop: 10,
    flexDirection: "row",
    flexWrap: "nowrap",
    gap: 6,
  },
  chip: {
    height: 28,
    borderRadius: 14,
    paddingHorizontal: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "rgba(255,255,255,0.14)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.18)",
    ...(Platform.OS === "ios" ? { overflow: "hidden" as const } : null),
  },
  chipText: {
    ...TYPE.satoshiBold,
    fontSize: 12,
    color: "rgba(255,255,255,0.95)",
    maxWidth: 88,
  },
  week: {
    marginTop: 12,
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 4,
  },
  pill: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  pillOff: {
    backgroundColor: "rgba(255,255,255,0.08)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
  },
  pillOnText: {
    ...TYPE.satoshiBold,
    fontSize: 11,
    color: "#FFFFFF",
  },
  pillOffText: {
    ...TYPE.satoshiBold,
    fontSize: 11,
    color: "rgba(255,255,255,0.75)",
  },
  focus: {
    ...TYPE.satoshi,
    marginTop: 10,
    fontSize: 12,
    color: "rgba(255,255,255,0.7)",
  },
  dim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(18,19,26,0.38)",
    borderRadius: 34,
    zIndex: 5,
  },
});
