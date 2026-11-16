import { MaterialCommunityIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import type { PurchasesPackage } from "react-native-purchases";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Defs, G, Path, RadialGradient, Stop } from "react-native-svg";

import { GlowCard } from "@/components/ui/GlowCard";
import { GradientButton } from "@/components/ui/GradientButton";
import { HeroGlow } from "@/components/ui/HeroGlow";
import { IconRow } from "@/components/ui/IconRow";
import { Pill } from "@/components/ui/Pill";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { Body, Heading } from "@/components/ui/Typography";
import { useI18n } from "@/i18n";
import { TYPE } from "@/lib/fonts";
import { useSubscription } from "@/lib/subscription";
import { ZYNC } from "@/lib/theme";

const TERMS_URL = "https://zyncprotocol.com/terms/";
const PRIVACY_URL = "https://zyncprotocol.com/privacy/";
const HERO_HEIGHT = 220;

type TFn = (k: string, o?: Record<string, unknown>) => string;

export function PaywallScreen() {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const { packages, isLoading, isPremium, isEnabled, purchase, restore, refreshOfferings } =
    useSubscription();
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState<"buy" | "restore" | null>(null);

  useEffect(() => {
    void refreshOfferings();
  }, [refreshOfferings]);

  useEffect(() => {
    if (!selected && packages[0]) setSelected(packages[0].identifier);
  }, [packages, selected]);

  const close = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/(tabs)");
  };

  const chosen = packages.find((p) => p.identifier === selected) ?? null;

  // Yearly vs. 12 × monthly, from real store prices only.
  const savePct = useMemo(() => {
    const yearly = packages.find((p) => p.packageType === "ANNUAL")?.product.price;
    const monthly = packages.find((p) => p.packageType === "MONTHLY")?.product.price;
    if (!yearly || !monthly) return 0;
    const pct = Math.round((1 - yearly / (monthly * 12)) * 100);
    return pct > 0 ? pct : 0;
  }, [packages]);

  const buy = async () => {
    if (!chosen) return;
    setBusy("buy");
    try {
      const outcome = await purchase(chosen);
      if (outcome === "purchased") close();
    } catch (error) {
      Alert.alert(t("paywall.errorTitle"), error instanceof Error ? error.message : t("common.tryAgain"));
    } finally {
      setBusy(null);
    }
  };

  const onRestore = async () => {
    setBusy("restore");
    try {
      const ok = await restore();
      Alert.alert(ok ? t("paywall.restoredTitle") : t("paywall.nothingTitle"), ok ? t("paywall.restoredBody") : t("paywall.nothingBody"));
      if (ok) close();
    } catch (error) {
      Alert.alert(t("paywall.errorTitle"), error instanceof Error ? error.message : t("common.tryAgain"));
    } finally {
      setBusy(null);
    }
  };

  const features: { icon: keyof typeof MaterialCommunityIcons.glyphMap; label: string }[] = [
    { icon: "lightning-bolt", label: t("paywall.feature1") },
    { icon: "refresh", label: t("paywall.feature2") },
    { icon: "chart-timeline-variant", label: t("paywall.feature3") },
    { icon: "translate", label: t("paywall.feature4") },
  ];

  const ctaDisabled = !chosen || isPremium || busy !== null;

  return (
    <View style={styles.root}>
      <ScrollView
        bounces={false}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 44 }}
      >
        <Hero topInset={insets.top} />

        <View style={styles.body}>
          <Pill label={t("paywall.kicker")} tone="orange" icon="lightning-bolt" uppercase style={styles.kicker} />

          <Heading style={styles.title}>{t("paywall.heroTitle")}</Heading>
          <Heading style={[styles.title, styles.titleAccent]}>{t("paywall.heroAccent")}</Heading>
          <Body style={styles.sub}>{t("paywall.subhead")}</Body>

          {isPremium ? (
            <View style={styles.premiumNote}>
              <MaterialCommunityIcons name="check-decagram" size={18} color={ZYNC.orange} />
              <Body style={{ flex: 1, fontSize: 14, color: ZYNC.ink }}>{t("paywall.alreadyPremium")}</Body>
            </View>
          ) : null}

          <View style={{ marginTop: 20, gap: 12 }}>
            {isLoading ? (
              <ActivityIndicator color={ZYNC.orange} style={{ marginVertical: 24 }} />
            ) : packages.length === 0 ? (
              <Body style={[styles.sub, { marginTop: 0 }]}>
                {isEnabled ? t("paywall.unavailable") : t("paywall.notConfigured")}
              </Body>
            ) : (
              packages.map((pkg) => (
                <PackageCard
                  key={pkg.identifier}
                  pkg={pkg}
                  savePct={savePct}
                  selected={pkg.identifier === selected}
                  onPress={() => setSelected(pkg.identifier)}
                />
              ))
            )}
          </View>

          <SectionHeading label={t("paywall.included")} style={{ marginTop: 26 }} />
          <GlowCard contentStyle={{ paddingVertical: 4 }}>
            {features.map((f, i) => (
              <IconRow key={f.label} icon={f.icon} title={f.label} divider={i > 0} />
            ))}
          </GlowCard>

          {packages.length > 0 ? <Body style={styles.fine}>{t("paywall.autoRenew")}</Body> : null}
        </View>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + 6 }]}>
        <LinearGradient colors={["rgba(18,19,26,0)", ZYNC.obsidian]} style={styles.footerFade} pointerEvents="none" />
        {packages.length > 0 ? (
          <>
            <GradientButton
              label={chosen?.product.introPrice ? t("paywall.ctaIntro") : t("paywall.cta")}
              icon="arrow-right"
              onPress={() => void buy()}
              disabled={ctaDisabled}
              loading={busy === "buy"}
              style={{ marginTop: 6 }}
            />
            {chosen ? (
              <Text style={styles.reassureText}>{renewLine(t, chosen)}</Text>
            ) : null}
          </>
        ) : !isLoading ? (
          <Body style={[styles.fine, { marginTop: 16 }]}>{t("paywall.noCharge")}</Body>
        ) : null}

        <View style={styles.links}>
          <FooterLink label={t("legal.privacy")} onPress={() => void Linking.openURL(PRIVACY_URL)} />
          <FooterLink label={t("legal.terms")} onPress={() => void Linking.openURL(TERMS_URL)} />
          <FooterLink
            label={busy === "restore" ? "…" : t("paywall.restore")}
            onPress={() => void onRestore()}
            disabled={busy !== null}
          />
        </View>
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("paywall.close")}
        onPress={close}
        hitSlop={12}
        style={({ pressed }) => [styles.close, { top: insets.top + 10 }, pressed && { opacity: 0.6 }]}
      >
        <MaterialCommunityIcons name="close" size={20} color={ZYNC.ink} />
      </Pressable>
    </View>
  );
}

/** Glowing Zync emblem with orbit rings — the brand's take on a hero illustration. */
function Hero({ topInset }: { topInset: number }) {
  const { width } = useWindowDimensions();
  const height = HERO_HEIGHT + topInset;
  const cx = width / 2;
  const cy = topInset + HERO_HEIGHT * 0.52;
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 1800, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 1800, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  const glowScale = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1.08] });
  const glowOpacity = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.75, 1] });

  const sparkles = [
    { x: 0.14, y: 0.3, s: 7 },
    { x: 0.84, y: 0.24, s: 9 },
    { x: 0.9, y: 0.66, s: 5 },
    { x: 0.08, y: 0.72, s: 5 },
    { x: 0.3, y: 0.1, s: 4 },
    { x: 0.7, y: 0.86, s: 4 },
  ];

  return (
    <View style={{ height, width }} pointerEvents="none">
      <HeroGlow height={height} variant="strong" focusY={cy / height} />
      <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
        {[60, 90, 122, 158].map((r, i) => (
          <Circle
            key={r}
            cx={cx}
            cy={cy}
            r={r}
            stroke={ZYNC.ink}
            strokeOpacity={0.1 - i * 0.02}
            strokeWidth={1}
            fill="none"
          />
        ))}
        {/* Orbit arcs + satellites */}
        <Circle
          cx={cx}
          cy={cy}
          r={90}
          stroke={ZYNC.orange}
          strokeOpacity={0.7}
          strokeWidth={2}
          strokeLinecap="round"
          strokeDasharray={`${Math.PI * 90 * 0.28} ${Math.PI * 90 * 2}`}
          fill="none"
          transform={`rotate(-140 ${cx} ${cy})`}
        />
        <Circle
          cx={cx}
          cy={cy}
          r={122}
          stroke={ZYNC.steel}
          strokeOpacity={0.45}
          strokeWidth={1.5}
          strokeLinecap="round"
          strokeDasharray={`${Math.PI * 122 * 0.18} ${Math.PI * 122 * 2}`}
          fill="none"
          transform={`rotate(20 ${cx} ${cy})`}
        />
        <Circle cx={cx + 90 * Math.cos(-0.7)} cy={cy + 90 * Math.sin(-0.7)} r={4} fill={ZYNC.orange} />
        <Circle cx={cx + 122 * Math.cos(2.5)} cy={cy + 122 * Math.sin(2.5)} r={3} fill={ZYNC.steel} />
        <Circle cx={cx + 158 * Math.cos(0.5)} cy={cy + 158 * Math.sin(0.5)} r={2.5} fill={ZYNC.ink} fillOpacity={0.5} />
        {sparkles.map((p, i) => (
          <G key={i} transform={`translate(${p.x * width} ${topInset + p.y * HERO_HEIGHT})`}>
            <Path
              d={`M0 ${-p.s} Q0 0 ${p.s} 0 Q0 0 0 ${p.s} Q0 0 ${-p.s} 0 Q0 0 0 ${-p.s}Z`}
              fill={ZYNC.ink}
              fillOpacity={0.55}
            />
          </G>
        ))}
      </Svg>

      {/* Pulsing glow + emblem */}
      <Animated.View
        style={[
          styles.glow,
          { left: cx - 90, top: cy - 90, opacity: glowOpacity, transform: [{ scale: glowScale }] },
        ]}
      >
        <Svg width={180} height={180}>
          <Defs>
            <RadialGradient id="glow" cx="90" cy="90" r="90" gradientUnits="userSpaceOnUse">
              <Stop offset="0" stopColor={ZYNC.orange} stopOpacity="0.85" />
              <Stop offset="0.5" stopColor={ZYNC.ember} stopOpacity="0.25" />
              <Stop offset="1" stopColor={ZYNC.ember} stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Circle cx={90} cy={90} r={90} fill="url(#glow)" />
        </Svg>
      </Animated.View>
      <View style={[styles.emblemWrap, { left: cx - 42, top: cy - 42 }]}>
        <LinearGradient
          colors={["#FF8A2A", ZYNC.orange, ZYNC.ember]}
          start={{ x: 0.1, y: 0 }}
          end={{ x: 0.9, y: 1 }}
          style={styles.emblem}
        >
          <MaterialCommunityIcons name="lightning-bolt" size={46} color={ZYNC.ink} />
        </LinearGradient>
      </View>

    </View>
  );
}

function FooterLink({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="link"
      onPress={onPress}
      disabled={disabled}
      hitSlop={8}
      style={({ pressed }) => [{ paddingVertical: 8 }, (pressed || disabled) && { opacity: 0.6 }]}
    >
      <Text style={styles.link}>{label}</Text>
    </Pressable>
  );
}

function PackageCard({
  pkg,
  selected,
  savePct,
  onPress,
}: {
  pkg: PurchasesPackage;
  selected: boolean;
  savePct: number;
  onPress: () => void;
}) {
  const { t } = useI18n();
  const product = pkg.product;
  const yearly = pkg.packageType === "ANNUAL";
  const title = yearly
    ? t("paywall.yearly")
    : pkg.packageType === "MONTHLY"
      ? t("paywall.monthly")
      : pkg.packageType === "WEEKLY"
        ? t("paywall.weekly")
        : product.title;
  const per = yearly ? t("paywall.perYear") : pkg.packageType === "MONTHLY" ? t("paywall.perMonth") : "";
  const intro = product.introPrice;
  const introCount = intro ? intro.periodNumberOfUnits * Math.max(1, intro.cycles) : 0;
  const introLine = intro
    ? intro.price === 0
      ? t("paywall.introFreeShort", {
          count: introCount,
          unit: unitLabel(t, intro.periodUnit, introCount),
        })
      : t("paywall.introPaid", {
          price: intro.priceString,
          count: introCount,
          unit: unitLabel(t, intro.periodUnit, introCount),
        })
    : null;
  const subLine =
    introLine ??
    (yearly && product.pricePerMonthString
      ? t("paywall.perMonthEquiv", { price: product.pricePerMonthString })
      : null);

  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.card, selected && styles.cardSelected, pressed && { opacity: 0.85 }]}
    >
      {yearly && savePct > 0 ? (
        <View style={styles.saveBadge}>
          <Text style={styles.saveText}>{t("paywall.save", { pct: savePct })}</Text>
        </View>
      ) : null}
      <View style={[styles.radio, selected && styles.radioOn]}>
        {selected ? <MaterialCommunityIcons name="check" size={14} color={ZYNC.ink} /> : null}
      </View>
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text style={styles.cardTitle}>{title}</Text>
          {yearly ? (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{t("paywall.bestValue")}</Text>
            </View>
          ) : null}
        </View>
        {subLine ? (
          <Body style={[styles.cardSub, introLine ? { color: ZYNC.orange } : null]}>{subLine}</Body>
        ) : null}
      </View>
      <Text style={styles.price}>
        {product.priceString}
        <Text style={styles.per}>{per}</Text>
      </Text>
    </Pressable>
  );
}

/** One-line renewal summary for the selected plan, shown under the CTA. */
function renewLine(t: TFn, pkg: PurchasesPackage): string {
  const product = pkg.product;
  const per =
    pkg.packageType === "ANNUAL"
      ? t("paywall.perYear")
      : pkg.packageType === "MONTHLY"
        ? t("paywall.perMonth")
        : pkg.packageType === "WEEKLY"
          ? t("paywall.perWeek")
          : "";
  const intro = product.introPrice;
  if (intro && intro.price === 0) {
    const count = intro.periodNumberOfUnits * Math.max(1, intro.cycles);
    return t("paywall.renewTrial", {
      count,
      unit: unitLabel(t, intro.periodUnit, count),
      price: product.priceString,
      per,
    });
  }
  return t("paywall.renewPlain", { price: product.priceString, per });
}

function unitLabel(t: TFn, unit: string, count: number): string {
  const plural = count === 1 ? "" : "s";
  switch (unit) {
    case "DAY":
      return t(`paywall.unitDay${plural}`);
    case "WEEK":
      return t(`paywall.unitWeek${plural}`);
    case "MONTH":
      return t(`paywall.unitMonth${plural}`);
    default:
      return t(`paywall.unitYear${plural}`);
  }
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: ZYNC.obsidian },
  close: {
    position: "absolute",
    right: 18,
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.14)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.22)",
  },
  glow: { position: "absolute", width: 180, height: 180 },
  emblemWrap: {
    position: "absolute",
    width: 84,
    height: 84,
    borderRadius: 26,
    shadowColor: ZYNC.orange,
    shadowOpacity: 0.7,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 8 },
    elevation: 12,
  },
  emblem: {
    flex: 1,
    borderRadius: 26,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.35)",
  },
  body: { paddingHorizontal: 22, marginTop: -36, alignItems: "stretch" },
  footer: { paddingHorizontal: 22, paddingTop: 4, backgroundColor: ZYNC.obsidian },
  footerFade: { position: "absolute", left: 0, right: 0, top: -28, height: 28 },
  title: { fontSize: 32, lineHeight: 38, marginTop: 12, textAlign: "center", letterSpacing: -0.3 },
  titleAccent: { marginTop: 0, color: ZYNC.orange },
  sub: { fontSize: 15, lineHeight: 22, color: ZYNC.ghost, marginTop: 12, textAlign: "center", paddingHorizontal: 6 },
  premiumNote: {
    marginTop: 18,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 14,
    borderRadius: 16,
    backgroundColor: "rgba(255,92,0,0.10)",
  },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: ZYNC.line,
    backgroundColor: ZYNC.surface,
    paddingHorizontal: 16,
    paddingVertical: 18,
  },
  cardSelected: { borderColor: ZYNC.orange, backgroundColor: "rgba(255,92,0,0.10)" },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: ZYNC.ghost,
    alignItems: "center",
    justifyContent: "center",
  },
  radioOn: { borderColor: ZYNC.orange, backgroundColor: ZYNC.orange },
  cardTitle: { ...TYPE.satoshiBold, fontSize: 17, color: ZYNC.ink },
  cardSub: { fontSize: 12.5, color: ZYNC.ghost, marginTop: 4 },
  price: { ...TYPE.satoshiBold, fontSize: 17, color: ZYNC.ink },
  per: { ...TYPE.satoshiBold, fontSize: 12, color: ZYNC.ghost },
  badge: { borderRadius: 999, backgroundColor: "rgba(255,255,255,0.10)", paddingHorizontal: 8, paddingVertical: 3 },
  badgeText: { ...TYPE.satoshiBold, fontSize: 10, letterSpacing: 0.6, color: ZYNC.ink, textTransform: "uppercase" },
  saveBadge: {
    position: "absolute",
    top: -11,
    right: 16,
    borderRadius: 999,
    backgroundColor: ZYNC.orange,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  saveText: { ...TYPE.satoshiBold, fontSize: 11, letterSpacing: 0.4, color: ZYNC.ink },
  kicker: { alignSelf: "center" },
  reassureText: { ...TYPE.satoshi, marginTop: 10, paddingHorizontal: 12, fontSize: 12, lineHeight: 16, color: ZYNC.ghost, textAlign: "center" },
  fine: { fontSize: 11, lineHeight: 15, color: "rgba(143,155,179,0.75)", marginTop: 16, textAlign: "center" },
  links: { flexDirection: "row", justifyContent: "space-between", marginTop: 2, paddingHorizontal: 8 },
  link: { ...TYPE.satoshi, fontSize: 13, color: ZYNC.ghost },
});
