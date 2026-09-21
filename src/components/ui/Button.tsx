import { ActivityIndicator, Pressable, Text, View } from "react-native";

import { TYPE } from "@/lib/fonts";
import { ZYNC } from "@/lib/theme";

type ButtonVariant = "primary" | "secondary" | "ghost";

type ButtonProps = {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  loading?: boolean;
  className?: string;
};

export function Button({
  label,
  onPress,
  variant = "primary",
  disabled = false,
  loading = false,
  className = "",
}: ButtonProps) {
  const isInert = disabled || loading;

  const container =
    variant === "primary"
      ? "bg-ember"
      : variant === "secondary"
        ? "border border-line bg-surface"
        : "";

  const textColor =
    variant === "primary"
      ? ZYNC.ink
      : variant === "secondary"
        ? ZYNC.ink
        : ZYNC.ghost;

  const type = variant === "primary" ? TYPE.clash : TYPE.satoshiBold;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: isInert, busy: loading }}
      onPress={onPress}
      disabled={isInert}
      className={`items-center justify-center rounded-2xl px-6 py-4 ${container} ${
        isInert ? "opacity-40" : "active:opacity-80"
      } ${className}`}
    >
      <View className="flex-row items-center gap-2">
        {loading ? (
          <ActivityIndicator size="small" color={textColor} />
        ) : null}
        <Text style={[type, { color: textColor, fontSize: 15, letterSpacing: 0.8 }]}>
          {label}
        </Text>
      </View>
    </Pressable>
  );
}
