import { GradientButton } from "@/components/ui/GradientButton";
import { TYPE } from "@/lib/fonts";
import { ZYNC } from "@/lib/theme";
import { ActivityIndicator, Pressable, View } from "react-native";
import { Text } from "@/components/ui/ScaledText";

type ButtonVariant = "primary" | "secondary" | "ghost";

type ButtonProps = {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  loading?: boolean;
  className?: string;
};

/**
 * App button. `primary` is the orange gradient pill, `secondary` the glass
 * pill (both from GradientButton); `ghost` stays a quiet text button.
 */
export function Button({
  label,
  onPress,
  variant = "primary",
  disabled = false,
  loading = false,
  className = "",
}: ButtonProps) {
  if (variant !== "ghost") {
    return (
      <View className={className}>
        <GradientButton
          label={label}
          onPress={onPress}
          variant={variant === "primary" ? "primary" : "glass"}
          size={variant === "primary" ? "lg" : "md"}
          disabled={disabled}
          loading={loading}
        />
      </View>
    );
  }

  const isInert = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: isInert, busy: loading }}
      onPress={onPress}
      disabled={isInert}
      className={`items-center justify-center rounded-full px-6 py-3.5 ${
        isInert ? "opacity-40" : "active:opacity-70"
      } ${className}`}
    >
      <View className="flex-row items-center gap-2">
        {loading ? <ActivityIndicator size="small" color={ZYNC.ghost} /> : null}
        <Text style={[TYPE.satoshiBold, { color: ZYNC.ghost, fontSize: 15, letterSpacing: 0.3 }]}>
          {label}
        </Text>
      </View>
    </Pressable>
  );
}
