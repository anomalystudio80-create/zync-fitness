import { AnatomyAvatar } from "@/components/avatar/AnatomyAvatar";
import type { AnatomyFacing } from "@/components/avatar/anatomySvg";
import type { MuscleGroup } from "@/lib/muscles";
import type { BiologicalSex } from "@/types/database";
import type { MuscleStateMap } from "@/services/database";

/**
 * Compact / fallback entry. The interactive body map is the minimal Skia AnatomyAvatar.
 */
export function PlaceholderAvatar({
  states = {},
  facing = "front",
  onSelectMuscle,
  compact = false,
  targeted = [],
  sex = "male",
}: {
  states?: Partial<MuscleStateMap>;
  facing?: AnatomyFacing;
  onSelectMuscle?: (muscle: MuscleGroup) => void;
  compact?: boolean;
  targeted?: MuscleGroup[];
  sex?: BiologicalSex | null;
}) {
  return (
    <AnatomyAvatar
      states={states}
      facing={facing}
      targeted={targeted}
      compact={compact}
      sex={sex}
      onSelectMuscle={onSelectMuscle}
    />
  );
}
