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
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { ViewShotRef } from "react-native-view-shot";

import { FlexCard, ZYNC } from "@/components/FlexCard";
import type { FlexCardData } from "@/lib/flexCard";
import { FONTS } from "@/lib/fonts";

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
          "Share lives on iOS. The card is still on screen — screenshot it.",
        );
        return;
      }

      await afterPaint();
      const uri = await shotRef.current.capture();
      if (!uri) throw new Error("The card image came back empty.");

      const available = await Sharing.isAvailableAsync();
      if (!available) {
        setShareError(
          "The native share sheet needs iOS or Android. The card is still on screen — screenshot it.",
        );
        return;
      }

      await Sharing.shareAsync(uri, {
        mimeType: "image/png",
        UTI: "public.png",
        dialogTitle: "Share your Zync Protocol",
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Try again in a moment.";
      setShareError(message);
      Alert.alert("Couldn't share", message);
    } finally {
      setSharing(false);
    }
  };

  const sheet = data ? (
    <Pressable
      accessibilityLabel="Dismiss flex card"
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

        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: !laidOut, busy: sharing }}
          disabled={!laidOut || sharing}
          onPress={() => void handleShareWorkout()}
          style={[styles.cta, (!laidOut || sharing) && styles.ctaDisabled]}
        >
          {sharing ? (
            <ActivityIndicator size="small" color={ZYNC.ink} />
          ) : null}
          <Text style={styles.ctaLabel}>SHARE WORKOUT</Text>
        </Pressable>
        {shareError ? (
          <Text style={styles.error}>{shareError}</Text>
        ) : null}
        <Pressable
          accessibilityRole="button"
          onPress={onClose}
          style={styles.skip}
        >
          <Text style={styles.skipLabel}>Skip / Close</Text>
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
  cta: {
    marginTop: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: ZYNC.ember,
    borderRadius: 16,
    paddingVertical: 16,
  },
  ctaDisabled: {
    opacity: 0.4,
  },
  ctaLabel: {
    fontFamily: FONTS.clashBold,
    fontSize: 15,
    letterSpacing: 1.2,
    color: ZYNC.ink,
    fontWeight: "700",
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
});
