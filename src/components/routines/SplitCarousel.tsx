import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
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
  splitDayLabel,
  type SplitKind,
} from "@/lib/routines";
import { UI, ZYNC } from "@/lib/theme";
import { t } from "@/i18n";

import { SplitMusclePreview } from "./SplitMusclePreview";

const GAP = 12;

type Props = {
  selected: SplitKind;
  onSelect: (kind: SplitKind) => void;
  /** When true, cards still swipe but look locked (free browse). */
  locked?: boolean;
  /** Screenshot helper: start scrolled halfway between cards. */
  midSwipe?: boolean;
};

export function SplitCarousel({ selected, onSelect, locked = false, midSwipe = false }: Props) {
  const { width: screenW } = useWindowDimensions();
  // ~64% focused card → ~18% peek each side (Pedro sketch).
  const cardW = Math.min(280, Math.round(screenW * 0.64));
  const step = cardW + GAP;
  const side = Math.max(12, (screenW - cardW) / 2);
  const scrollX = useSharedValue(0);
  const listRef = useRef<Animated.ScrollView>(null);
  const [index, setIndex] = useState(() =>
    Math.max(0, SPLIT_OPTIONS.findIndex((row) => row.kind === selected)),
  );

  const kinds = useMemo(() => SPLIT_OPTIONS.map((row) => row.kind), []);

  useEffect(() => {
    const next = Math.max(0, kinds.indexOf(selected));
    setIndex(next);
    const x = midSwipe ? next * step + step * 0.45 : next * step;
    requestAnimationFrame(() => {
      listRef.current?.scrollTo({ x, animated: false });
      scrollX.value = x;
    });
  }, [kinds, midSwipe, scrollX, selected, step]);

  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollX.value = event.contentOffset.x;
    },
  });

  const onMomentumEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (midSwipe) return;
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
        snapToInterval={midSwipe ? undefined : step}
        snapToAlignment="start"
        disableIntervalMomentum={!midSwipe}
        contentContainerStyle={{ paddingHorizontal: side, gap: GAP }}
        onScroll={onScroll}
        scrollEventThrottle={16}
        onMomentumScrollEnd={onMomentumEnd}
        testID="split-carousel-scroll"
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
  const [dayIndex, setDayIndex] = useState(0);
  const onDayIndexChange = useCallback((next: number) => {
    setDayIndex(next);
  }, []);

  const anim = useAnimatedStyle(() => {
    const center = index * step;
    const dist = Math.abs(scrollX.value - center);
    const scale = interpolate(dist, [0, step], [1, 0.9], Extrapolation.CLAMP);
    const opacity = interpolate(dist, [0, step], [1, 0.5], Extrapolation.CLAMP);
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
        <Text style={styles.title} numberOfLines={1}>
          {t(`routines.splits.${kind}`)}
        </Text>
        <Body style={styles.days}>
          {t("routines.daysPerWeekShort", { count: option.defaultDays })}
        </Body>
        <Body style={styles.desc} numberOfLines={2}>
          {t(`routines.splits.${kind}Desc`)}
        </Body>
        <SplitMusclePreview
          kind={kind}
          active={focused}
          onDayIndexChange={focused ? onDayIndexChange : undefined}
          width={cardW - 36}
          height={Math.round((cardW - 36) * 1.28)}
        />
        <View style={styles.breakdown}>
          {days.map((day, dayIdx) => {
            const on = focused && dayIdx === dayIndex;
            return (
              <Text
                key={`${kind}-${day.id}`}
                style={[styles.dayLine, on && styles.dayLineOn]}
                numberOfLines={1}
              >
                {t("routines.dayLine", {
                  n: dayIdx + 1,
                  name: splitDayLabel(kind, day.id),
                })}
              </Text>
            );
          })}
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
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 14,
    minHeight: 460,
  },
  cardOn: {
    borderColor: "rgba(255,92,0,0.55)",
    backgroundColor: UI.orangeTint,
    shadowColor: ZYNC.orange,
    shadowOpacity: 0.35,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
  },
  title: { ...TYPE.clash, fontSize: 24, color: ZYNC.ink },
  days: { marginTop: 4, fontSize: 13, color: ZYNC.orange },
  desc: { marginTop: 8, fontSize: 13, lineHeight: 18, color: ZYNC.ghost, minHeight: 36 },
  breakdown: { marginTop: 12, gap: 5 },
  dayLine: {
    ...TYPE.satoshi,
    fontSize: 13,
    color: ZYNC.ghost,
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 8,
  },
  dayLineOn: {
    color: ZYNC.ink,
    backgroundColor: "rgba(255,92,0,0.16)",
    ...TYPE.satoshiBold,
  },
  dots: {
    marginTop: 14,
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
