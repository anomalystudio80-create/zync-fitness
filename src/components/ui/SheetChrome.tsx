import type { ReactNode } from "react";
import { Platform, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

import { UI, ZYNC } from "@/lib/theme";

/**
 * Shared bottom-sheet chrome for the visual refresh: dimmed overlay, orange
 * hairline, 32 px top radius, surface fill, and a grab handle.
 */
export function SheetChrome({
  dismissLabel,
  onDismiss,
  bottomInset,
  children,
  style,
}: {
  dismissLabel: string;
  onDismiss: () => void;
  bottomInset: number;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable accessibilityLabel={dismissLabel} onPress={onDismiss} style={styles.overlay}>
      <Pressable
        onPress={(event) => event.stopPropagation()}
        style={[styles.sheet, { paddingBottom: Math.max(bottomInset, 16) + 8 }, style]}
      >
        <View style={styles.handle} importantForAccessibility="no-hide-descendants" />
        {children}
      </Pressable>
    </Pressable>
  );
}

export const SHEET_KICKER = {
  fontSize: 14,
  letterSpacing: 0.15,
  color: ZYNC.ghost,
} as const;

export const SHEET_TITLE = {
  marginTop: 2,
  fontSize: 26,
  lineHeight: 31,
  letterSpacing: -0.6,
} as const;

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(6,7,12,0.72)",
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
  sheet: {
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    borderTopWidth: 1,
    borderColor: UI.orangeLine,
    backgroundColor: ZYNC.surface,
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  handle: {
    alignSelf: "center",
    width: 48,
    height: 5,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.22)",
    marginBottom: 16,
  },
});
