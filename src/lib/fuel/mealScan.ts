/** Keep in lockstep with supabase/functions/_shared/mealScan.ts (tests/meal-scan.test.ts enforces it). */

/**
 * Meal-photo calorie estimate: request validation, limits and model-output
 * parsing. Pure (no network) so the app and the zync-ai Edge Function share it.
 */

/** Premium: 3 photo scans per UTC day. Never shown in paywall or promo copy. */
export const MEAL_SCAN_PREMIUM_DAILY = 3;
/** Non-Premium: one scan per account, ever (public.consume_free_meal_scan). */
export const MEAL_SCAN_FREE_LIFETIME = 1;
/** Header that tells zync-ai to allow the larger photo body. */
export const MEAL_PHOTO_ACTION_HEADER = "x-zync-action";
/** Client sends a ~768 px JPEG (~60–150 KB). 600 KB of base64 is the hard cap. */
export const MAX_IMAGE_BASE64_CHARS = 600_000;
export const MEAL_PHOTO_BODY_BYTES = 640 * 1024;
/** Longest side the app resizes to before upload. */
export const MEAL_PHOTO_MAX_SIDE = 768;
export const MAX_ESTIMATE_ITEMS = 8;

export type MealPhotoRequest = { imageBase64: string; hint: string | null };

export type MealPhotoValidation =
  | { ok: true; value: MealPhotoRequest }
  | { ok: false; error: "missing-image" | "image-too-large" | "not-jpeg" | "bad-encoding" };

/** Accepts `{ image: "<base64 JPEG>", hint?: string }`; nothing else is forwarded. */
export function validateMealPhotoRequest(data: unknown): MealPhotoValidation {
  const record = data && typeof data === "object" && !Array.isArray(data) ? (data as Record<string, unknown>) : {};
  const raw = typeof record.image === "string" ? record.image.trim() : "";
  if (!raw) return { ok: false, error: "missing-image" };
  const b64 = raw.replace(/^data:image\/jpe?g;base64,/i, "");
  if (b64.length > MAX_IMAGE_BASE64_CHARS) return { ok: false, error: "image-too-large" };
  if (b64.length < 200 || b64.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) {
    return { ok: false, error: "bad-encoding" };
  }
  // JPEG files start with FF D8 FF, which is "/9j/" in base64.
  if (!b64.startsWith("/9j/")) return { ok: false, error: "not-jpeg" };
  const hint =
    typeof record.hint === "string" && record.hint.trim()
      ? record.hint.trim().replace(/\s+/g, " ").slice(0, 120)
      : null;
  return { ok: true, value: { imageBase64: b64, hint } };
}

export type ScanDenial = "premium-required" | "scan-daily-limit";

export type ScanDecision =
  | { allowed: true; remaining: number; free?: true }
  | { allowed: false; reason: ScanDenial };

/**
 * Mirrors zync-ai: Premium gets 3 per UTC day (public.consume_meal_scan);
 * everyone else gets one lifetime scan (public.consume_free_meal_scan), then 402.
 */
export function decideMealScan(input: {
  premium: boolean;
  todayScans: number;
  /** Non-Premium only: the free scan hasn't been used yet. */
  freeScanAvailable?: boolean;
}): ScanDecision {
  if (!input.premium) {
    return input.freeScanAvailable ? { allowed: true, remaining: 0, free: true } : { allowed: false, reason: "premium-required" };
  }
  if (input.todayScans >= MEAL_SCAN_PREMIUM_DAILY) return { allowed: false, reason: "scan-daily-limit" };
  return { allowed: true, remaining: MEAL_SCAN_PREMIUM_DAILY - input.todayScans - 1 };
}

/**
 * consume_free_meal_scan() answers true only to the one request that took the
 * free scan. An error or anything else denies (402, exactly as before), so a
 * setup problem can never hand out free scans.
 */
export function freeScanGranted(input: { errorMessage?: string | null; data: unknown }): boolean {
  return !input.errorMessage && input.data === true;
}

/** Which RPC gives a counted scan back after a failed model call. */
export function scanReleaseRpc(free: boolean): "release_free_meal_scan" | "release_meal_scan" {
  return free ? "release_free_meal_scan" : "release_meal_scan";
}

export function scanDenialMessage(reason: ScanDenial): string {
  return reason === "premium-required"
    ? "AI meal photo scanning is part of Premium."
    : "Daily photo scan limit reached. Try again tomorrow.";
}

export type MealEstimateItem = {
  name: string;
  portion: string;
  grams: number | null;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  confidence: "low" | "medium" | "high";
};

export type MealEstimate = {
  items: MealEstimateItem[];
  total: { kcal: number; protein_g: number; carbs_g: number; fat_g: number };
};

/** JSON schema for OpenAI structured output (strict). */
export const MEAL_ESTIMATE_SCHEMA = {
  name: "meal_estimate",
  strict: true,
  schema: {
    type: "object",
    additionalProperties: false,
    required: ["is_food", "items"],
    properties: {
      is_food: { type: "boolean" },
      items: {
        type: "array",
        maxItems: MAX_ESTIMATE_ITEMS,
        items: {
          type: "object",
          additionalProperties: false,
          required: ["name", "portion", "grams", "kcal", "protein_g", "carbs_g", "fat_g", "confidence"],
          properties: {
            name: { type: "string" },
            portion: { type: "string" },
            grams: { type: ["number", "null"] },
            kcal: { type: "number" },
            protein_g: { type: "number" },
            carbs_g: { type: "number" },
            fat_g: { type: "number" },
            confidence: { type: "string", enum: ["low", "medium", "high"] },
          },
        },
      },
    },
  },
} as const;

function num(value: unknown, max: number): number | null {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : Number.NaN;
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.min(Math.round(n), max);
}

function text(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  // Strip control characters and markup-ish brackets; the name is shown and stored.
  return value.replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

/**
 * Validate the model's JSON. Returns null when it's not food or nothing usable
 * came back. Values are clamped (≤2,500 kcal and ≤250 g per macro per item)
 * and totals are recomputed here rather than trusted.
 */
export function parseMealEstimate(raw: unknown): MealEstimate | null {
  let value = raw;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (record.is_food === false) return null;
  const list = Array.isArray(record.items) ? record.items.slice(0, MAX_ESTIMATE_ITEMS) : [];
  const items: MealEstimateItem[] = [];
  for (const entry of list) {
    if (!entry || typeof entry !== "object") continue;
    const item = entry as Record<string, unknown>;
    const name = text(item.name, 60);
    const kcal = num(item.kcal, 2500);
    if (!name || kcal == null) continue;
    const confidence = item.confidence === "high" || item.confidence === "low" ? item.confidence : "medium";
    items.push({
      name,
      portion: text(item.portion, 60),
      grams: item.grams == null ? null : num(item.grams, 3000),
      kcal,
      protein_g: num(item.protein_g, 250) ?? 0,
      carbs_g: num(item.carbs_g, 250) ?? 0,
      fat_g: num(item.fat_g, 250) ?? 0,
      confidence,
    });
  }
  if (items.length === 0) return null;
  const sum = (key: "kcal" | "protein_g" | "carbs_g" | "fat_g") => items.reduce((acc, item) => acc + item[key], 0);
  return {
    items,
    total: { kcal: sum("kcal"), protein_g: sum("protein_g"), carbs_g: sum("carbs_g"), fat_g: sum("fat_g") },
  };
}

/** Fit a photo's longest side to MEAL_PHOTO_MAX_SIDE (never upscales). */
export function resizeTarget(width: number, height: number): { width: number } | { height: number } | null {
  if (!(width > 0) || !(height > 0)) return { width: MEAL_PHOTO_MAX_SIDE };
  if (Math.max(width, height) <= MEAL_PHOTO_MAX_SIDE) return null;
  return width >= height ? { width: MEAL_PHOTO_MAX_SIDE } : { height: MEAL_PHOTO_MAX_SIDE };
}
