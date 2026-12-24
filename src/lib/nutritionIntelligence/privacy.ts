/** Meal-photo retention policy (v1.0-rc3). Photos are processed transiently. */

export const MEAL_PHOTO_RETENTION = {
  store_raw_bytes: false,
  ledger_allows_photo_bytes: false,
  scan_payload_kind: "ephemeral_metadata" as const,
  default_ttl_hours: 24,
  user_controlled_deletion: true,
  storage_bucket: null,
} as const;

export type MealPhotoRetentionPolicy = typeof MEAL_PHOTO_RETENTION;

export const FORBIDDEN_PHOTO_KEYS = [
  "raw_photo_bytes",
  "photo_bytes",
  "photo_base64",
  "image_base64",
  "image_bytes",
  "raw_jpeg",
] as const;

export type ScanSessionMeta = {
  scan_id: string;
  user_id: string;
  scanner_model_version: string;
  scanner_prompt_version: string;
  created_at: string;
  expires_at: string;
  raw_photo_bytes: null;
  payload_kind: "ephemeral_metadata";
};

export function buildScanSessionMeta(input: {
  scan_id: string;
  user_id: string;
  scanner_model_version: string;
  scanner_prompt_version: string;
  created_at?: Date;
  ttlHours?: number;
}): ScanSessionMeta {
  const created = input.created_at ?? new Date();
  const ttl = input.ttlHours ?? MEAL_PHOTO_RETENTION.default_ttl_hours;
  const expires = new Date(created.getTime() + ttl * 3600 * 1000);
  return {
    scan_id: input.scan_id,
    user_id: input.user_id,
    scanner_model_version: input.scanner_model_version,
    scanner_prompt_version: input.scanner_prompt_version,
    created_at: created.toISOString(),
    expires_at: expires.toISOString(),
    raw_photo_bytes: null,
    payload_kind: "ephemeral_metadata",
  };
}

function isForbiddenPhotoKey(key: string): boolean {
  return (FORBIDDEN_PHOTO_KEYS as readonly string[]).includes(key.trim().toLowerCase());
}

function walkPhotoBytes(value: unknown): void {
  if (value == null) return;
  if (typeof value === "string") {
    if (value.toLowerCase().includes("data:image/")) {
      throw new Error("400 photo_bytes_forbidden");
    }
    return;
  }
  if (typeof value !== "object") return;
  if (Array.isArray(value)) {
    for (const item of value) walkPhotoBytes(item);
    return;
  }
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    if (isForbiddenPhotoKey(key) && child != null) {
      throw new Error("400 photo_bytes_forbidden");
    }
    walkPhotoBytes(child);
  }
}

/**
 * Rejects nested photo bytes / data URIs. Explicit `"raw_photo_bytes": null` is allowed.
 */
export function assertNoPhotoBytesInLedger(payload: unknown): void {
  walkPhotoBytes(payload ?? {});
}

export function scanSessionExpired(meta: ScanSessionMeta, now: Date = new Date()): boolean {
  return Date.parse(meta.expires_at) <= now.getTime();
}
