import { type ReactNode, useEffect, useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { Text, TextInput } from "@/components/ui/ScaledText";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { GradientButton } from "@/components/ui/GradientButton";
import { SHEET_KICKER, SHEET_TITLE, SheetChrome } from "@/components/ui/SheetChrome";
import { Body, Heading } from "@/components/ui/Typography";
import { t } from "@/i18n";
import { TYPE } from "@/lib/fonts";
import { trackPaywallEvent } from "@/lib/paywallEvents";
import { normalizeReferralCode } from "@/lib/referrals";
import { useSubscription } from "@/lib/subscription";
import { UI, ZYNC } from "@/lib/theme";

/**
 * Minimal sheet: save a creator code (device + RevenueCat) and/or open Apple's
 * native offer-code redemption. Copy is LatAm Spanish via i18n.
 */
export function CreatorCodeSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const { appliedCreatorCode, applyCreatorCode, presentOfferCodeRedemption } = useSubscription();
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDraft(appliedCreatorCode ?? "");
    setError(null);
  }, [appliedCreatorCode, open]);

  const onSave = async () => {
    const normalized = normalizeReferralCode(draft);
    if (!normalized) {
      setError(t("creator.invalid"));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const saved = await applyCreatorCode(normalized);
      if (!saved) {
        setError(t("creator.invalid"));
        return;
      }
      setDraft(saved);
    } finally {
      setSaving(false);
    }
  };

  const onRedeemStore = async () => {
    try {
      await presentOfferCodeRedemption();
      trackPaywallEvent("offer_code_sheet_opened", { source: "creator_sheet" });
    } catch {
      Alert.alert(t("creator.unavailableTitle"), t("creator.unavailableBody"));
    }
  };

  const applied = appliedCreatorCode;

  const sheet = (
    <SheetChrome dismissLabel={t("creator.dismiss")} onDismiss={onClose} bottomInset={insets.bottom}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <Text style={styles.kicker}>{t("creator.kicker")}</Text>
        <Heading style={styles.title}>{t("creator.title")}</Heading>
        <Body style={styles.hint}>{t("creator.hint")}</Body>

        {applied ? (
          <View style={styles.badge} testID="creator-code-applied">
            <Text style={styles.badgeText}>{t("creator.applied", { code: applied })}</Text>
          </View>
        ) : null}

        <TextInput
          value={draft}
          onChangeText={(value) => {
            setDraft(value);
            if (error) setError(null);
          }}
          placeholder={t("creator.placeholder")}
          placeholderTextColor={ZYNC.ghost}
          autoCapitalize="characters"
          autoCorrect={false}
          autoComplete="off"
          accessibilityLabel={t("creator.title")}
          returnKeyType="done"
          onSubmitEditing={() => void onSave()}
          selectionColor={ZYNC.orange}
          style={styles.input}
          testID="creator-code-input"
        />
        {error ? <Text style={styles.error}>{error}</Text> : null}

        <GradientButton
          label={t("creator.save")}
          onPress={() => void onSave()}
          loading={saving}
          style={{ marginTop: 14 }}
        />

        <Pressable
          accessibilityRole="button"
          onPress={() => void onRedeemStore()}
          hitSlop={8}
          style={({ pressed }) => [styles.storeLink, pressed && { opacity: 0.6 }]}
          testID="creator-code-redeem-store"
        >
          <Text style={styles.storeLinkText}>{t("creator.redeemStore")}</Text>
        </Pressable>
      </KeyboardAvoidingView>
    </SheetChrome>
  );

  if (Platform.OS === "web") {
    return open ? <WebPortal>{sheet}</WebPortal> : null;
  }

  return (
    <Modal
      visible={open}
      transparent
      animationType="slide"
      presentationStyle="overFullScreen"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      {sheet}
    </Modal>
  );
}

/** Low-friction text link used on paywalls. */
export function CreatorCodeLink({
  onPress,
  appliedCode,
}: {
  onPress: () => void;
  appliedCode?: string | null;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint={t("creator.hint")}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [styles.entry, pressed && { opacity: 0.6 }]}
      testID="creator-code-entry"
    >
      <Text style={styles.entryText}>{t("creator.prompt")}</Text>
      {appliedCode ? (
        <Text style={styles.entryBadge}>{t("creator.applied", { code: appliedCode })}</Text>
      ) : null}
    </Pressable>
  );
}

function WebPortal({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState<Element | null>(null);

  useEffect(() => {
    setTarget(document.body);
  }, []);

  if (!target) return null;

  const { createPortal } = require("react-dom") as {
    createPortal: (node: ReactNode, container: Element) => ReactNode;
  };
  return createPortal(children, target) as ReactNode;
}

const styles = StyleSheet.create({
  kicker: SHEET_KICKER,
  title: SHEET_TITLE,
  hint: {
    marginTop: 8,
    fontSize: 14,
    lineHeight: 20,
    color: ZYNC.ghost,
  },
  badge: {
    marginTop: 14,
    alignSelf: "flex-start",
    borderRadius: 999,
    backgroundColor: UI.orangeTint,
    borderWidth: 1,
    borderColor: UI.orangeLine,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  badgeText: {
    ...TYPE.satoshiBold,
    fontSize: 13,
    color: ZYNC.orange,
  },
  input: {
    marginTop: 16,
    borderRadius: UI.radius.row,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
    backgroundColor: "rgba(6,7,12,0.45)",
    paddingHorizontal: 16,
    paddingVertical: 14,
    ...TYPE.satoshiBold,
    fontSize: 16,
    letterSpacing: 1.2,
    color: ZYNC.ink,
  },
  error: {
    marginTop: 8,
    fontSize: 13,
    lineHeight: 18,
    color: ZYNC.ember,
  },
  storeLink: {
    alignSelf: "center",
    paddingVertical: 16,
  },
  storeLinkText: {
    ...TYPE.satoshi,
    fontSize: 14,
    color: ZYNC.ink,
    textDecorationLine: "underline",
    textAlign: "center",
  },
  entry: {
    alignSelf: "center",
    paddingVertical: 8,
    marginTop: 4,
    alignItems: "center",
    gap: 4,
  },
  entryText: {
    ...TYPE.satoshi,
    fontSize: 13,
    color: ZYNC.ink,
    textDecorationLine: "underline",
  },
  entryBadge: {
    ...TYPE.satoshiBold,
    fontSize: 11,
    color: ZYNC.orange,
  },
});
