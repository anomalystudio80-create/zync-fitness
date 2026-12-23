import { MaterialCommunityIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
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
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { PlanPrice } from "@/components/paywall/PlanPrice";
import { SplitCard } from "@/components/routines/SplitCard";
import { ScreenBackground } from "@/components/ui/ScreenBackground";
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
  hexAlpha,
  splitVisual,
  type SplitKind,
} from "@/lib/routines";
import { CreatorCodeLink, CreatorCodeSheet } from "@/components/referrals/CreatorCodeSheet";
import { useSubscription } from "@/lib/subscription";
import { UI, ZYNC } from "@/lib/theme";

/**
 * Dedicated Premium paywall for custom routines — v5 mascot hero + icon benefits.
 */
export function CustomRoutinePaywallScreen() {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const params = useLocalSearchParams<{ moment?: string; kind?: string }>();
  const moment = isPaywallMoment(params.moment) ? params.moment : CUSTOM_ROUTINE_MOMENT;
  const focusKind: SplitKind = isSplitKind(params.kind) ? params.kind : "arnold";
  const {
    packages,
    isLoading,
    isPremium,
    isEnabled,
    purchase,
    restore,
    introOffer,
    appliedCreatorCode,
  } = useSubscription();

  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState<"buy" | "restore" | null>(null);
  const [creatorOpen, setCreatorOpen] = useState(false);
  const [dockH, setDockH] = useState(200);
  const compact = height < 700;
  const visual = splitVisual(focusKind);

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

  // Keep full 2-line benefit labels clear of the dock on every height.
  const short = height < 820;
  const benefitsReserve = compact ? 92 : 108;
  const dockEstimate = compact ? 230 : 255;
  const headerBlock = insets.top + (compact ? 36 : 48) + (compact ? 56 : 72);
  const chrome = headerBlock + benefitsReserve + dockEstimate + 24;
  const maxHero = Math.max(140, height - chrome);
  const cardW = Math.min(short ? 168 : 220, Math.round(width * (short ? 0.44 : 0.56)));
  const cardH = Math.min(
    compact ? 148 : short ? 210 : 250,
    Math.round(maxHero * (compact ? 0.68 : 0.72)),
  );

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
    } catch (error) {
      trackPaywallEvent("purchase_failed", props);
      Alert.alert(t("paywall.errorTitle"), error instanceof Error ? error.message : t("common.tryAgain"));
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
      Alert.alert(
        ok ? t("paywall.restoredTitle") : t("paywall.nothingTitle"),
        ok ? t("paywall.restoredBody") : t("paywall.nothingBody"),
      );
      if (ok) close();
    } catch (error) {
      trackPaywallEvent("restore_failed", { source: moment, variant: "custom_routine_carousel" });
      Alert.alert(t("paywall.errorTitle"), error instanceof Error ? error.message : t("common.tryAgain"));
    } finally {
      setBusy(null);
    }
  };

  const yearly = packages.find((pkg) => pkg.packageType === "ANNUAL") ?? chosen;
  const priceLabel = yearly?.product.priceString?.trim();
  const ctaDisabled = !yearly || isPremium || busy !== null;

  return (
    <View style={styles.root} testID="custom-routine-paywall">
      <ScreenBackground color={visual.a} secondary={visual.b} />

      <View
        style={[
          styles.body,
          {
            paddingTop: insets.top + (compact ? 28 : 40),
            paddingBottom: dockH + 20,
          },
        ]}
      >
        <Heading style={[styles.title, compact && { fontSize: 22, lineHeight: 26 }]}>
          {t("paywall.customRoutineHeroTitle")}
        </Heading>
        <Body
          style={[styles.sub, compact && { fontSize: 12, lineHeight: 15, marginTop: 4, marginBottom: 2 }]}
          numberOfLines={2}
        >
          {t("paywall.customRoutineHeroSub")}
        </Body>

        <StaticHero
          center={focusKind}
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
                colors={[visual.a, visual.b]}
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
        {isLoading ? (
          <ActivityIndicator color={ZYNC.orange} style={{ marginVertical: 12 }} />
        ) : packages.length === 0 ? (
          <Body style={styles.sub}>
            {isEnabled ? t("paywall.unavailable") : t("paywall.notConfigured")}
          </Body>
        ) : (
          <>
            <Pressable
              accessibilityRole="radio"
              accessibilityState={{ selected: true }}
              onPress={() => yearly && setSelected(yearly.identifier)}
              style={styles.plan}
            >
              <View style={styles.planMeta}>
                <View style={styles.planTitleRow}>
                  <Text style={styles.planTitle}>{t("paywall.yearly")}</Text>
                  {savePct > 0 ? (
                    <View style={[styles.saveBadge, { backgroundColor: visual.a }]}>
                      <Text style={styles.saveBadgeText}>{t("paywall.save", { pct: savePct })}</Text>
                    </View>
                  ) : null}
                </View>
                {anchor.yearlyPerMonth ? (
                  <Body style={styles.perMonth} numberOfLines={1}>
                    {t("paywall.perMonthShort", { price: anchor.yearlyPerMonth })}
                  </Body>
                ) : null}
              </View>
              {priceLabel ? <PlanPrice price={priceLabel} per={t("paywall.perYear")} /> : null}
            </Pressable>

            <GradientButton
              label={
                chosenOffer?.free ? t("paywall.customRoutineCtaTrial") : t("paywall.upgrade")
              }
              onPress={() => void buy()}
              disabled={ctaDisabled}
              loading={busy === "buy"}
              style={{ marginTop: 12 }}
            />

            <View style={styles.footerLine}>
              <Text style={styles.footerText}>{t("paywall.cancelAnytime")}</Text>
              <Text style={styles.footerDot}> · </Text>
              <Pressable onPress={() => void onRestore()} hitSlop={10} style={styles.restoreHit}>
                <Text style={styles.footerLink}>{busy === "restore" ? "…" : t("paywall.restore")}</Text>
              </Pressable>
            </View>
            <CreatorCodeLink
              appliedCode={appliedCreatorCode}
              onPress={() => setCreatorOpen(true)}
            />
          </>
        )}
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

      <CreatorCodeSheet open={creatorOpen} onClose={() => setCreatorOpen(false)} />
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
  // Match SplitCard compact breakout (tighter under 220 so SE clears the subtitle).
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

function neighborKinds(kind: SplitKind): { left: SplitKind; right: SplitKind } {
  const kinds = SPLIT_OPTIONS.map((row) => row.kind);
  const index = Math.max(0, kinds.indexOf(kind));
  return {
    left: kinds[(index - 1 + kinds.length) % kinds.length]!,
    right: kinds[(index + 1) % kinds.length]!,
  };
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: ZYNC.obsidian },
  body: {
    flex: 1,
    paddingHorizontal: 20,
  },
  title: {
    ...TYPE.clash,
    fontSize: 29,
    lineHeight: 32,
    letterSpacing: -0.4,
    color: ZYNC.ink,
    textAlign: "center",
  },
  sub: {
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
  footerLink: { ...TYPE.satoshi, fontSize: 13, color: ZYNC.ghost, textDecorationLine: "underline" },
  restoreHit: { minHeight: 44, justifyContent: "center", paddingHorizontal: 2 },
  close: {
    position: "absolute",
    right: 16,
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.08)",
  },
});
