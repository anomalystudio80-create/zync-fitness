import { MaterialCommunityIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { SplitAtmosphere } from "@/components/routines/SplitAtmosphere";
import { SplitMusclePreview } from "@/components/routines/SplitMusclePreview";
import { Text } from "@/components/ui/ScaledText";
import { GradientButton } from "@/components/ui/GradientButton";
import { Body, Heading } from "@/components/ui/Typography";
import { useI18n } from "@/i18n";
import { TYPE } from "@/lib/fonts";
import { trackPaywallEvent } from "@/lib/paywallEvents";
import { isPaywallMoment } from "@/lib/paywallMoments";
import { defaultPackageId, intlMoney, priceAnchor } from "@/lib/paywallPricing";
import {
  CUSTOM_ROUTINE_MOMENT,
  isSplitKind,
  SPLIT_OPTIONS,
  type SplitKind,
} from "@/lib/routines";
import { useSubscription } from "@/lib/subscription";
import { UI, ZYNC } from "@/lib/theme";
import { renewLine, type TFn } from "@/screens/PaywallScreen";

/**
 * Dedicated Premium paywall for custom routines — static carousel hero,
 * visually distinct from the Coach paywall.
 */
export function CustomRoutinePaywallScreen() {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const params = useLocalSearchParams<{ moment?: string; kind?: string }>();
  const moment = isPaywallMoment(params.moment) ? params.moment : CUSTOM_ROUTINE_MOMENT;
  const focusKind: SplitKind = isSplitKind(params.kind) ? params.kind : "full_body";
  const {
    packages,
    isLoading,
    isPremium,
    isEnabled,
    purchase,
    restore,
    introOffer,
  } = useSubscription();

  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState<"buy" | "restore" | null>(null);
  const [dockH, setDockH] = useState(210);
  const compact = height < 700;

  useEffect(() => {
    if (!selected && packages.length > 0) setSelected(defaultPackageId(packages));
  }, [packages, selected]);

  useEffect(() => {
    if (isLoading || isPremium) return;
    trackPaywallEvent("paywall_shown", {
      source: moment,
      variant: "custom_routine_carousel",
      kind: focusKind,
      premium: isPremium,
    });
  }, [focusKind, isLoading, isPremium, moment]);

  const chosen = packages.find((pkg) => pkg.identifier === selected) ?? null;
  const chosenOffer = chosen ? introOffer(chosen) : null;
  const anchor = useMemo(() => priceAnchor(packages, intlMoney), [packages]);
  const savePct = anchor.savePct;

  const neighbors = useMemo(() => neighborKinds(focusKind), [focusKind]);
  // Bigger hero — side peeks stay intentional; shrink on SE-height screens.
  const cardW = Math.min(compact ? 268 : 318, Math.round(width * (compact ? 0.68 : 0.74)));

  const close = () => router.back();

  const buy = async () => {
    if (!chosen || isPremium) return;
    const props = { source: moment, variant: "custom_routine_carousel", package: chosen.identifier };
    setBusy("buy");
    trackPaywallEvent("purchase_started", props);
    try {
      const outcome = await purchase(chosen);
      trackPaywallEvent(outcome === "purchased" ? "purchase_completed" : "purchase_cancelled", props);
      if (outcome === "purchased") close();
    } catch {
      trackPaywallEvent("purchase_failed", props);
    } finally {
      setBusy(null);
    }
  };

  const onRestore = async () => {
    setBusy("restore");
    try {
      const ok = await restore();
      trackPaywallEvent(ok ? "restore_completed" : "restore_empty", {
        source: moment,
        variant: "custom_routine_carousel",
      });
      if (ok) close();
    } catch {
      trackPaywallEvent("restore_failed", { source: moment, variant: "custom_routine_carousel" });
    } finally {
      setBusy(null);
    }
  };

  const ctaDisabled = !chosen || isPremium || busy !== null;

  return (
    <View style={styles.root} testID="custom-routine-paywall">
      <SplitAtmosphere kind={focusKind} />

      <ScrollView
        bounces={false}
        showsVerticalScrollIndicator={false}
        style={styles.scroll}
        contentContainerStyle={{
          paddingTop: insets.top + (compact ? 40 : 52),
          paddingBottom: dockH + 20,
          flexGrow: compact ? 0 : 1,
        }}
      >
        <Heading style={[styles.title, compact && { fontSize: 26 }]}>
          {t("paywall.customRoutineHeroTitle")}
        </Heading>
        <Body style={[styles.sub, compact && { fontSize: 14, lineHeight: 20 }]}>
          {t("paywall.customRoutineHeroSub")}
        </Body>

        <StaticCarousel
          center={focusKind}
          left={neighbors.left}
          right={neighbors.right}
          cardW={cardW}
          screenW={width}
          compact={compact}
        />

        <View style={[styles.bullets, compact && { marginTop: 10, gap: 6 }]} testID="paywall-bullets">
          {(
            [
              "paywall.customRoutineBullet1",
              "paywall.customRoutineBullet2",
              "paywall.customRoutineBullet3",
            ] as const
          ).map((key) => (
            <View key={key} style={styles.bulletRow}>
              <MaterialCommunityIcons name="check-circle" size={18} color={ZYNC.orange} />
              <Body style={[styles.bulletText, compact && { fontSize: 13, lineHeight: 18 }]}>
                {t(key)}
              </Body>
            </View>
          ))}
        </View>
        {/* Clearance so the last bullet never sits under the dock fade. */}
        <View style={{ height: compact ? 24 : 36 }} />
      </ScrollView>

      {/* Pedro box 1 — plan + CTA + restore anchored to the bottom */}
      <View
        style={[styles.dock, { paddingBottom: Math.max(insets.bottom, 12) }]}
        testID="paywall-dock"
        onLayout={(event) => setDockH(Math.ceil(event.nativeEvent.layout.height))}
      >
        <View style={styles.plans}>
          {isLoading ? (
            <ActivityIndicator color={ZYNC.orange} style={{ marginVertical: 12 }} />
          ) : packages.length === 0 ? (
            <Body style={styles.sub}>
              {isEnabled ? t("paywall.unavailable") : t("paywall.notConfigured")}
            </Body>
          ) : (
            packages.map((pkg) => {
              const yearly = pkg.packageType === "ANNUAL";
              const selectedPkg = pkg.identifier === selected;
              const priceLabel = pkg.product.priceString?.trim();
              return (
                <Pressable
                  key={pkg.identifier}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: selectedPkg }}
                  onPress={() => setSelected(pkg.identifier)}
                  style={[styles.plan, selectedPkg && styles.planOn]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.planTitle}>
                      {yearly ? t("paywall.yearly") : t("paywall.monthly")}
                    </Text>
                    {yearly && savePct > 0 ? (
                      <Body style={styles.saveLine}>{t("paywall.save", { pct: savePct })}</Body>
                    ) : null}
                    {anchor.yearlyPerMonth && yearly ? (
                      <Body style={styles.saveLine}>
                        {t("paywall.perMonthEquiv", { price: anchor.yearlyPerMonth })}
                      </Body>
                    ) : null}
                  </View>
                  {priceLabel ? (
                    <Text style={styles.price}>
                      {yearly
                        ? t("paywall.customRoutinePriceYear", { price: priceLabel })
                        : t("paywall.customRoutinePriceMonth", { price: priceLabel })}
                    </Text>
                  ) : null}
                </Pressable>
              );
            })
          )}
        </View>

        {packages.length > 0 ? (
          <>
            <GradientButton
              label={
                chosenOffer?.free
                  ? t("paywall.customRoutineCtaTrial")
                  : t("paywall.upgrade")
              }
              onPress={() => void buy()}
              disabled={ctaDisabled}
              loading={busy === "buy"}
              style={{ marginTop: 10 }}
            />
            {chosen ? (
              <Text style={styles.reassure}>{renewLine(t as TFn, chosen, chosenOffer)}</Text>
            ) : null}
          </>
        ) : null}
        <View style={styles.links}>
          <Pressable onPress={() => void onRestore()} hitSlop={8}>
            <Text style={styles.link}>{busy === "restore" ? "…" : t("paywall.restore")}</Text>
          </Pressable>
          <Text style={styles.dot}>·</Text>
          <Pressable onPress={() => router.push("/privacy")} hitSlop={8}>
            <Text style={styles.link}>{t("legal.privacy")}</Text>
          </Pressable>
          <Text style={styles.dot}>·</Text>
          <Pressable onPress={() => router.push("/terms")} hitSlop={8}>
            <Text style={styles.link}>{t("legal.terms")}</Text>
          </Pressable>
        </View>
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("paywall.close")}
        onPress={close}
        hitSlop={12}
        style={[styles.close, { top: insets.top + 10 }]}
      >
        <MaterialCommunityIcons name="close" size={20} color={ZYNC.ink} />
      </Pressable>
    </View>
  );
}

function StaticCarousel({
  center,
  left,
  right,
  cardW,
  screenW,
  compact = false,
}: {
  center: SplitKind;
  left: SplitKind;
  right: SplitKind;
  cardW: number;
  screenW: number;
  compact?: boolean;
}) {
  const reduceMotion = useReducedMotion();
  const float = useSharedValue(0);
  useEffect(() => {
    if (reduceMotion) return;
    float.value = withRepeat(
      withTiming(1, { duration: 2400, easing: Easing.inOut(Easing.sin) }),
      -1,
      true,
    );
  }, [float, reduceMotion]);

  const centerStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: interpolateFloat(float.value, -6, 5) },
      { rotateZ: `${interpolateFloat(float.value, -0.6, 0.6)}deg` },
      { perspective: 900 },
      { rotateY: "0deg" },
      { scale: 1 },
    ],
  }));
  const leftStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: interpolateFloat(float.value, 4, -2) },
      { scale: 0.9 },
    ],
    opacity: 0.55,
  }));
  const rightStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: interpolateFloat(float.value, 3, -3) },
      { scale: 0.9 },
    ],
    opacity: 0.55,
  }));

  const sideW = Math.round(screenW * 0.48);
  // Less overlap → full peek titles stay in the visible strip.
  const overlap = Math.round(sideW * 0.22);
  const previewW = Math.round(cardW - (compact ? 36 : 40));
  const previewH = Math.round(previewW * (compact ? 0.58 : 1.18));

  return (
    <View style={[styles.carousel, compact && { marginTop: 6, minHeight: 190 }]} testID="static-split-carousel">
      <Animated.View style={[{ width: sideW, marginRight: -overlap }, leftStyle]}>
        <MiniCard kind={left} peek="left" compactPreview={compact} />
      </Animated.View>
      <Animated.View style={[{ width: cardW, zIndex: 2 }, centerStyle]}>
        <MiniCard kind={center} hero previewW={previewW} previewH={previewH} compactPreview={compact} />
      </Animated.View>
      <Animated.View style={[{ width: sideW, marginLeft: -overlap }, rightStyle]}>
        <MiniCard kind={right} peek="right" compactPreview={compact} />
      </Animated.View>
    </View>
  );
}

function MiniCard({
  kind,
  hero,
  peek,
  previewW,
  previewH,
  compactPreview,
}: {
  kind: SplitKind;
  hero?: boolean;
  peek?: "left" | "right";
  previewW?: number;
  previewH?: number;
  compactPreview?: boolean;
}) {
  const { t } = useI18n();
  const option = SPLIT_OPTIONS.find((row) => row.kind === kind)!;
  const side = Boolean(peek);
  return (
    <View
      style={[
        styles.mini,
        hero && styles.miniHero,
        side && styles.miniCompact,
        peek === "left" && styles.miniPeekLeft,
        peek === "right" && styles.miniPeekRight,
      ]}
    >
      {hero ? (
        <LinearGradient
          colors={["rgba(255,92,0,0.22)", "rgba(28,30,38,0.96)", "#12131A"]}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      ) : (
        <View style={styles.glassFill} />
      )}
      {hero ? <View style={styles.heroGlow} pointerEvents="none" /> : null}
      {hero ? <View style={styles.innerShadow} pointerEvents="none" /> : null}

      {side ? (
        <View
          style={[
            styles.peekTitleWrap,
            peek === "left" ? styles.peekTitleWrapLeft : styles.peekTitleWrapRight,
          ]}
        >
          <Text
            style={[
              styles.miniTitle,
              styles.miniTitleSide,
              peek === "left" ? { textAlign: "right" } : { textAlign: "left" },
            ]}
            numberOfLines={2}
          >
            {t(`routines.splits.${kind}`)}
          </Text>
          <Body
            style={[
              styles.miniSub,
              { marginBottom: 6 },
              peek === "left" ? { textAlign: "right" } : { textAlign: "left" },
            ]}
            numberOfLines={1}
          >
            {t("routines.daysPerWeekShort", { count: option.defaultDays })}
          </Body>
        </View>
      ) : (
        <>
          <Text style={styles.miniTitle} numberOfLines={1}>
            {t(`routines.splits.${kind}`)}
          </Text>
          <Body style={styles.miniSub} numberOfLines={2}>
            {t(`routines.splits.${kind}Hint`)}
          </Body>
        </>
      )}
      <SplitMusclePreview
        kind={kind}
        active={Boolean(hero)}
        width={hero ? previewW ?? 160 : compactPreview ? 64 : 78}
        height={hero ? previewH ?? 196 : compactPreview ? 82 : 100}
      />
      {hero ? <View style={styles.rimLight} pointerEvents="none" /> : null}
      {peek === "left" ? (
        <LinearGradient
          colors={["rgba(18,19,26,0.85)", "rgba(18,19,26,0)"]}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={styles.edgeFade}
          pointerEvents="none"
        />
      ) : null}
      {peek === "right" ? (
        <LinearGradient
          colors={["rgba(18,19,26,0)", "rgba(18,19,26,0.85)"]}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={styles.edgeFade}
          pointerEvents="none"
        />
      ) : null}
    </View>
  );
}

function neighborKinds(kind: SplitKind): { left: SplitKind; right: SplitKind } {
  const kinds = SPLIT_OPTIONS.map((row) => row.kind);
  const index = Math.max(0, kinds.indexOf(kind));
  const left = kinds[(index - 1 + kinds.length) % kinds.length]!;
  const right = kinds[(index + 1) % kinds.length]!;
  return { left, right };
}

function interpolateFloat(value: number, a: number, b: number): number {
  return a + (b - a) * value;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: ZYNC.obsidian },
  scroll: { flex: 1, zIndex: 1 },
  title: {
    ...TYPE.clash,
    fontSize: 30,
    color: ZYNC.ink,
    paddingHorizontal: 22,
    textAlign: "center",
  },
  sub: {
    marginTop: 8,
    paddingHorizontal: 28,
    textAlign: "center",
    fontSize: 15,
    lineHeight: 22,
    color: ZYNC.ghost,
  },
  carousel: {
    marginTop: 32,
    marginBottom: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    minHeight: 390,
  },
  mini: {
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    backgroundColor: "transparent",
    padding: 14,
    alignItems: "center",
    overflow: "hidden",
  },
  miniHero: {
    borderColor: "rgba(255,92,0,0.55)",
    paddingVertical: 18,
    paddingHorizontal: 16,
    shadowColor: ZYNC.orange,
    shadowOpacity: 0.45,
    shadowRadius: 28,
    shadowOffset: { width: 0, height: 10 },
    elevation: 12,
  },
  miniCompact: {
    borderColor: "rgba(255,255,255,0.12)",
    ...(Platform.OS === "web"
      ? ({ backdropFilter: "blur(14px)", WebkitBackdropFilter: "blur(14px)" } as object)
      : null),
  },
  glassFill: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(28,30,38,0.55)",
  },
  heroGlow: {
    position: "absolute",
    left: "10%",
    right: "10%",
    bottom: -20,
    height: "42%",
    borderRadius: 999,
    backgroundColor: "rgba(255,92,0,0.28)",
    ...(Platform.OS === "web" ? ({ filter: "blur(22px)" } as object) : null),
  },
  innerShadow: {
    ...StyleSheet.absoluteFill,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.06)",
    shadowColor: "#000",
    shadowOpacity: 0.55,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
  },
  rimLight: {
    ...StyleSheet.absoluteFill,
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: "rgba(255,92,0,0.35)",
  },
  miniTitle: { ...TYPE.clash, fontSize: 18, color: ZYNC.ink, textAlign: "center", zIndex: 1 },
  miniTitleSide: { fontSize: 14, lineHeight: 18, textAlign: "center" },
  miniSub: {
    marginTop: 4,
    marginBottom: 10,
    fontSize: 12,
    color: ZYNC.ghost,
    textAlign: "center",
    zIndex: 1,
  },
  peekTitleWrap: {
    zIndex: 2,
    width: "78%",
    marginBottom: 4,
  },
  peekTitleWrapLeft: { alignSelf: "flex-end", alignItems: "flex-end" },
  peekTitleWrapRight: { alignSelf: "flex-start", alignItems: "flex-start" },
  miniPeekLeft: { alignItems: "flex-end", paddingLeft: 18 },
  miniPeekRight: { alignItems: "flex-start", paddingRight: 18 },
  edgeFade: {
    ...StyleSheet.absoluteFill,
    borderRadius: 22,
  },
  bullets: { marginTop: 18, paddingHorizontal: 24, gap: 8, paddingBottom: 4 },
  bulletRow: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  bulletText: { flex: 1, fontSize: 14, lineHeight: 20, color: ZYNC.ink },
  dock: {
    zIndex: 2,
    paddingHorizontal: 20,
    paddingTop: 8,
    backgroundColor: ZYNC.obsidian,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(255,255,255,0.06)",
  },
  dockFade: {
    position: "absolute",
    left: 0,
    right: 0,
    top: -24,
    height: 24,
  },
  plans: { gap: 8 },
  plan: {
    borderRadius: UI.radius.row,
    borderWidth: 1,
    borderColor: UI.cardBorder,
    backgroundColor: ZYNC.surface,
    paddingHorizontal: 14,
    paddingVertical: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  planOn: { borderColor: ZYNC.orange, backgroundColor: UI.orangeTint },
  planTitle: { ...TYPE.satoshiBold, fontSize: 16, color: ZYNC.ink },
  saveLine: { marginTop: 2, fontSize: 12, color: ZYNC.ghost },
  price: { ...TYPE.clash, fontSize: 15, color: ZYNC.ink, textAlign: "right", maxWidth: 130 },
  reassure: {
    marginTop: 8,
    textAlign: "center",
    fontSize: 12,
    color: ZYNC.ghost,
  },
  links: {
    marginTop: 10,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 8,
  },
  link: { ...TYPE.satoshi, fontSize: 13, color: ZYNC.ghost },
  dot: { color: ZYNC.ghost },
  close: {
    position: "absolute",
    right: 18,
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.08)",
  },
});
