import { View } from "react-native";

/** Segmented progress bar for the onboarding steps. */
export function ProgressTrack({
  total,
  current,
}: {
  total: number;
  current: number;
}) {
  return (
    <View
      className="flex-row gap-2"
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 1, max: total, now: current + 1 }}
    >
      {Array.from({ length: total }, (_, index) => (
        <View
          key={index}
          className={`h-1 flex-1 rounded-full ${
            index <= current ? "bg-orange" : "bg-line"
          }`}
        />
      ))}
    </View>
  );
}
