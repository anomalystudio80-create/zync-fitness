import { Platform, StyleSheet, type StyleProp, type TextStyle, View, type ViewStyle } from "react-native";

import { Text } from "@/components/ui/ScaledText";
import { TYPE } from "@/lib/fonts";
import { tidyCurrencyGap } from "@/lib/paywallPricing";
import { ZYNC } from "@/lib/theme";

type Props = {
  /** Localized store priceString, e.g. "COP 299.900" or "$99.99". */
  price: string;
  /** Small period suffix, e.g. " / año". */
  per: string;
  style?: StyleProp<ViewStyle>;
  priceStyle?: StyleProp<TextStyle>;
  perStyle?: StyleProp<TextStyle>;
};

/**
 * One-line plan price: large amount + small period, never wraps onto two lines.
 * Holds its natural width so the left column yields space; on native, Dynamic Type
 * can still shrink via adjustsFontSizeToFit down to minimumFontScale.
 */
export function PlanPrice({ price, per, style, priceStyle, perStyle }: Props) {
  const amount = tidyCurrencyGap(price.trim());
  const label = `${amount}${per}`;
  return (
    <View style={[styles.wrap, style]} accessibilityLabel={label}>
      <Text
        style={[styles.price, priceStyle]}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.8}
        maxFontSizeMultiplier={1.15}
        importantForAccessibility="no"
      >
        {amount}
        <Text style={[styles.per, perStyle]}>{per}</Text>
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexGrow: 0,
    flexShrink: 1,
    maxWidth: "50%",
    alignItems: "flex-end",
    justifyContent: "center",
    paddingTop: 1,
  },
  price: {
    ...TYPE.clash,
    fontSize: 17,
    lineHeight: 22,
    color: ZYNC.ink,
    textAlign: "right",
    ...(Platform.OS === "web" ? ({ whiteSpace: "nowrap" } as object) : null),
  },
  per: {
    ...TYPE.satoshi,
    fontSize: 12,
    lineHeight: 22,
    color: ZYNC.ghost,
  },
});
