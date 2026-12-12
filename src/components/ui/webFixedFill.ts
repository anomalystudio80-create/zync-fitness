import { Platform, type ViewStyle } from "react-native";

/**
 * Pins a portalled overlay to the browser viewport. React Native's types have no
 * `position: "fixed"`, but react-native-web passes it straight through to CSS.
 */
export const WEB_FIXED_FILL: ViewStyle | null =
  Platform.OS === "web"
    ? ({
        position: "fixed",
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        zIndex: 1000,
      } as unknown as ViewStyle)
    : null;
