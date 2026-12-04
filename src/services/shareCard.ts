import * as Sharing from "expo-sharing";
import { InteractionManager, Platform, Share } from "react-native";
import type { ViewShotRef } from "react-native-view-shot";

import { t } from "@/i18n";

/**
 * Share a captured card as a PNG (react-native-view-shot + expo-sharing, both
 * already in the native build). Falls back to a text share when capture or the
 * share sheet is unavailable (web, simulator without sharing).
 */
export async function shareCardImage(ref: ViewShotRef | null, fallbackText: string): Promise<void> {
  if (Platform.OS !== "web" && ref?.capture) {
    try {
      await afterPaint();
      const uri = await ref.capture();
      if (uri && (await Sharing.isAvailableAsync())) {
        await Sharing.shareAsync(uri, { mimeType: "image/png", UTI: "public.png", dialogTitle: t("flex.dialogTitle") });
        return;
      }
    } catch {
      // Fall through to the text share.
    }
  }
  await Share.share({ message: fallbackText });
}

function afterPaint(): Promise<void> {
  return new Promise((resolve) => {
    InteractionManager.runAfterInteractions(() => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    });
  });
}
