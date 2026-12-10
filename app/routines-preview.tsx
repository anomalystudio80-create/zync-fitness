/**
 * Unauthenticated preview for custom-routines screenshots.
 * ?screen=split|split-arnold|split-mid|split-swipe|paywall|flow
 */
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { PlanPrice } from "@/components/paywall/PlanPrice";
import { SplitAtmosphere } from "@/components/routines/SplitAtmosphere";
import { SplitCarousel } from "@/components/routines/SplitCarousel";
import { SplitMusclePreview } from "@/components/routines/SplitMusclePreview";
import { Text } from "@/components/ui/ScaledText";
import { GradientButton } from "@/components/ui/GradientButton";
import { PageHeader } from "@/components/ui/SectionHeading";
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
import { SPLIT_OPTIONS, type SplitKind } from "@/lib/routines";
import { UI, ZYNC } from "@/lib/theme";

function param(value: string | string[] | undefined, fallback: string): string {
  if (Array.isArray(value)) return value[0] ?? fallback;
  return value ?? fallback;
}

export default function RoutinesPreviewScreen() {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const params = useLocalSearchParams<{ screen?: string; kind?: string; offer?: string }>();
  const screen = param(params.screen, "split");
  const offerMarket: PreviewMarket = isPreviewMarket(param(params.offer, "US").toUpperCase())
    ? (param(params.offer, "US").toUpperCase() as PreviewMarket)
    : "US";
  const kindParam = param(params.kind, "") as SplitKind | "";
  const initialKind: SplitKind =
    screen === "split-arnold"
      ? "arnold"
      : screen === "split-mid" || screen === "split-swipe"
        ? "ppl_3"
        : SPLIT_OPTIONS.some((row) => row.kind === kindParam)
          ? (kindParam as SplitKind)
          : "full_body";
  const [ready, setReady] = useState(false);
  const [kind, setKind] = useState<SplitKind>(initialKind);
  const [dockH, setDockH] = useState(190);
  const compact = height < 700;

  useEffect(() => {
    void setLanguage("es").finally(() => setReady(true));
  }, []);

  useEffect(() => {
    setKind(initialKind);
  }, [initialKind]);

  const cardW = Math.min(compact ? 268 : 318, Math.round(width * (compact ? 0.68 : 0.74)));
  const neighbors = useMemo(() => {
    const kinds = SPLIT_OPTIONS.map((row) => row.kind);
    const index = Math.max(0, kinds.indexOf(kind));
    return {
      left: kinds[(index - 1 + kinds.length) % kinds.length]!,
      right: kinds[(index + 1) % kinds.length]!,
    };
  }, [kind]);
  const previewPkgs = useMemo(() => previewOfferPackages(offerMarket), [offerMarket]);
  const previewFormat = useMemo(
    () => intlMoneyForLocale(offerMarket === "CO" ? "es-CO" : offerMarket === "EU" ? "es-ES" : offerMarket === "AE" ? "ar-AE" : "en-US"),
    [offerMarket],
  );
  const previewAnchor = useMemo(
    () => priceAnchor(previewPkgs, previewFormat),
    [previewFormat, previewPkgs],
  );
  const yearlyPreview = previewPkgs.find((pkg) => pkg.packageType === "ANNUAL")?.product;

  if (!ready) return <View style={[styles.root, { paddingTop: insets.top }]} />;

  const showCarousel =
    screen === "split" ||
    screen === "split-arnold" ||
    screen === "split-mid" ||
    screen === "split-swipe" ||
    screen === "flow";
  const showPaywall = screen === "paywall" || screen === "flow";
  const midSwipe = screen === "split-swipe";
  const previewW = Math.round(cardW - (compact ? 36 : 40));
  const previewH = Math.round(previewW * (compact ? 0.58 : 1.18));
  const sideW = Math.round(width * 0.48);
  const overlap = Math.round(sideW * 0.22);

  return (
    <View style={styles.root} testID="routines-preview">
      <SplitAtmosphere kind={kind} />
      <View style={[styles.phone, { paddingTop: Math.max(insets.top, 12) }]}>
        <View style={styles.statusRow}>
          <Text style={styles.statusTime}>9:41</Text>
          <MaterialCommunityIcons name="battery" size={16} color={ZYNC.ink} />
        </View>

        {showPaywall && screen !== "flow" ? (
          <View style={styles.paywallShell}>
            <ScrollView
              bounces={false}
              showsVerticalScrollIndicator={false}
              style={{ flex: 1 }}
              contentContainerStyle={{ paddingBottom: dockH + 20, flexGrow: compact ? 0 : 1 }}
            >
              <Heading style={styles.payTitle}>{t("paywall.customRoutineHeroTitle")}</Heading>
              <Body style={styles.paySub}>{t("paywall.customRoutineHeroSub")}</Body>
              <View style={[styles.staticRow, compact && { marginTop: 6, minHeight: 190 }]}>
                <View
                  style={[
                    styles.sideCard,
                    styles.sideCardLeft,
                    { width: sideW, marginRight: -overlap, transform: [{ scale: 0.9 }] },
                  ]}
                >
                  <View style={styles.peekTitleWrapLeft}>
                    <Text style={[styles.sideTitle, { textAlign: "right" }]} numberOfLines={2}>
                      {t(`routines.splits.${neighbors.left}`)}
                    </Text>
                  </View>
                  <SplitMusclePreview kind={neighbors.left} active={false} width={compact ? 72 : 86} height={compact ? 92 : 110} />
                  <LinearGradient
                    colors={["rgba(18,19,26,0.85)", "rgba(18,19,26,0)"]}
                    start={{ x: 0, y: 0.5 }}
                    end={{ x: 1, y: 0.5 }}
                    style={styles.edgeFade}
                    pointerEvents="none"
                  />
                </View>
                <View style={[styles.heroCard, { width: cardW }]}>
                  <LinearGradient
                    colors={["rgba(255,92,0,0.22)", "rgba(28,30,38,0.96)", "#12131A"]}
                    style={StyleSheet.absoluteFill}
                  />
                  <View style={styles.heroGlow} pointerEvents="none" />
                  <Text style={styles.heroTitle}>{t(`routines.splits.${kind}`)}</Text>
                  <Body style={styles.heroSub}>{t(`routines.splits.${kind}Hint`)}</Body>
                  <SplitMusclePreview kind={kind} active width={previewW} height={previewH} />
                  <View style={styles.rimLight} pointerEvents="none" />
                </View>
                <View
                  style={[
                    styles.sideCard,
                    styles.sideCardRight,
                    { width: sideW, marginLeft: -overlap, transform: [{ scale: 0.9 }] },
                  ]}
                >
                  <View style={styles.peekTitleWrapRight}>
                    <Text style={[styles.sideTitle, { textAlign: "left" }]} numberOfLines={2}>
                      {t(`routines.splits.${neighbors.right}`)}
                    </Text>
                  </View>
                  <SplitMusclePreview kind={neighbors.right} active={false} width={compact ? 72 : 86} height={compact ? 92 : 110} />
                  <LinearGradient
                    colors={["rgba(18,19,26,0)", "rgba(18,19,26,0.85)"]}
                    start={{ x: 0, y: 0.5 }}
                    end={{ x: 1, y: 0.5 }}
                    style={styles.edgeFade}
                    pointerEvents="none"
                  />
                </View>
              </View>
              <View style={{ marginTop: compact ? 10 : 18, gap: compact ? 6 : 8, paddingHorizontal: 4 }} testID="paywall-bullets">
                <Body style={styles.bullet}>• {t("paywall.customRoutineBullet1")}</Body>
                <Body style={styles.bullet}>• {t("paywall.customRoutineBullet2")}</Body>
                <Body style={styles.bullet}>• {t("paywall.customRoutineBullet3")}</Body>
              </View>
              <View style={{ height: compact ? 24 : 36 }} />
            </ScrollView>

            <View
              style={[styles.dock, { paddingBottom: Math.max(insets.bottom, 12) }]}
              testID="paywall-dock"
              onLayout={(event) => setDockH(Math.ceil(event.nativeEvent.layout.height))}
            >
              <View style={styles.planCard}>
                <View style={styles.planMeta}>
                  <Text style={styles.planTitle}>{t("paywall.yearly")}</Text>
                  {previewAnchor.savePct > 0 ? (
                    <Body style={{ marginTop: 4, color: ZYNC.ghost, fontSize: 12, lineHeight: 16 }}>
                      {t("paywall.save", { pct: previewAnchor.savePct })}
                    </Body>
                  ) : null}
                  {previewAnchor.yearlyPerMonth ? (
                    <Body style={{ marginTop: 2, color: ZYNC.ghost, fontSize: 12, lineHeight: 16 }} numberOfLines={2}>
                      {t("paywall.perMonthEquiv", { price: previewAnchor.yearlyPerMonth })}
                    </Body>
                  ) : null}
                </View>
                {yearlyPreview?.priceString ? (
                  <PlanPrice price={yearlyPreview.priceString} per={t("paywall.perYear")} />
                ) : null}
              </View>
              <GradientButton
                label={t("paywall.customRoutineCtaTrial")}
                style={{ marginTop: 10 }}
                onPress={() => {}}
              />
              <Pressable style={{ marginTop: 10, alignItems: "center" }}>
                <Text style={styles.restore}>{t("paywall.restore")}</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <ScrollView contentContainerStyle={{ paddingBottom: 28 }} showsVerticalScrollIndicator={false}>
            {screen === "flow" ? (
              <View style={styles.pad}>
                <PageHeader title={t("routines.listTitle")} />
                <GradientButton label={t("routines.pickSplit")} onPress={() => {}} />
                <Body style={styles.flowHint}>↓</Body>
              </View>
            ) : null}

            {showCarousel ? (
              <>
                <View style={styles.pad}>
                  <PageHeader title={t("routines.changeTitle")} subtitle={t("routines.changeSub")} />
                </View>
                <SplitCarousel
                  selected={kind}
                  locked={screen === "flow"}
                  midSwipe={midSwipe}
                  onSelect={setKind}
                />
                <View style={styles.metaRow}>
                  <View style={styles.metaChip}>
                    <Text style={styles.metaLabel}>{t("routines.metaLevel")}</Text>
                    <Text style={styles.metaValue}>{t("labels.experience.intermediate")}</Text>
                  </View>
                  <View style={styles.metaChip}>
                    <Text style={styles.metaLabel}>{t("routines.metaSession")}</Text>
                    <Text style={styles.metaValue}>{t("routines.metaMinutes", { count: 45 })}</Text>
                  </View>
                  <View style={[styles.metaChip, { flex: 1.2 }]}>
                    <Text style={styles.metaLabel}>{t("routines.metaEquipment")}</Text>
                    <Text style={styles.metaValue} numberOfLines={1}>
                      {t("labels.equipment.full_gym")}
                    </Text>
                  </View>
                </View>
                <View style={styles.pad}>
                  <GradientButton
                    label={t("routines.useSplit")}
                    leadingIcon={screen === "flow" ? "lock-outline" : "lightning-bolt"}
                    style={{ marginTop: 14 }}
                    onPress={() => {}}
                  />
                </View>
              </>
            ) : null}
          </ScrollView>
        )}
      </View>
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
  metaRow: { marginTop: 12, paddingHorizontal: 20, flexDirection: "row", gap: 8 },
  metaChip: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: UI.cardBorder,
    backgroundColor: "rgba(28,30,38,0.78)",
    paddingHorizontal: 10,
    paddingVertical: 10,
  },
  metaLabel: { ...TYPE.satoshi, fontSize: 11, color: ZYNC.ghost },
  metaValue: { ...TYPE.satoshiBold, fontSize: 13, color: ZYNC.ink, marginTop: 3 },
  flowHint: { textAlign: "center", marginTop: 10, color: ZYNC.ghost, fontSize: 22 },
  paywallShell: { flex: 1, paddingHorizontal: 16, justifyContent: "space-between" },
  payTitle: { ...TYPE.clash, fontSize: 28, color: ZYNC.ink, textAlign: "center" },
  paySub: { marginTop: 8, textAlign: "center", color: ZYNC.ghost, fontSize: 14, lineHeight: 20 },
  staticRow: {
    marginTop: 28,
    marginBottom: 6,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    minHeight: 390,
  },
  sideCard: {
    opacity: 0.55,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
    backgroundColor: "rgba(28,30,38,0.55)",
    padding: 12,
    alignItems: "center",
    overflow: "hidden",
    ...(Platform.OS === "web"
      ? ({ backdropFilter: "blur(14px)", WebkitBackdropFilter: "blur(14px)" } as object)
      : null),
  },
  heroCard: {
    zIndex: 2,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "rgba(255,92,0,0.55)",
    backgroundColor: "transparent",
    padding: 16,
    alignItems: "center",
    overflow: "hidden",
    shadowColor: ZYNC.orange,
    shadowOpacity: 0.45,
    shadowRadius: 28,
    shadowOffset: { width: 0, height: 10 },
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
  rimLight: {
    ...StyleSheet.absoluteFill,
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: "rgba(255,92,0,0.35)",
  },
  sideTitle: { ...TYPE.clash, fontSize: 14, color: ZYNC.ink, marginBottom: 8, textAlign: "center", lineHeight: 18 },
  peekTitleWrapLeft: { width: "78%", alignSelf: "flex-end", alignItems: "flex-end", marginBottom: 4, zIndex: 2 },
  peekTitleWrapRight: { width: "78%", alignSelf: "flex-start", alignItems: "flex-start", marginBottom: 4, zIndex: 2 },
  sideCardLeft: { alignItems: "flex-end", paddingLeft: 18 },
  sideCardRight: { alignItems: "flex-start", paddingRight: 18 },
  edgeFade: { ...StyleSheet.absoluteFill, borderRadius: 22 },
  heroTitle: { ...TYPE.clash, fontSize: 20, color: ZYNC.ink, textAlign: "center", zIndex: 1 },
  heroSub: {
    marginTop: 4,
    marginBottom: 10,
    fontSize: 12,
    color: ZYNC.ghost,
    textAlign: "center",
    zIndex: 1,
  },
  bullet: { fontSize: 13, color: ZYNC.ink, lineHeight: 18 },
  dock: {
    paddingTop: 8,
    backgroundColor: ZYNC.obsidian,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(255,255,255,0.06)",
  },
  dockFade: { position: "absolute", left: 0, right: 0, top: -24, height: 24 },
  planCard: {
    borderRadius: UI.radius.row,
    borderWidth: 1,
    borderColor: ZYNC.orange,
    backgroundColor: UI.orangeTint,
    paddingHorizontal: 14,
    paddingVertical: 14,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },
  planMeta: { flex: 1, minWidth: 0, paddingRight: 4 },
  planTitle: { ...TYPE.satoshiBold, fontSize: 16, color: ZYNC.ink },
  restore: { ...TYPE.satoshi, fontSize: 13, color: ZYNC.ghost },
});
