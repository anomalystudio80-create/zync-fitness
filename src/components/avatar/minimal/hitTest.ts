import { MINIMAL_IDS } from "@/components/avatar/minimal/assets";
import { HIT_MAPS, type HitMapBlob, type MinimalViewId } from "@/components/avatar/minimal/hitMaps.generated";
import type { MinimalZone } from "@/components/avatar/minimal/assets";
import { viewZones } from "@/components/avatar/minimal/assets";
import type { MuscleGroup } from "@/lib/muscles";

const decoded = new Map<MinimalViewId, Uint8Array>();

function decodeHitMap(blob: HitMapBlob): Uint8Array {
  const out = new Uint8Array(blob.width * blob.height);
  let i = 0;
  const data = blob.data;
  for (let p = 0; p < data.length; p += 2) {
    const count = data[p] ?? 0;
    const value = data[p + 1] ?? 0;
    out.fill(value, i, i + count);
    i += count;
  }
  return out;
}

export function hitMapBytes(view: MinimalViewId): Uint8Array {
  const cached = decoded.get(view);
  if (cached) return cached;
  const bytes = decodeHitMap(HIT_MAPS[view]);
  decoded.set(view, bytes);
  return bytes;
}

/**
 * Hit-test a point in the displayed image rect (normalized 0–1).
 * Pixel value = index into manifest.ids + 1; 0 = miss.
 */
export function hitTestMinimal(
  view: MinimalViewId,
  u: number,
  v: number,
): MuscleGroup | null {
  if (!(u >= 0 && u <= 1 && v >= 0 && v <= 1)) return null;
  const meta = HIT_MAPS[view];
  const bytes = hitMapBytes(view);
  const x = Math.min(meta.width - 1, Math.max(0, Math.round(u * (meta.width - 1))));
  const y = Math.min(meta.height - 1, Math.max(0, Math.round(v * (meta.height - 1))));
  const value = bytes[y * meta.width + x] ?? 0;
  if (value <= 0) return null;
  const id = MINIMAL_IDS[value - 1];
  return id ?? null;
}

/** Fallback when the hit map is unavailable: largest-first bbox contains point. */
export function hitTestBBox(
  view: MinimalViewId,
  u: number,
  v: number,
): MuscleGroup | null {
  const zones = viewZones(view);
  const ranked = Object.entries(zones)
    .filter((entry): entry is [MuscleGroup, MinimalZone] => {
      const z = entry[1];
      return Boolean(z.visible && z.bbox && z.coverage > 0);
    })
    .sort((a, b) => (b[1].coverage ?? 0) - (a[1].coverage ?? 0));
  for (const [id, zone] of ranked) {
    const box = zone.bbox!;
    if (u >= box[0] && u <= box[2] && v >= box[1] && v <= box[3]) return id;
  }
  return null;
}
