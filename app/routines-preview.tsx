/**
 * Unauthenticated preview for custom-routines screenshots (v5).
 * ?screen=split|split-arnold|split-mid|split-swipe|paywall|flow
 * ?kind= &offer=US|CO|EU|AE
 */
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Pressable,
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
  type SharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { PlanPrice } from "@/components/paywall/PlanPrice";
import { SplitCard } from "@/components/routines/SplitCard";
import { SplitCarousel } from "@/components/routines/SplitCarousel";
import { Text } from "@/components/ui/ScaledText";
import { GradientButton } from "@/components/ui/GradientButton";
import { ScreenBackground } from "@/components/ui/ScreenBackground";
import { Body, Heading } from "@/components/ui/Typography";
import { setLanguage, t } from "@/i18n";
import { TYPE } from "@/lib/fonts";
import {
  intlMoneyForLocale,
  isPreviewMarket,
  priceAnchor,
  previewOfferPackages,
  type PreviewMarket,
} from "@/lib/paywallPricing";
import {
  SPLIT_OPTIONS,
  hexAlpha,
  isSplitKind,
  splitVisual,
  type SplitKind,
} from "@/lib/routines";
import { UI, ZYNC } from "@/lib/theme";

function param(value: string | string[] | undefined, fallback: string): string {
  if (Array.isArray(value)) return value[0] ?? fallback;
  return value ?? fallback;
}

function neighborKinds(kind: SplitKind): { left: SplitKind; right: SplitKind } {
  const kinds = SPLIT_OPTIONS.map((row) => row.kind);
  const index = Math.max(0, kinds.indexOf(kind));
  return {
    left: kinds[(index - 1 + kinds.length) % kinds.length]!,
    right: kinds[(index + 1) % kinds.length]!,
  };
}

export default function RoutinesPreviewScreen() {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const params = useLocalSearchParams<{ screen?: string; kind?: string; offer?: string }>();
  const screen = param(params.screen, "split");
  const offerMarket: PreviewMarket = isPreviewMarket(param(params.offer, "US").toUpperCase())
    ? (param(params.offer, "US").toUpperCase() as PreviewMarket)
    : "US";
  const kindParam = param(params.kind, "");
  const initialKind: SplitKind =
    screen === "split-arnold"
      ? "arnold"
      : screen === "split-mid" || screen === "split-swipe"
        ? "upper_lower"
        : isSplitKind(kindParam)
          ? kindParam
          : screen === "paywall"
            ? "arnold"
            : "full_body";

  const [ready, setReady] = useState(false);
  const [kind, setKind] = useState<SplitKind>(initialKind);
  const [dockH, setDockH] = useState(200);
  const [backdrop, setBackdrop] = useState<{
    kind: SplitKind;
    nextKind: SplitKind;
    blend?: SharedValue<number>;
  }>(() => ({
    kind: initialKind,
    nextKind: neighborKinds(initialKind).right,
  }));
  const compact = height < 700;

  useEffect(() => {
    void setLanguage("es").finally(() => setReady(true));
  }, []);

  useEffect(() => {
    setKind(initialKind);
    setBackdrop({
      kind: initialKind,
      nextKind: neighborKinds(initialKind).right,
    });
  }, [initialKind]);

  const onBackdrop = useCallback(
    (state: { kind: SplitKind; nextKind: SplitKind; blend: SharedValue<number> }) => {
      setBackdrop(state);
    },
    [],
  );

  const neighbors = useMemo(() => neighborKinds(kind), [kind]);
  const previewPkgs = useMemo(() => previewOfferPackages(offerMarket), [offerMarket]);
  const previewFormat = useMemo(
    () =>
      intlMoneyForLocale(
        offerMarket === "CO"
          ? "es-CO"
          : offerMarket === "EU"
            ? "es-ES"
            : offerMarket === "AE"
              ? "ar-AE"
              : "en-US",
      ),
    [offerMarket],
  );
  const previewAnchor = useMemo(
    () => priceAnchor(previewPkgs, previewFormat),
    [previewFormat, previewPkgs],
  );
  const yearlyPreview = previewPkgs.find((pkg) => pkg.packageType === "ANNUAL")?.product;

  const carouselVisual = splitVisual(backdrop.kind);
  const carouselNext = splitVisual(backdrop.nextKind);
  const paywallVisual = splitVisual(kind);

  const short = height < 820;
  const benefitsReserve = compact ? 92 : 108;
  const dockEstimate = compact ? 230 : 255;
  const headerBlock = Math.max(insets.top, 12) + 28 + (compact ? 8 : 12) + (compact ? 56 : 72);
  const chrome = headerBlock + benefitsReserve + dockEstimate + 24;
  const maxHero = Math.max(140, height - chrome);
  const cardW = Math.min(short ? 168 : 220, Math.round(width * (short ? 0.44 : 0.56)));
  const cardH = Math.min(
    compact ? 148 : short ? 210 : 250,
    Math.round(maxHero * (compact ? 0.68 : 0.72)),
  );

  if (!ready) return <View style={[styles.root, { paddingTop: insets.top }]} />;

  const showCarousel =
    screen === "split" ||
    screen === "split-arnold" ||
    screen === "split-mid" ||
    screen === "split-swipe" ||
    screen === "flow";
  const showPaywall = screen === "paywall";
  const midSwipe = screen === "split-swipe";

  return (
    <View style={styles.root} testID="routines-preview">
      {showPaywall ? (
        <ScreenBackground color={paywallVisual.a} secondary={paywallVisual.b} />
      ) : (
        <ScreenBackground
          color={carouselVisual.a}
          secondary={carouselVisual.b}
          nextColor={carouselNext.a}
          nextSecondary={carouselNext.b}
          blend={backdrop.blend}
        />
      )}

      <View style={[styles.phone, { paddingTop: Math.max(insets.top, 12) }]}>
        <View style={styles.statusRow}>
          <Text style={styles.statusTime}>9:41</Text>
          <MaterialCommunityIcons name="battery" size={16} color={ZYNC.ink} />
        </View>

        {showPaywall ? (
          <View style={styles.paywallShell}>
            <View
              style={[
                styles.paywallBody,
                {
                  paddingBottom: dockH + 20,
                  paddingTop: compact ? 6 : 10,
                },
              ]}
            >
              <Heading style={[styles.payTitle, compact && { fontSize: 22, lineHeight: 26 }]}>
                {t("paywall.customRoutineHeroTitle")}
              </Heading>
              <Body
                style={[styles.paySub, compact && { fontSize: 12, lineHeight: 15, marginTop: 4 }]}
                numberOfLines={2}
              >
                {t("paywall.customRoutineHeroSub")}
              </Body>

              <StaticHero
                center={kind}
                left={neighbors.left}
                right={neighbors.right}
                cardW={cardW}
                cardH={cardH}
                screenW={width}
                compact={short}
              />

              <View
                style={[styles.benefits, { marginBottom: 14 }, short && { marginTop: 6, gap: 6 }]}
                testID="paywall-benefits"
              >
                {(
                  [
                    { key: "paywall.customRoutineBenefit1", icon: "pencil-outline" as const },
                    { key: "paywall.customRoutineBenefit2", icon: "view-grid-outline" as const },
                    { key: "paywall.customRoutineBenefit3", icon: "account-outline" as const },
                  ] as const
                ).map((row) => (
                  <View key={row.key} style={styles.benefit}>
                    <LinearGradient
                      colors={[paywallVisual.a, paywallVisual.b]}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={[styles.benefitTile, short && { width: 38, height: 38, borderRadius: 12 }]}
                    >
                      <MaterialCommunityIcons name={row.icon} size={short ? 18 : 21} color="#FFFFFF" />
                    </LinearGradient>
                    <Text style={[styles.benefitLabel, short && { fontSize: 11, lineHeight: 14 }]} numberOfLines={2}>
                      {t(row.key)}
                    </Text>
                  </View>
                ))}
              </View>
            </View>

            <View
              style={[styles.dock, { paddingBottom: Math.max(insets.bottom, 10) }]}
              testID="paywall-dock"
              onLayout={(event) => setDockH(Math.ceil(event.nativeEvent.layout.height))}
            >
              <View style={styles.plan}>
                <View style={styles.planMeta}>
                  <View style={styles.planTitleRow}>
                    <Text style={styles.planTitle}>{t("paywall.yearly")}</Text>
                    {previewAnchor.savePct > 0 ? (
                      <View style={[styles.saveBadge, { backgroundColor: paywallVisual.a }]}>
                        <Text style={styles.saveBadgeText}>
                          {t("paywall.save", { pct: previewAnchor.savePct })}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  {previewAnchor.yearlyPerMonth ? (
                    <Body style={styles.perMonth} numberOfLines={1}>
                      {t("paywall.perMonthShort", { price: previewAnchor.yearlyPerMonth })}
                    </Body>
                  ) : null}
                </View>
                {yearlyPreview?.priceString ? (
                  <PlanPrice price={yearlyPreview.priceString} per={t("paywall.perYear")} />
                ) : null}
              </View>

              <GradientButton
                label={t("paywall.customRoutineCtaTrial")}
                style={{ marginTop: 12 }}
                onPress={() => {}}
              />

              <View style={styles.footerLine}>
                <Text style={styles.footerText}>{t("paywall.cancelAnytime")}</Text>
                <Text style={styles.footerDot}> · </Text>
                <Pressable hitSlop={10} style={styles.restoreHit}>
                  <Text style={styles.footerLink}>{t("paywall.restore")}</Text>
                </Pressable>
              </View>
            </View>
          </View>
        ) : showCarousel ? (
          <View style={[styles.carouselShell, { paddingBottom: Math.max(insets.bottom, 12) }]}>
            <View style={styles.pad}>
              <Text style={styles.carouselTitle}>{t("routines.changeTitle")}</Text>
              <Body style={styles.carouselSub}>{t("routines.changeSub")}</Body>
            </View>

            <View style={styles.carouselSlot}>
              <SplitCarousel
                selected={kind}
                locked={screen === "flow"}
                midSwipe={midSwipe}
                onBackdrop={onBackdrop}
                onSelect={setKind}
              />
            </View>

            <View style={styles.pad}>
              <GradientButton
                label={t("routines.useSplit")}
                leadingIcon="lightning-bolt"
                style={{ marginTop: 14 }}
                onPress={() => {}}
              />
            </View>
          </View>
        ) : null}
      </View>
    </View>
  );
}

function StaticHero({
  center,
  left,
  right,
  cardW,
  cardH,
  screenW,
  compact,
}: {
  center: SplitKind;
  left: SplitKind;
  right: SplitKind;
  cardW: number;
  cardH: number;
  screenW: number;
  compact: boolean;
}) {
  const reduceMotion = useReducedMotion();
  const bob = useSharedValue(0);
  useEffect(() => {
    if (reduceMotion) return;
    bob.value = withRepeat(
      withTiming(1, { duration: 1600, easing: Easing.inOut(Easing.sin) }),
      -1,
      true,
    );
  }, [bob, reduceMotion]);

  const bobAmp = cardH < 220 ? 3 : 8;
  const centerStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: reduceMotion ? 0 : (bob.value - 0.5) * -bobAmp }],
  }));

  const sideW = Math.round(cardW * 0.84);
  const sideH = Math.round(cardH * 0.84);
  const peek = Math.round(screenW * 0.08);
  const breakoutPad = Math.round(cardH * (cardH < 220 ? 0.18 : 0.28));

  return (
    <View
      style={[
        styles.hero,
        {
          marginTop: compact ? 2 : 8,
          minHeight: cardH + breakoutPad + (compact ? 4 : 12),
          paddingTop: breakoutPad,
        },
      ]}
      testID="static-split-carousel"
    >
      {!compact ? (
        <View style={[styles.sideSlot, { left: -sideW + peek, width: sideW }]} pointerEvents="none">
          <SplitCard kind={left} variant="compact" width={sideW} height={sideH} focused={false} dimmed />
        </View>
      ) : null}
      <Animated.View style={[{ zIndex: 2 }, centerStyle]}>
        <SplitCard kind={center} variant="compact" width={cardW} height={cardH} focused />
      </Animated.View>
      {!compact ? (
        <View style={[styles.sideSlot, { right: -sideW + peek, width: sideW }]} pointerEvents="none">
          <SplitCard kind={right} variant="compact" width={sideW} height={sideH} focused={false} dimmed />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: ZYNC.obsidian },
  phone: { flex: 1, backgroundColor: "transparent" },
  statusRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 22,
    marginBottom: 4,
  },
  statusTime: { ...TYPE.satoshiBold, fontSize: 14, color: ZYNC.ink },
  pad: { paddingHorizontal: 20 },
  carouselShell: { flex: 1 },
  carouselTitle: {
    ...TYPE.clash,
    fontSize: 30,
    lineHeight: 34,
    letterSpacing: -0.5,
    color: ZYNC.ink,
  },
  carouselSub: {
    marginTop: 6,
    fontSize: 14,
    color: "rgba(255,255,255,0.62)",
  },
  carouselSlot: { flex: 1, justifyContent: "center" },
  paywallShell: { flex: 1 },
  paywallBody: {
    flex: 1,
    paddingHorizontal: 20,
  },
  payTitle: {
    ...TYPE.clash,
    fontSize: 29,
    lineHeight: 32,
    letterSpacing: -0.4,
    color: ZYNC.ink,
    textAlign: "center",
  },
  paySub: {
    marginTop: 8,
    fontSize: 14,
    lineHeight: 20,
    color: "rgba(255,255,255,0.62)",
    textAlign: "center",
    paddingHorizontal: 8,
  },
  hero: {
    marginTop: 10,
    alignItems: "center",
    justifyContent: "center",
    overflow: "visible",
    flexGrow: 0,
    flexShrink: 1,
  },
  sideSlot: {
    position: "absolute",
    top: 24,
    opacity: 0.4,
    transform: [{ scale: 0.84 }],
  },
  benefits: {
    marginTop: 12,
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 10,
    paddingHorizontal: 4,
    flexShrink: 0,
    zIndex: 2,
  },
  benefit: { flex: 1, alignItems: "center", gap: 8 },
  benefitTile: {
    width: 44,
    height: 44,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  benefitLabel: {
    ...TYPE.satoshiBold,
    fontSize: 12.5,
    lineHeight: 16,
    color: ZYNC.ink,
    textAlign: "center",
  },
  dock: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 20,
    paddingTop: 10,
    backgroundColor: hexAlpha(ZYNC.obsidian, 0.92),
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(255,255,255,0.06)",
  },
  plan: {
    borderRadius: UI.radius.row,
    borderWidth: 1.5,
    borderColor: ZYNC.orange,
    backgroundColor: UI.orangeTint,
    paddingHorizontal: 14,
    paddingVertical: 14,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },
  planMeta: { flex: 1, minWidth: 0, paddingRight: 4 },
  planTitleRow: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  planTitle: { ...TYPE.satoshiBold, fontSize: 16, color: ZYNC.ink },
  saveBadge: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  saveBadgeText: { ...TYPE.satoshiBold, fontSize: 11, color: "#FFFFFF" },
  perMonth: { marginTop: 4, fontSize: 13, color: ZYNC.ghost },
  footerLine: {
    marginTop: 12,
    minHeight: 44,
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    alignItems: "center",
  },
  footerText: { ...TYPE.satoshi, fontSize: 13, color: ZYNC.ghost },
  footerDot: { ...TYPE.satoshi, fontSize: 13, color: ZYNC.ghost },
  footerLink: {
    ...TYPE.satoshi,
    fontSize: 13,
    color: ZYNC.ghost,
    textDecorationLine: "underline",
  },
  restoreHit: { minHeight: 44, justifyContent: "center", paddingHorizontal: 2 },
});
