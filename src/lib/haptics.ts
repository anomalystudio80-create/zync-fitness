/**
 * HAPTICS HOOK POINT.
 *
 * expo-haptics is not installed: it is a native module and needs a new EAS
 * build. Once it ships (`npx expo install expo-haptics`), replace the bodies:
 *
 *   import * as Haptics from "expo-haptics";
 *   selection: () => void Haptics.selectionAsync().catch(() => undefined),
 *   impact: () => void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined),
 *   success: () => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined),
 *
 * RN `Vibration` is deliberately not used: on iOS it is a long buzz, not a tick.
 */
export const haptics = {
  /** Picking a muscle, a chip, or a segment. */
  selection(): void {},
  /** Turning the body front/back. */
  impact(): void {},
  /** Confirming a muscle action (sore / recovered / train today). */
  success(): void {},
};
