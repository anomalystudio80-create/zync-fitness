import { useEffect, useMemo, useRef, useState } from "react";
import {
  Platform,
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

import {
  SPLIT_OPTIONS,
  splitVisual,
  type SplitKind,
} from "@/lib/routines";

import { SplitCard } from "./SplitCard";

const GAP = 24;

type Props = {
  selected: SplitKind;
  onSelect: (kind: SplitKind) => void;
  /** When true, cards still swipe but look locked (free browse). */
  locked?: boolean;
  /** Screenshot helper: start scrolled halfway between cards. */
  midSwipe?: boolean;
  /** Drive ScreenBackground crossfade (0 = current, →1 toward neighbor). */
  onBackdrop?: (state: {
    kind: SplitKind;
    nextKind: SplitKind;
    blend: SharedValue<number>;
  }) => void;
};

export function SplitCarousel({ selected, onSelect, locked = false, midSwipe = false, onBackdrop }: Props) {
  const { width: screenW } = useWindowDimensions();
  // Brief: center card ~276 on 390 → ~71%.
  const cardW = Math.min(276, Math.round(screenW * 0.71));
  const cardH = Math.round(cardW * 1.76);
  const step = cardW + GAP;
  const side = Math.max(12, (screenW - cardW) / 2);
  const scrollX = useSharedValue(0);
  const blend = useSharedValue(0);
  const listRef = useRef<Animated.ScrollView>(null);
  const kinds = useMemo(() => SPLIT_OPTIONS.map((row) => row.kind), []);
  const [index, setIndex] = useState(() => Math.max(0, kinds.indexOf(selected)));

  const scrollToSelected = (animated: boolean) => {
    const next = Math.max(0, kinds.indexOf(selected));
    setIndex(next);
    const x = midSwipe ? next * step + step * 0.45 : next * step;
    listRef.current?.scrollTo({ x, y: 0, animated });
    scrollX.value = x;
    blend.value = midSwipe ? 0.45 : 0;
    if (Platform.OS === "web" && typeof document !== "undefined") {
      const el = document.querySelector('[data-testid="split-carousel-scroll"]') as HTMLElement | null;
      if (el) el.scrollLeft = x;
    }
  };

  useEffect(() => {
    scrollToSelected(false);
    const t1 = setTimeout(() => scrollToSelected(false), 32);
    const t2 = setTimeout(() => scrollToSelected(false), 180);
    const t3 = setTimeout(() => scrollToSelected(false), 400);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kinds, midSwipe, selected, step]);

  useEffect(() => {
    if (!onBackdrop) return;
    const kind = kinds[index] ?? selected;
    const nextKind = kinds[Math.min(kinds.length - 1, index + 1)] ?? kind;
    onBackdrop({ kind, nextKind, blend });
  }, [blend, index, kinds, onBackdrop, selected]);

  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollX.value = event.contentOffset.x;
      const raw = event.contentOffset.x / step;
      const base = Math.floor(raw);
      blend.value = Math.min(1, Math.max(0, raw - base));
    },
  });

  const onMomentumEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (midSwipe) return;
    const next = Math.round(event.nativeEvent.contentOffset.x / step);
    const clamped = Math.max(0, Math.min(kinds.length - 1, next));
    setIndex(clamped);
    blend.value = 0;
    const kind = kinds[clamped];
    if (kind && kind !== selected) onSelect(kind);
  };

  const accent = splitVisual(kinds[index] ?? selected).a;
  const breakout = Math.round(cardH * 0.2);
  const initialX = Math.max(0, kinds.indexOf(selected)) * step + (midSwipe ? step * 0.45 : 0);

  return (
    <View testID="split-carousel" style={{ marginTop: 4 }}>
      <Animated.ScrollView
        ref={listRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        decelerationRate="fast"
        snapToInterval={midSwipe ? undefined : step}
        snapToAlignment="start"
        disableIntervalMomentum={!midSwipe}
        contentOffset={{ x: initialX, y: 0 }}
        contentContainerStyle={{
          paddingHorizontal: side,
          paddingTop: breakout,
          paddingBottom: 8,
        }}
        onScroll={onScroll}
        scrollEventThrottle={16}
        onMomentumScrollEnd={onMomentumEnd}
        onContentSizeChange={() => scrollToSelected(false)}
        accessibilityRole="adjustable"
        testID="split-carousel-scroll"
      >
        {kinds.map((kind, i) => (
          <CarouselItem
            key={kind}
            kind={kind}
            index={i}
            cardW={cardW}
            cardH={cardH}
            step={step}
            gap={GAP}
            isLast={i === kinds.length - 1}
            scrollX={scrollX}
            focused={midSwipe ? false : i === index}
            locked={locked}
            forceScrollProgress={
              midSwipe
                ? i === index
                  ? 0.45
                  : i === index + 1
                    ? -0.55
                    : i < index
                      ? -1.2
                      : 1.2
                : undefined
            }
            onPress={() => {
              listRef.current?.scrollTo({ x: i * step, animated: true });
              onSelect(kind);
              setIndex(i);
              blend.value = 0;
            }}
          />
        ))}
      </Animated.ScrollView>

      <View style={styles.dots}>
        {kinds.map((kind, i) => (
          <View
            key={kind}
            style={[
              styles.dot,
              i === index && [styles.dotOn, { backgroundColor: accent }],
            ]}
          />
        ))}
      </View>
    </View>
  );
}

function CarouselItem({
  kind,
  index,
  cardW,
  cardH,
  step,
  gap,
  isLast,
  scrollX,
  focused,
  locked,
  forceScrollProgress,
  onPress,
}: {
  kind: SplitKind;
  index: number;
  cardW: number;
  cardH: number;
  step: number;
  gap: number;
  isLast: boolean;
  scrollX: SharedValue<number>;
  focused: boolean;
  locked: boolean;
  /** Screenshot helper when web scrollLeft doesn't drive Reanimated scrollX. */
  forceScrollProgress?: number;
  onPress: () => void;
}) {
  const anim = useAnimatedStyle(() => {
    // Prefer live scroll; mid-swipe screenshots also pass forceScrollProgress.
    const p = forceScrollProgress ?? scrollX.value / step - index;
    const scale = interpolate(p, [-1, 0, 1], [0.86, 1, 0.86], Extrapolation.CLAMP);
    const translateY = interpolate(p, [-1, 0, 1], [10, 0, 10], Extrapolation.CLAMP);
    // Soften neighbors without collapsing layout spacing (scale alone keeps slot width).
    const opacity = interpolate(p, [-1, 0, 1], [0.55, 1, 0.55], Extrapolation.CLAMP);
    return {
      transform: [{ scale }, { translateY }],
      opacity,
    };
  });

  // Mid-swipe screenshot path: static style so web captures don't depend on Reanimated scrollX.
  const forced =
    forceScrollProgress === undefined
      ? null
      : {
          transform: [
            {
              scale: midSwipeLerp(forceScrollProgress, [-1, 0, 1], [0.86, 1, 0.86]),
            },
            {
              translateY: midSwipeLerp(forceScrollProgress, [-1, 0, 1], [10, 0, 10]),
            },
          ],
          opacity: midSwipeLerp(forceScrollProgress, [-1, 0, 1], [0.55, 1, 0.55]),
        };

  // Mid-swipe / neighbor: keep spacing; only near-center card stays bright.
  const nearCenter =
    forceScrollProgress !== undefined
      ? Math.abs(forceScrollProgress) < 0.42
      : focused;

  return (
    <Animated.View style={[{ width: cardW, marginRight: isLast ? 0 : gap }, forced ?? anim]}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected: focused }}
        onPress={onPress}
      >
        <SplitCard
          kind={kind}
          width={cardW}
          height={cardH}
          focused={nearCenter}
          scrollX={forceScrollProgress === undefined ? scrollX : undefined}
          cardIndex={index}
          step={step}
          dimmed={!nearCenter}
          swipeProgress={forceScrollProgress}
        />
        {locked ? <View style={styles.lockWash} pointerEvents="none" /> : null}
      </Pressable>
    </Animated.View>
  );
}

/** Plain JS lerp for mid-swipe screenshot transforms (web-safe). */
function midSwipeLerp(value: number, input: [number, number, number], output: [number, number, number]) {
  if (value <= input[0]) return output[0];
  if (value >= input[2]) return output[2];
  if (value <= input[1]) {
    const t = (value - input[0]) / (input[1] - input[0]);
    return output[0] + (output[1] - output[0]) * t;
  }
  const t = (value - input[1]) / (input[2] - input[1]);
  return output[1] + (output[2] - output[1]) * t;
}

const styles = StyleSheet.create({
  dots: {
    marginTop: 16,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 7,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "rgba(255,255,255,0.22)",
  },
  dotOn: {
    width: 22,
    borderRadius: 4,
  },
  lockWash: {
    ...StyleSheet.absoluteFill,
    borderRadius: 34,
  },
});
