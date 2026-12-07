import { recoveryBand, shouldPulse, type RecoveryBand } from "@/lib/bodyMap";
import { BODY_GLASS, bodyMapPaint, type BodyMapPaint } from "@/lib/heat";

/** Sheet-matched steel for protocol-targeted + ready muscles. */
export const TARGET_STEEL = "#6A8AA8";

export type MuscleTint = {
  band: RecoveryBand;
  paint: BodyMapPaint | null;
  pulse: boolean;
  targeted: boolean;
};

/**
 * Map fatigue + protocol pin → v3 body-map tint (HEAT_RAMP_V3).
 * Ready = no glow; recovering is subtle; cooked pulses; targeted ready uses steel.
 */
export function muscleTint(fatigue: number, targeted: boolean): MuscleTint {
  const band = recoveryBand(fatigue);
  const paint = bodyMapPaint(fatigue, targeted);
  return {
    band,
    paint,
    pulse: shouldPulse(fatigue),
    targeted: Boolean(paint?.targeted),
  };
}

/** Legend chips for the body-map sheet (v3 samples). */
export const LEGEND_SWATCHES = {
  cooked: bodyMapPaint(88)?.color ?? "#FF453A",
  loaded: bodyMapPaint(55)?.color ?? "#FF8A1A",
  recovering: bodyMapPaint(42)?.color ?? "#F4BC74",
  ready: BODY_GLASS.mid,
  targeted: TARGET_STEEL,
} as const;

/** v3 drops the v2 1.45 strength multiplier. */
export const TINT_STRENGTH = 1;
