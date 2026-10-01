import { useId, useMemo } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Defs, G, LinearGradient, Path, Stop } from "react-native-svg";

import type { AnatomyFacing } from "@/components/avatar/anatomySvg";
import { traceForSex } from "@/components/avatar/traces";
import { FATIGUE } from "@/lib/fatigue";
import { svgMusclePaint } from "@/lib/heat";
import { muscleLabel, type MuscleGroup } from "@/lib/muscles";
import type { BiologicalSex } from "@/types/database";
import type { MuscleStateMap } from "@/services/database";

type AnatomyAvatarProps = {
  states?: Partial<MuscleStateMap>;
  facing?: AnatomyFacing;
  targeted?: MuscleGroup[];
  onSelectMuscle?: (muscle: MuscleGroup) => void;
  compact?: boolean;
  sex?: BiologicalSex | null;
};

function resolveFill(fill: string, prefix: string): string {
  if (fill.startsWith("url(#") && fill.endsWith(")")) {
    return `url(#${prefix}${fill.slice(5, -1)})`;
  }
  return fill;
}

/**
 * High-fidelity anatomical body map. Front and back are cropped from the
 * sex-specific SVG traces. Shading keeps the original brand-blue fills;
 * major muscle bodies take steel when targeted, orange/red when recovering or cooked.
 */
export function AnatomyAvatar({
  states = {},
  facing = "front",
  targeted = [],
  onSelectMuscle,
  compact = false,
  sex = "male",
}: AnatomyAvatarProps) {
  const rawId = useId();
  const gid = useMemo(() => rawId.replace(/[^a-zA-Z0-9]/g, "") || "a", [rawId]);
  const trace = traceForSex(sex);
  const pinned = useMemo(() => new Set(targeted), [targeted]);
  const paths = facing === "front" ? trace.front : trace.back;
  const viewBox = facing === "front" ? trace.viewBoxFront : trace.viewBoxBack;

  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={`${sex} ${facing} anatomical body map`}
      style={compact ? styles.compact : styles.stage}
    >
      <Svg
        width="100%"
        height="100%"
        viewBox={viewBox}
        preserveAspectRatio="xMidYMid meet"
      >
        <Defs>
          {trace.gradients.map((gradient) => (
            <LinearGradient
              key={gradient.id}
              id={`${gid}${gradient.id}`}
              x1={gradient.x1}
              y1={gradient.y1}
              x2={gradient.x2}
              y2={gradient.y2}
              gradientUnits="userSpaceOnUse"
            >
              {gradient.stops.map((stop, index) => (
                <Stop
                  key={`${gradient.id}-${index}`}
                  offset={stop.offset}
                  stopColor={stop.color}
                  stopOpacity={stop.opacity}
                />
              ))}
            </LinearGradient>
          ))}
        </Defs>
        <G>
          {paths.map((part, index) => {
            const muscle = part.muscle;
            const fatigue = muscle ? (states[muscle]?.fatigue_level ?? 0) : 0;
            const heated =
              muscle !== undefined &&
              (pinned.has(muscle) || fatigue > FATIGUE.FRESH_MAX);
            if (part.kind === "shade" && heated) {
              return null;
            }
            const paint =
              heated && part.kind === "body"
                ? svgMusclePaint(fatigue, muscle ? pinned.has(muscle) : false)
                : null;
            const tappable = Boolean(onSelectMuscle && muscle && part.kind === "body");

            return (
              <Path
                key={`${facing}-${index}`}
                d={part.d}
                fill={paint?.fill ?? resolveFill(part.fill, gid)}
                fillOpacity={paint?.fillOpacity ?? 1}
                accessibilityLabel={muscle ? muscleLabel(muscle) : undefined}
                pointerEvents={tappable ? "auto" : "none"}
                onPress={
                  tappable && muscle && onSelectMuscle
                    ? () => onSelectMuscle(muscle)
                    : undefined
                }
              />
            );
          })}
        </G>
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  stage: {
    flex: 1,
    width: "100%",
    minHeight: 400,
  },
  compact: {
    height: 210,
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
  },
});
