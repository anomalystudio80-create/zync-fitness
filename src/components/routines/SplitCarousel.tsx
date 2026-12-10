import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, View, useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from "react-native-reanimated";

import { Text } from "@/components/ui/ScaledText";
import { Body } from "@/components/ui/Typography";
import { TYPE } from "@/lib/fonts";
import {
  SPLIT_OPTIONS,
  splitDayBlueprints,
  type SplitKind,
} from "@/lib/routines";
import { UI, ZYNC } from "@/lib/theme";
import { t } from "@/i18n";

import { SplitMusclePreview } from "./SplitMusclePreview";

const GAP = 14;

type Props = {
  selected: SplitKind;
  onSelect: (kind: SplitKind) => void;
  /** When true, cards still swipe but look locked (free browse). */
  locked?: boolean;
};

export function SplitCarousel({ selected, onSelect, locked = false }: Props) {
  const { width: screenW } = useWindowDimensions();
  const cardW = Math.min(300, Math.round(screenW * 0.78));
  const step = cardW + GAP;
  const side = Math.max(16, (screenW - cardW) / 2);
  const scrollX = useSharedValue(0);
  const listRef = useRef<Animated.ScrollView>(null);
  const [index, setIndex] = useState(() =>
    Math.max(0, SPLIT_OPTIONS.findIndex((row) => row.kind === selected)),
  );

  const kinds = useMemo(() => SPLIT_OPTIONS.map((row) => row.kind), []);

  useEffect(() => {
    const next = Math.max(0, kinds.indexOf(selected));
    setIndex(next);
    requestAnimationFrame(() => {
      listRef.current?.scrollTo({ x: next * step, animated: false });
      scrollX.value = next * step;
    });
  }, [kinds, scrollX, selected, step]);

  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollX.value = event.contentOffset.x;
    },
  });

  const onMomentumEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = Math.round(event.nativeEvent.contentOffset.x / step);
    const clamped = Math.max(0, Math.min(kinds.length - 1, next));
    setIndex(clamped);
    const kind = kinds[clamped];
    if (kind && kind !== selected) onSelect(kind);
  };

  return (
    <View testID="split-carousel">
      <Animated.ScrollView
        ref={listRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        decelerationRate="fast"
        snapToInterval={step}
        snapToAlignment="start"
        disableIntervalMomentum
        contentContainerStyle={{ paddingHorizontal: side, gap: GAP }}
        onScroll={onScroll}
        scrollEventThrottle={16}
        onMomentumScrollEnd={onMomentumEnd}
      >
        {kinds.map((kind, i) => (
          <CarouselCard
            key={kind}
            kind={kind}
            index={i}
            cardW={cardW}
            step={step}
            scrollX={scrollX}
            focused={i === index}
            locked={locked}
            onPress={() => {
              listRef.current?.scrollTo({ x: i * step, animated: true });
              onSelect(kind);
              setIndex(i);
            }}
          />
        ))}
      </Animated.ScrollView>

      <View style={styles.dots} accessibilityRole="adjustable">
        {kinds.map((kind, i) => (
          <View key={kind} style={[styles.dot, i === index && styles.dotOn]} />
        ))}
      </View>
    </View>
  );
}

function CarouselCard({
  kind,
  index,
  cardW,
  step,
  scrollX,
  focused,
  locked,
  onPress,
}: {
  kind: SplitKind;
  index: number;
  cardW: number;
  step: number;
  scrollX: SharedValue<number>;
  focused: boolean;
  locked: boolean;
  onPress: () => void;
}) {
  const days = useMemo(() => splitDayBlueprints(kind), [kind]);
  const option = SPLIT_OPTIONS.find((row) => row.kind === kind)!;

  const anim = useAnimatedStyle(() => {
    const center = index * step;
    const dist = Math.abs(scrollX.value - center);
    const scale = interpolate(dist, [0, step], [1, 0.88], Extrapolation.CLAMP);
    const opacity = interpolate(dist, [0, step], [1, 0.42], Extrapolation.CLAMP);
    return {
      transform: [{ scale }],
      opacity,
    };
  });

  return (
    <Animated.View style={[{ width: cardW }, anim]}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected: focused }}
        onPress={onPress}
        style={[styles.card, focused && styles.cardOn]}
      >
        <Text style={styles.title}>{t(`routines.splits.${kind}`)}</Text>
        <Body style={styles.days}>
          {t("routines.daysPerWeekShort", { count: option.defaultDays })}
        </Body>
        <Body style={styles.desc} numberOfLines={2}>
          {t(`routines.splits.${kind}Desc`)}
        </Body>
        <SplitMusclePreview kind={kind} active={focused} width={cardW - 48} height={168} />
        <View style={styles.breakdown}>
          {days.slice(0, 4).map((day, dayIndex) => (
            <Text key={`${kind}-${day.name}`} style={styles.dayLine} numberOfLines={1}>
              {t("routines.dayLine", { n: dayIndex + 1, name: day.name })}
            </Text>
          ))}
          {days.length > 4 ? (
            <Text style={styles.dayLine}>+{days.length - 4}</Text>
          ) : null}
        </View>
        {locked ? <View style={styles.lockWash} pointerEvents="none" /> : null}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: UI.radius.card,
    borderWidth: 1,
    borderColor: UI.cardBorder,
    backgroundColor: ZYNC.surface,
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 16,
    minHeight: 420,
  },
  cardOn: {
    borderColor: UI.orangeLine,
    backgroundColor: UI.orangeTint,
  },
  title: { ...TYPE.clash, fontSize: 26, color: ZYNC.ink },
  days: { marginTop: 4, fontSize: 13, color: ZYNC.orange },
  desc: { marginTop: 8, fontSize: 14, lineHeight: 20, color: ZYNC.ghost, minHeight: 40 },
  breakdown: { marginTop: 12, gap: 4 },
  dayLine: { ...TYPE.satoshi, fontSize: 13, color: ZYNC.ink },
  dots: {
    marginTop: 16,
    flexDirection: "row",
    justifyContent: "center",
    gap: 7,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: UI.cardBorder,
  },
  dotOn: { backgroundColor: ZYNC.orange, width: 18 },
  lockWash: {
    ...StyleSheet.absoluteFill,
    borderRadius: UI.radius.card,
    backgroundColor: "transparent",
  },
});
