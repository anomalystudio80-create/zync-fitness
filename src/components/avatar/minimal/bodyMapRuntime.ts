import { useCallback, useMemo, useState } from "react";
import { PixelRatio } from "react-native";
import { useReducedMotion } from "react-native-reanimated";

import type { AnatomyFacing } from "@/components/avatar/anatomySvg";
import {
  artSize,
  baseAsset,
  bodyBBox,
  maskAsset,
  pixelScale,
  viewId,
  visibleMuscles,
  type RasterAsset,
} from "@/components/avatar/minimal/assets";
import { hitTestBBox, hitTestMinimal } from "@/components/avatar/minimal/hitTest";
import { muscleTint } from "@/components/avatar/minimal/stateColor";
import { fatigueOf } from "@/lib/bodyMap";
import type { BodyMapPaint } from "@/lib/heat";
import { tapTargets, type MuscleGroup } from "@/lib/muscles";
import type { BiologicalSex } from "@/types/database";
import type { MuscleStateMap } from "@/services/database";

/** v3 selection: +0.15 selected, others ~0.75. */
export const DIMMED = 0.75;
export const SELECT_BOOST = 0.15;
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

export type ZonePaint = BodyMapPaint & {
  muscle: MuscleGroup;
  pulse: boolean;
  hotCore: boolean;
  selected: boolean;
  source: RasterAsset;
};

export type ArtBox = { x: number; y: number; width: number; height: number };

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
  const bbox = useMemo(() => bodyBBox(view), [view]);

  const zones = useMemo((): ZonePaint[] => {
    const hasSelection = selectedSet.size > 0;
    return muscles
      .map((muscle) => {
        const tint = muscleTint(fatigueOf(states, muscle), targetedSet.has(muscle));
        if (!tint.paint) return null;
        const isSelected = selectedSet.has(muscle);
        let opacity = tint.paint.opacity;
        if (hasSelection) {
          opacity = isSelected ? Math.min(1, opacity + SELECT_BOOST) : opacity * DIMMED;
        }
        return {
          ...tint.paint,
          opacity,
          muscle,
          pulse: tint.pulse && active && !reduceMotion,
          hotCore: tint.paint.coreAlpha > 0,
          selected: isSelected,
          source: maskAsset(view, scale, muscle),
        };
      })
      .filter((zone): zone is ZonePaint => zone !== null);
  }, [active, muscles, reduceMotion, scale, selectedSet, states, targetedSet, view]);

  /**
   * Scale so the body's bbox fills ~96% of stage height (v3 framing ~94% of
   * the image), then center the body in the card.
   */
  const artBox = useMemo((): ArtBox | null => {
    if (!(layout.width > 0) || !(layout.height > 0)) return null;
    const bodyH = Math.max(0.5, bbox[3] - bbox[1]);
    const height = (layout.height * 0.98) / bodyH;
    const width = height * (size.width / size.height);
    const bodyMidY = ((bbox[1] + bbox[3]) / 2) * height;
    const y = layout.height / 2 - bodyMidY;
    const x = (layout.width - width) / 2;
    return { x, y, width, height };
  }, [bbox, layout.height, layout.width, size.height, size.width]);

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
    view,
  };
}
