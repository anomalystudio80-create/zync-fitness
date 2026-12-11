import { useCallback, useMemo, useState } from "react";

import type { AnatomyFacing } from "@/components/avatar/anatomySvg";
import {
  KIT_ART,
  kitBaseAsset,
  kitContentOffset,
  kitMaskAsset,
  type RasterAsset,
} from "@/components/avatar/kit/assets";
import { hitKitMuscle } from "@/components/avatar/kit/hitTest";
import type { KitZonePaint } from "@/components/avatar/kit/KitImageStack";
import {
  fatigueToKitStatus,
  kitGlowStyle,
  kitGroupsForView,
  KIT_PALETTE,
  KIT_TO_APP,
  type KitGroup,
} from "@/components/avatar/kit/mapping";
import type { AnatomyAvatarProps } from "@/components/avatar/minimal/bodyMapRuntime";
import type { BodyModelChoice } from "@/lib/bodyMap";
import { fatigueOf } from "@/lib/bodyMap";
import type { MuscleGroup } from "@/lib/muscles";
import { tapTargets } from "@/lib/muscles";

export type { AnatomyAvatarProps };

type Layout = { width: number; height: number };

function artBoxFor(layout: Layout) {
  if (layout.width <= 0 || layout.height <= 0) return null;
  const scale = Math.min(layout.width / KIT_ART.width, layout.height / KIT_ART.height);
  const width = KIT_ART.width * scale;
  const height = KIT_ART.height * scale;
  return {
    x: (layout.width - width) / 2,
    y: (layout.height - height) / 2,
    width,
    height,
    scale,
  };
}

export function useKitBodyMap({
  states = {},
  facing = "front",
  targeted = [],
  selected = null,
  onSelectMuscle,
  sex = "male",
  active = true,
  preferPngBase = true,
}: AnatomyAvatarProps & { preferPngBase?: boolean }) {
  const model = (sex ?? "male") as BodyModelChoice;
  const [layout, setLayout] = useState<Layout>({ width: 0, height: 0 });
  const artBox = useMemo(() => artBoxFor(layout), [layout]);

  const selectedSet = useMemo(() => new Set(selected ?? []), [selected]);
  const targetedSet = useMemo(() => new Set(targeted), [targeted]);
  const hasSelection = selectedSet.size > 0;

  const zones: KitZonePaint[] = useMemo(() => {
    const groups = kitGroupsForView(facing);
    const out: KitZonePaint[] = [];
    for (const group of groups) {
      const appMuscle = KIT_TO_APP[group];
      const fatigue = fatigueOf(states, appMuscle);
      const status = fatigueToKitStatus(fatigue, targetedSet.has(appMuscle));
      if (status === "none") continue;
      const source = kitMaskAsset(model, facing, group);
      if (!source) continue;
      const glow = kitGlowStyle(status);
      const isSelected = selectedSet.has(appMuscle);
      let opacity = glow.opacity;
      if (hasSelection) {
        // Selected muscle pops; others stay readable but quieter.
        opacity = isSelected ? Math.min(1, opacity + 0.22) : opacity * 0.42;
      }
      out.push({
        id: `${facing}-${group}`,
        source,
        color: KIT_PALETTE[status],
        opacity,
        glowSigmaPt: glow.glowSigmaPt,
        glowAlpha: hasSelection && !isSelected ? glow.glowAlpha * 0.3 : glow.glowAlpha,
        selected: isSelected,
        status,
      });
    }
    return out;
  }, [facing, hasSelection, model, selectedSet, states, targetedSet]);

  const baseSource: RasterAsset = kitBaseAsset(model, facing, preferPngBase);
  const contentOffset = useMemo(() => kitContentOffset(model, facing), [facing, model]);

  const onTap = useCallback(
    (locationX: number, locationY: number) => {
      if (!onSelectMuscle || !artBox) return;
      // art-local coords already include contentOffset in compiled hit paths.
      const x = (locationX - artBox.x) / artBox.scale;
      const y = (locationY - artBox.y) / artBox.scale;
      const muscle = hitKitMuscle(model, facing, x, y);
      if (!muscle) return;
      const group = tapTargets(muscle)[0] ?? muscle;
      onSelectMuscle(group);
    },
    [artBox, facing, model, onSelectMuscle],
  );

  return { layout, setLayout, artBox, onTap, zones, baseSource, active, contentOffset };
}

/** Expand an app muscle selection into kit groups (for tests / callouts). */
export function kitGroupsForMuscle(muscle: MuscleGroup): KitGroup[] {
  return (Object.keys(KIT_TO_APP) as KitGroup[]).filter((g) => KIT_TO_APP[g] === muscle);
}
