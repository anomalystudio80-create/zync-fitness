import { forwardRef, type ComponentRef } from "react";
import {
  Text as RNText,
  TextInput as RNTextInput,
  type TextInputProps,
  type TextProps,
} from "react-native";

import { useI18n } from "@/i18n";

/**
 * Dynamic Type stays on, but capped so fixed chrome (chips, tab bar, set rows)
 * holds at the largest accessibility sizes. Pass `maxFontSizeMultiplier` to override.
 */
export const MAX_FONT_SCALE = 1.35;

const NUMERIC_KEYBOARDS = new Set<TextInputProps["keyboardType"]>([
  "number-pad",
  "decimal-pad",
  "numeric",
  "phone-pad",
]);

/** iOS number pads have no return key; these get a native “Done / Listo” bar. */
export function isNumericKeyboard(keyboardType: TextInputProps["keyboardType"]): boolean {
  return NUMERIC_KEYBOARDS.has(keyboardType);
}

export const Text = forwardRef<ComponentRef<typeof RNText>, TextProps>(function ScaledText(
  props,
  ref,
) {
  return <RNText maxFontSizeMultiplier={MAX_FONT_SCALE} {...props} ref={ref} />;
});

export const TextInput = forwardRef<ComponentRef<typeof RNTextInput>, TextInputProps>(
  function ScaledTextInput(props, ref) {
    const { t } = useI18n();
    const numeric = isNumericKeyboard(props.keyboardType);
    return (
      <RNTextInput
        maxFontSizeMultiplier={MAX_FONT_SCALE}
        {...(numeric
          ? {
              // RN draws a native toolbar above number pads when either is set.
              returnKeyType: "done" as const,
              inputAccessoryViewButtonLabel: t("keyboard.done"),
            }
          : null)}
        {...props}
        ref={ref}
      />
    );
  },
);
