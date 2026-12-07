import { useCallback, useMemo, useState } from "react";
import { PixelRatio } from "react-native";
import { useReducedMotion } from "react-native-reanimated";

import type { AnatomyFacing } from "@/components/avatar/anatomySvg";
import {
  artSize,
  baseAsset,
  maskAsset,
  pixelScale,
  viewId,
  visibleMuscles,
  type RasterAsset,
} from "@/components/avatar/minimal/assets";
import { hitTestBBox, hitTestMinimal } from "@/components/avatar/minimal/hitTest";
import { muscleTint, TINT_STRENGTH } from "@/components/avatar/minimal/stateColor";
import { fatigueOf } from "@/lib/bodyMap";
import { tapTargets, type MuscleGroup } from "@/lib/muscles";
import type { BiologicalSex } from "@/types/database";
import type { MuscleStateMap } from "@/services/database";

export const DIMMED = 0.7;
export const SELECT_BOOST = 0.2;
export const PULSE_MS = 1600;

export type AnatomyAvatarProps = {
  states?: Partial<MuscleStateMap>;
  facing?: AnatomyFacing;
  targeted?: MuscleGroup[];
  selected?: readonly MuscleGroup[] | null;
  onSelectMuscle?: (muscle: MuscleGroup) => void;
  compact?: boolean;
  sex?: BiologicalSex | null;
  active?: boolean;
};

export type ZonePaint = {
  muscle: MuscleGroup;
  color: string;
  opacity: number;
  pulse: boolean;
  hotCore: boolean;
  selected: boolean;
  source: RasterAsset;
};

/** Shared layout + zone tint computation for native Skia and web Image stack. */
export function useMinimalBodyMap({
  states = {},
  facing = "front",
  targeted = [],
  selected = null,
  onSelectMuscle,
  sex = "male",
  active = true,
  preferPngBase = false,
}: AnatomyAvatarProps & { preferPngBase?: boolean }) {
  const reduceMotion = useReducedMotion();
  const model = sex === "female" ? "female" : "male";
  const view = viewId(model, facing);
  const scale = pixelScale(PixelRatio.get());
  const size = artSize(scale);
  const [layout, setLayout] = useState({ width: 0, height: 0 });

  const selectedSet = useMemo(() => new Set(selected ?? []), [selected]);
  const targetedSet = useMemo(() => new Set(targeted), [targeted]);
  const muscles = useMemo(() => visibleMuscles(view), [view]);

  const zones = useMemo((): ZonePaint[] => {
    const hasSelection = selectedSet.size > 0;
    return muscles
      .map((muscle) => {
        const tint = muscleTint(fatigueOf(states, muscle), targetedSet.has(muscle));
        if (!tint.paint) return null;
        const isSelected = selectedSet.has(muscle);
        let opacity = Math.min(1, tint.paint.opacity * TINT_STRENGTH);
        if (hasSelection) {
          opacity = isSelected ? Math.min(1, opacity + SELECT_BOOST) : opacity * DIMMED;
        }
        return {
          muscle,
          color: tint.paint.color,
          opacity,
          pulse: tint.pulse && active && !reduceMotion,
          hotCore: tint.band === "loaded" || tint.band === "cooked",
          selected: isSelected,
          source: maskAsset(view, scale, muscle),
        };
      })
      .filter((zone): zone is ZonePaint => zone !== null);
  }, [active, muscles, reduceMotion, scale, selectedSet, states, targetedSet, view]);

  const artBox = useMemo(() => {
    if (!(layout.width > 0) || !(layout.height > 0)) return null;
    const height = layout.height;
    const width = height * (size.width / size.height);
    const x = (layout.width - width) / 2;
    return { x, y: 0, width, height };
  }, [layout.height, layout.width, size.height, size.width]);

  const onTap = useCallback(
    (locationX: number, locationY: number) => {
      if (!onSelectMuscle || !artBox) return;
      const u = (locationX - artBox.x) / artBox.width;
      const v = (locationY - artBox.y) / artBox.height;
      const hit = hitTestMinimal(view, u, v) ?? hitTestBBox(view, u, v);
      if (!hit) return;
      const group = tapTargets(hit);
      onSelectMuscle(group[0] ?? hit);
    },
    [artBox, onSelectMuscle, view],
  );

  const baseSource = baseAsset(view, scale, { png: preferPngBase }) as number;

  return {
    layout,
    setLayout,
    artBox,
    onTap,
    zones,
    baseSource,
    selectedSet,
    reduceMotion,
    active,
  };
}
