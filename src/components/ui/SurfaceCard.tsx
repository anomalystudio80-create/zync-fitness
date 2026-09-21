import type { ReactNode } from "react";
import { Pressable, View } from "react-native";

type SurfaceCardProps = {
  children: ReactNode;
  className?: string;
  selected?: boolean;
  onPress?: () => void;
};

/**
 * Flat Surface Dark panel with a #2C2E3A hairline. Replaces the old glass card.
 */
export function SurfaceCard({
  children,
  className = "",
  selected = false,
  onPress,
}: SurfaceCardProps) {
  const border = selected ? "border-orange" : "border-line";

  const content = (
    <View
      className={`overflow-hidden rounded-3xl border bg-surface ${border} ${className}`}
    >
      {children}
    </View>
  );

  if (!onPress) return content;

  return (
    <Pressable onPress={onPress} className="active:opacity-80">
      {content}
    </Pressable>
  );
}
