/**
 * One free meal-photo scan per user before the paywall (pure; unit-tested).
 *
 * The server enforces it: zync-ai v8 + migration 20261130001056_meal_scan_free
 * (consume_free_meal_scan / release_free_meal_scan), live since 2026-11-29.
 * This local counter only decides whether to open the camera or the paywall;
 * if it's out of date (reinstall, second device) the server's 402 still opens
 * the paywall. A scan only counts once the estimate comes back.
 */
export const FREE_MEAL_SCANS = 1;

/** Server allowance is live (zync-ai v8). Set false to hide the free scan again. */
export const FREE_SCAN_SERVER_READY = true;

export function freeScanKey(userId: string): string {
  return `zync.mealScan.freeUsed.${userId}`;
}

export function parseFreeScansUsed(raw: string | null | undefined): number {
  const n = raw == null ? 0 : Number.parseInt(raw, 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function freeScansLeft(input: { isPremium: boolean; used: number; serverReady?: boolean }): number {
  if (input.isPremium) return 0;
  if (!(input.serverReady ?? FREE_SCAN_SERVER_READY)) return 0;
  return Math.max(0, FREE_MEAL_SCANS - input.used);
}

/** "scan" runs the camera flow (Premium or a free scan left); "paywall" opens it. */
export function photoScanGate(input: { isPremium: boolean; used: number; serverReady?: boolean }): "scan" | "paywall" {
  if (input.isPremium) return "scan";
  return freeScansLeft(input) > 0 ? "scan" : "paywall";
}
