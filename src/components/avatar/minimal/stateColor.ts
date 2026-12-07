import { recoveryBand, shouldPulse, type RecoveryBand } from "@/lib/bodyMap";
import { heatPaint, type HeatPaint } from "@/lib/heat";
import { BODY_GLASS } from "@/lib/heat";

/** Sheet-matched steel for protocol-targeted + ready muscles. */
export const TARGET_STEEL = "#6A8AA8";

export type MuscleTint = {
  band: RecoveryBand;
  paint: HeatPaint | null;
  pulse: boolean;
  targeted: boolean;
};

/**
 * Map fatigue + protocol pin → tint for the minimal body map.
 * Ready = no glow; recovering/loaded/cooked use heatPaint; targeted ready uses steel.
 */
export function muscleTint(fatigue: number, targeted: boolean): MuscleTint {
  const band = recoveryBand(fatigue);
  const pulse = shouldPulse(fatigue);
  if (band === "ready") {
    if (targeted) {
      return {
        band,
        paint: { color: TARGET_STEEL, opacity: 0.28 },
        pulse: false,
        targeted: true,
      };
    }
    return { band, paint: null, pulse: false, targeted: false };
  }
  return {
    band,
    paint: heatPaint(fatigue, false),
    pulse,
    targeted: false,
  };
}

/** Legend chips matching the sheet + HEAT_RAMP samples. */
export const LEGEND_SWATCHES = {
  cooked: heatPaint(100).color,
  loaded: heatPaint(55).color,
  recovering: heatPaint(42).color,
  ready: BODY_GLASS.mid,
  targeted: TARGET_STEEL,
} as const;

/** INTEGRATION.md strength multiplier on mask * ramp opacity. */
export const TINT_STRENGTH = 1.45;
