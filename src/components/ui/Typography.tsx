import { type TextProps } from "react-native";
import { Text } from "@/components/ui/ScaledText";

import { TYPE } from "@/lib/fonts";
import { ZYNC } from "@/lib/theme";

/**
 * Clash Display for titles. NativeWind `font-bold` cannot bind this family.
 */
export function Heading({ style, ...rest }: TextProps) {
  return <Text {...rest} style={[TYPE.clash, { color: ZYNC.ink }, style]} />;
}

/** Satoshi Medium for body, inputs, and chrome. */
export function Body({ style, ...rest }: TextProps) {
  return <Text {...rest} style={[TYPE.satoshi, { color: ZYNC.ink }, style]} />;
}

/** Uppercase Satoshi labels (section kickers, column headers). */
export function Label({ style, ...rest }: TextProps) {
  return (
    <Text
      {...rest}
      style={[
        TYPE.satoshi,
        {
          color: ZYNC.ghost,
          letterSpacing: 1.2,
          textTransform: "uppercase",
        },
        style,
      ]}
    />
  );
}
