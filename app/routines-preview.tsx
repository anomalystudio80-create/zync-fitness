/**
 * Unauthenticated preview for custom-routines screenshots.
 * ?screen=split|split-arnold|split-mid|paywall|list|flow
 */
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { SplitCarousel } from "@/components/routines/SplitCarousel";
import { SplitMusclePreview } from "@/components/routines/SplitMusclePreview";
import { Text } from "@/components/ui/ScaledText";
import { GlowCard } from "@/components/ui/GlowCard";
import { GradientButton } from "@/components/ui/GradientButton";
import { Pill } from "@/components/ui/Pill";
import { PageHeader } from "@/components/ui/SectionHeading";
import { Body, Heading } from "@/components/ui/Typography";
import { setLanguage, t } from "@/i18n";
import { TYPE } from "@/lib/fonts";
import { SPLIT_OPTIONS, type SplitKind } from "@/lib/routines";
import { UI, ZYNC } from "@/lib/theme";

function param(value: string | string[] | undefined, fallback: string): string {
  if (Array.isArray(value)) return value[0] ?? fallback;
  return value ?? fallback;
}

export default function RoutinesPreviewScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const params = useLocalSearchParams<{ screen?: string; kind?: string }>();
  const screen = param(params.screen, "split");
  const kindParam = param(params.kind, "") as SplitKind | "";
  const initialKind: SplitKind =
    screen === "split-arnold"
      ? "arnold"
      : screen === "split-mid"
        ? "ppl_3"
        : SPLIT_OPTIONS.some((row) => row.kind === kindParam)
          ? (kindParam as SplitKind)
          : "full_body";
  const [ready, setReady] = useState(false);
  const [kind, setKind] = useState<SplitKind>(initialKind);

  useEffect(() => {
    void setLanguage("es").finally(() => setReady(true));
  }, []);

  useEffect(() => {
    setKind(initialKind);
  }, [initialKind]);

  const cardW = Math.min(260, Math.round(width * 0.62));
  const neighbors = useMemo(() => {
    const kinds = SPLIT_OPTIONS.map((row) => row.kind);
    const index = Math.max(0, kinds.indexOf(kind));
    return {
      left: kinds[(index - 1 + kinds.length) % kinds.length]!,
      right: kinds[(index + 1) % kinds.length]!,
    };
  }, [kind]);

  if (!ready) return <View style={[styles.root, { paddingTop: insets.top }]} />;

  const showCarousel = screen === "split" || screen === "split-arnold" || screen === "split-mid" || screen === "flow";
  const showPaywall = screen === "paywall" || screen === "flow";

  return (
    <View style={styles.root} testID="routines-preview">
      <View style={[styles.phone, { paddingTop: Math.max(insets.top, 12) }]}>
        <View style={styles.statusRow}>
          <Text style={styles.statusTime}>9:41</Text>
          <MaterialCommunityIcons name="battery" size={16} color={ZYNC.ink} />
        </View>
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
              <SplitCarousel selected={kind} locked={screen === "flow"} onSelect={setKind} />
              <View style={styles.pad}>
                <GradientButton
                  label={t("routines.useSplit")}
                  leadingIcon={screen === "flow" ? "lock-outline" : "lightning-bolt"}
                  style={{ marginTop: 18 }}
                  onPress={() => {}}
                />
              </View>
            </>
          ) : null}

          {showPaywall ? (
            <View style={[styles.pad, { marginTop: screen === "flow" ? 18 : 0 }]} testID="preview-paywall">
              <Heading style={styles.payTitle}>{t("paywall.customRoutineHeroTitle")}</Heading>
              <Body style={styles.paySub}>{t("paywall.customRoutineHeroSub")}</Body>
              <View style={styles.staticRow}>
                <View style={[styles.sideCard, { width: cardW * 0.55 }]}>
                  <Text style={styles.sideTitle}>{t(`routines.splits.${neighbors.left}`)}</Text>
                  <SplitMusclePreview kind={neighbors.left} active={false} width={64} height={80} />
                </View>
                <View style={[styles.heroCard, { width: cardW }]}>
                  <Text style={styles.heroTitle}>{t("paywall.customRoutineCardTitle")}</Text>
                  <Body style={styles.heroSub}>{t("paywall.customRoutineCardSub")}</Body>
                  <SplitMusclePreview kind={kind} active width={110} height={140} />
                </View>
                <View style={[styles.sideCard, { width: cardW * 0.55 }]}>
                  <Text style={styles.sideTitle}>{t(`routines.splits.${neighbors.right}`)}</Text>
                  <SplitMusclePreview kind={neighbors.right} active={false} width={64} height={80} />
                </View>
              </View>
              <View style={{ marginTop: 14, gap: 8 }}>
                <Body style={styles.bullet}>• {t("paywall.customRoutineBullet1")}</Body>
                <Body style={styles.bullet}>• {t("paywall.customRoutineBullet2")}</Body>
                <Body style={styles.bullet}>• {t("paywall.customRoutineBullet3")}</Body>
              </View>
              <GlowCard style={{ marginTop: 14 }} contentStyle={{ padding: 14 }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                  <Text style={styles.planTitle}>{t("paywall.yearly")}</Text>
                  <Pill label={t("paywall.bestValue")} tone="orange" />
                </View>
                <Body style={{ marginTop: 4, color: ZYNC.orange }}>
                  {t("paywall.customRoutineTrial", { count: 1, unit: t("paywall.unitWeek") })}
                </Body>
              </GlowCard>
              <GradientButton label={t("paywall.customRoutineCtaTrial")} style={{ marginTop: 14 }} onPress={() => {}} />
              <Pressable style={{ marginTop: 10, alignItems: "center" }}>
                <Text style={styles.restore}>{t("paywall.restore")}</Text>
              </Pressable>
            </View>
          ) : null}

          {screen === "list" ? (
            <View style={styles.pad}>
              <PageHeader title={t("routines.listTitle")} />
              <GradientButton label={t("routines.pickSplit")} onPress={() => {}} />
              <GradientButton
                label={t("routines.createRoutine")}
                variant="glass"
                leadingIcon="lock-outline"
                style={{ marginTop: 10 }}
                onPress={() => {}}
              />
            </View>
          ) : null}
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: ZYNC.obsidian },
  phone: { flex: 1, backgroundColor: ZYNC.obsidian },
  statusRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 22,
    marginBottom: 4,
  },
  statusTime: { ...TYPE.satoshiBold, fontSize: 14, color: ZYNC.ink },
  pad: { paddingHorizontal: 20 },
  flowHint: { textAlign: "center", marginTop: 10, color: ZYNC.ghost, fontSize: 22 },
  payTitle: { ...TYPE.clash, fontSize: 28, color: ZYNC.ink, textAlign: "center" },
  paySub: { marginTop: 8, textAlign: "center", color: ZYNC.ghost, fontSize: 14, lineHeight: 20 },
  staticRow: {
    marginTop: 18,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  sideCard: {
    opacity: 0.45,
    borderRadius: UI.radius.card,
    borderWidth: 1,
    borderColor: UI.cardBorder,
    backgroundColor: ZYNC.surface,
    padding: 10,
    alignItems: "center",
  },
  heroCard: {
    zIndex: 2,
    marginHorizontal: -12,
    borderRadius: UI.radius.card,
    borderWidth: 1,
    borderColor: UI.orangeLine,
    backgroundColor: UI.orangeTint,
    padding: 14,
    alignItems: "center",
  },
  sideTitle: { ...TYPE.clash, fontSize: 12, color: ZYNC.ink, marginBottom: 6, textAlign: "center" },
  heroTitle: { ...TYPE.clash, fontSize: 16, color: ZYNC.ink, textAlign: "center" },
  heroSub: { marginTop: 4, marginBottom: 8, fontSize: 12, color: ZYNC.ghost, textAlign: "center" },
  bullet: { fontSize: 13, color: ZYNC.ink, lineHeight: 18 },
  planTitle: { ...TYPE.satoshiBold, fontSize: 16, color: ZYNC.ink },
  restore: { ...TYPE.satoshi, fontSize: 13, color: ZYNC.ghost },
});
