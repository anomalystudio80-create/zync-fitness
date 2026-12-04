import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Alert, Linking, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { GlowCard } from "@/components/ui/GlowCard";
import { GradientButton } from "@/components/ui/GradientButton";
import { HeroGlow } from "@/components/ui/HeroGlow";
import { Pill } from "@/components/ui/Pill";
import { Text } from "@/components/ui/ScaledText";
import { Body, Heading } from "@/components/ui/Typography";
import { useI18n } from "@/i18n";
import { TYPE } from "@/lib/fonts";
import { trackPaywallEvent } from "@/lib/paywallEvents";
import { useSubscription } from "@/lib/subscription";
import { closingSavingsPct } from "@/lib/subscription/closingOffer";
import { ZYNC } from "@/lib/theme";
import { paywallStyles, perLabel, renewLine, unitLabel } from "@/screens/PaywallScreen";

const TERMS_URL = "https://zyncprotocol.com/terms/";
const PRIVACY_URL = "https://zyncprotocol.com/privacy/";

/**
 * One-time offer after the first paywall close. Shows a real App Store product
 * (RevenueCat offering zync_closing_offer) at its store price; if it isn't
 * configured this screen just closes.
 */
export function PaywallOfferScreen() {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const { closingOffer, packages, isPremium, purchase, restore, introOffer } = useSubscription();
  const [busy, setBusy] = useState<"buy" | "restore" | null>(null);
  const logged = useRef(false);

  const close = () => {
    trackPaywallEvent("paywall_closed", { source: "closing-offer" });
    if (router.canGoBack()) router.back();
    else router.replace("/(tabs)");
  };

  useEffect(() => {
    if (!closingOffer || isPremium) {
      close();
      return;
    }
    if (!logged.current) {
      logged.current = true;
      trackPaywallEvent("paywall_shown", { source: "closing-offer", product: closingOffer.product.identifier });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closingOffer, isPremium]);

  if (!closingOffer) return <View style={paywallStyles.root} />;

  const product = closingOffer.product;
  const regularYearly = packages.find((p) => p.packageType === "ANNUAL")?.product ?? null;
  const pct = closingSavingsPct(product.price, regularYearly?.price);
  const offer = introOffer(closingOffer);
  const per = perLabel(t, closingOffer);

  const buy = async () => {
    setBusy("buy");
    const props = { source: "closing-offer", product: product.identifier, trial: Boolean(offer?.free) };
    trackPaywallEvent("purchase_started", props);
    try {
      const outcome = await purchase(closingOffer);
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
      Alert.alert(ok ? t("paywall.restoredTitle") : t("paywall.nothingTitle"), ok ? t("paywall.restoredBody") : t("paywall.nothingBody"));
      if (ok) close();
    } catch (error) {
      Alert.alert(t("paywall.errorTitle"), error instanceof Error ? error.message : t("common.tryAgain"));
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={paywallStyles.root}>
      <ScrollView bounces={false} contentContainerStyle={{ paddingTop: insets.top + 64, paddingBottom: 32 }}>
        <HeroGlow height={340 + insets.top} variant="strong" focusY={0.35} />
        <View style={paywallStyles.body}>
          <Pill label={t("offer.kicker")} tone="orange" icon="gift-outline" uppercase style={paywallStyles.kicker} />
          <Heading style={paywallStyles.title}>{t("offer.title")}</Heading>
          <Heading style={[paywallStyles.title, paywallStyles.titleAccent]}>
            {pct > 0 ? t("offer.accentPct", { pct }) : t("offer.accent")}
          </Heading>
          <Body style={paywallStyles.sub}>{t("offer.subhead")}</Body>

          <GlowCard style={{ marginTop: 24 }} contentStyle={styles.card}>
            <Text style={styles.plan}>{t("paywall.yearly")}</Text>
            {regularYearly && pct > 0 ? (
              <Text style={styles.was}>
                {regularYearly.priceString}
                {per}
              </Text>
            ) : null}
            <Text style={styles.now}>
              {product.priceString}
              <Text style={paywallStyles.per}>{per}</Text>
            </Text>
            {product.pricePerMonthString ? (
              <Body style={styles.month}>{t("paywall.perMonthEquiv", { price: product.pricePerMonthString })}</Body>
            ) : null}
            {offer?.free ? (
              <Body style={[styles.month, { color: ZYNC.orange }]}>
                {t("paywall.introFreeShort", { count: offer.count, unit: unitLabel(t, offer.unit, offer.count) })}
              </Body>
            ) : null}
          </GlowCard>

          <Body style={paywallStyles.fine}>{t("offer.onlyOnce")}</Body>
          <Body style={paywallStyles.fine}>{t("paywall.autoRenew")}</Body>
        </View>
      </ScrollView>

      <View style={[paywallStyles.footer, { paddingBottom: insets.bottom + 6 }]}>
        <GradientButton
          label={offer?.free ? t("paywall.ctaTrial", { count: offer.count, unit: unitLabel(t, offer.unit, offer.count) }) : t("offer.cta")}
          icon="arrow-right"
          onPress={() => void buy()}
          disabled={busy !== null || isPremium}
          loading={busy === "buy"}
          style={{ marginTop: 6 }}
        />
        <Text style={paywallStyles.reassureText}>{renewLine(t, closingOffer, offer)}</Text>
        <View style={paywallStyles.links}>
          <Link label={t("legal.privacy")} onPress={() => void Linking.openURL(PRIVACY_URL)} />
          <Link label={t("legal.terms")} onPress={() => void Linking.openURL(TERMS_URL)} />
          <Link label={busy === "restore" ? "…" : t("paywall.restore")} onPress={() => void onRestore()} disabled={busy !== null} />
        </View>
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("paywall.close")}
        onPress={close}
        hitSlop={12}
        style={({ pressed }) => [paywallStyles.close, { top: insets.top + 10 }, pressed && { opacity: 0.6 }]}
      >
        <MaterialCommunityIcons name="close" size={20} color={ZYNC.ink} />
      </Pressable>
    </View>
  );
}

function Link({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="link" onPress={onPress} disabled={disabled} hitSlop={8} style={{ paddingVertical: 8 }}>
      <Text style={paywallStyles.link}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { alignItems: "center", paddingVertical: 20, gap: 4 },
  plan: { ...TYPE.satoshiBold, fontSize: 13, letterSpacing: 1.2, textTransform: "uppercase", color: ZYNC.ghost },
  was: { ...TYPE.satoshi, fontSize: 15, color: ZYNC.ghost, textDecorationLine: "line-through" },
  now: { ...TYPE.satoshiBold, fontSize: 30, color: ZYNC.ink },
  month: { fontSize: 13, color: ZYNC.ghost, textAlign: "center" },
});
