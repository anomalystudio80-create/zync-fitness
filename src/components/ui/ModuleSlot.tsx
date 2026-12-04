import type { ReactNode } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";

/**
 * Reserved places for future modules (e.g. analytics dashboards) on Today
 * and Progreso. Each slot is a stable, named mount point in the screen's
 * section stack: today it renders nothing (or its children), so adding a
 * dashboard later is a one-line change that the visual refresh doesn't touch.
 *
 * Sections on these screens are spaced by `SectionStack` (gap 16, 20 px
 * gutters), so a future module only needs to render its own GlowCard.
 */
export type ModuleSlotId = "today.belowPanels" | "progress.belowSummary" | "progress.bottom";

export function ModuleSlot({ id, children }: { id: ModuleSlotId; children?: ReactNode }) {
  if (!children) return null;
  return <View testID={`slot-${id}`}>{children}</View>;
}

/** Vertical stack of screen sections with the shared rhythm (20 px gutters, 16 px gaps). */
export function SectionStack({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ paddingHorizontal: 20, gap: 16 }, style]}>{children}</View>;
}
