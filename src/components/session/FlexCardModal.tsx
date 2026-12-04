import * as Sharing from "expo-sharing";
import { type ReactNode, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  InteractionManager,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { Text } from "@/components/ui/ScaledText";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { ViewShotRef } from "react-native-view-shot";

import { GradientButton } from "@/components/ui/GradientButton";
import { FlexCard, ZYNC } from "@/components/FlexCard";
import type { FlexCardData } from "@/lib/flexCard";
import { FONTS } from "@/lib/fonts";
import { t } from "@/i18n";

type FlexCardModalProps = {
  data: FlexCardData | null;
  onClose: () => void;
};

/**
 * Hosts the shareable Flex Card after Finish. Capture wraps the card itself;
 * Share / Skip stay outside the PNG.
 */
export function FlexCardModal({ data, onClose }: FlexCardModalProps) {
  const insets = useSafeAreaInsets();
  const shotRef = useRef<ViewShotRef>(null);
  const [sharing, setSharing] = useState(false);
  const [shareError, setShareError] = useState<string | null>(null);
  const [laidOut, setLaidOut] = useState(false);
  const open = data !== null;

  useEffect(() => {
    setLaidOut(false);
    setShareError(null);
  }, [data]);

  const handleShareWorkout = async () => {
    if (!data || !shotRef.current || sharing || !laidOut) return;
    setSharing(true);
    setShareError(null);
    try {
      if (Platform.OS === "web") {
        setShareError(
          t("flex.shareWeb"),
        );
        return;
      }

      await afterPaint();
      const uri = await shotRef.current.capture();
      if (!uri) throw new Error(t("flex.emptyImage"));

      const available = await Sharing.isAvailableAsync();
      if (!available) {
        setShareError(
          t("flex.shareUnavailable"),
        );
        return;
      }

      await Sharing.shareAsync(uri, {
        mimeType: "image/png",
        UTI: "public.png",
        dialogTitle: t("flex.dialogTitle"),
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : t("common.tryAgainMoment");
      setShareError(message);
      Alert.alert(t("flex.shareFailed"), message);
    } finally {
      setSharing(false);
    }
  };

  const sheet = data ? (
    <Pressable
      accessibilityLabel={t("flex.dismiss")}
      onPress={onClose}
      style={[styles.overlay, { paddingBottom: Math.max(insets.bottom, 16) }]}
    >
      <Pressable onPress={(event) => event.stopPropagation()} style={styles.stack}>
        <View onLayout={() => setLaidOut(true)}>
          <FlexCard
            ref={shotRef}
            data={data}
            frontMuscles={data.frontMuscles}
            backMuscles={data.backMuscles}
          />
        </View>
        {data.recapLines && data.recapLines.length > 0 ? (
          <View style={styles.recap}>
            <Text style={styles.recapKicker}>{t("recap.afterSession")}</Text>
            {data.recapLines.map((line) => (
              <Text key={line} style={styles.recapLine}>
                {line}
              </Text>
            ))}
          </View>
        ) : null}

        <GradientButton
          label={t("flex.share")}
          leadingIcon="share-variant"
          disabled={!laidOut}
          loading={sharing}
          onPress={() => void handleShareWorkout()}
          style={{ marginTop: 18, alignSelf: "stretch" }}
        />
        {shareError ? (
          <Text style={styles.error}>{shareError}</Text>
        ) : null}
        <Pressable
          accessibilityRole="button"
          onPress={onClose}
          style={styles.skip}
        >
          <Text style={styles.skipLabel}>{t("flex.skipClose")}</Text>
        </Pressable>
      </Pressable>
    </Pressable>
  ) : null;

  if (Platform.OS === "web") {
    return open ? <WebPortal>{sheet}</WebPortal> : null;
  }

  return (
    <Modal
      visible={open}
      transparent
      animationType="fade"
      presentationStyle="overFullScreen"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      {sheet}
    </Modal>
  );
}

function afterPaint(): Promise<void> {
  return new Promise((resolve) => {
    InteractionManager.runAfterInteractions(() => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    });
  });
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
  overlay: {
    flex: 1,
    justifyContent: "center",
    backgroundColor: ZYNC.obsidian,
    paddingHorizontal: 20,
    ...(Platform.OS === "web"
      ? {
          position: "fixed" as const,
          top: 0,
          right: 0,
          bottom: 0,
          left: 0,
          zIndex: 1000,
        }
      : null),
  },
  stack: {
    width: "100%",
    maxWidth: 400,
    alignSelf: "center",
  },
  error: {
    marginTop: 10,
    textAlign: "center",
    fontSize: 12,
    fontFamily: FONTS.satoshi,
    color: ZYNC.ember,
  },
  skip: {
    marginTop: 10,
    alignItems: "center",
    paddingVertical: 10,
  },
  skipLabel: {
    fontSize: 13,
    fontFamily: FONTS.satoshiMedium,
    fontWeight: "600",
    color: ZYNC.ghost,
  },
  recap: {
    marginTop: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    backgroundColor: ZYNC.surface,
    padding: 12,
    gap: 6,
  },
  recapKicker: {
    fontFamily: FONTS.satoshiBold,
    fontSize: 10,
    letterSpacing: 1.2,
    textTransform: "uppercase",
    color: ZYNC.orange,
  },
  recapLine: {
    fontFamily: FONTS.satoshiMedium,
    fontSize: 13,
    lineHeight: 18,
    color: ZYNC.ink,
  },
});
