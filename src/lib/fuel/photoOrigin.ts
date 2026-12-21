/**
 * Legacy photo-origin tag. Before `fuel_entries.source` allowed `'photo'`,
 * AI meal estimates were stored as `source = "text"` with this invisible
 * marker on the name.
 *
 * New writes persist `source: "photo"` and do not tag the name.
 * Readers still strip/detect the tag so historical rows round-trip as
 * `ai_estimate` / `unconfirmed`.
 */
export const PHOTO_ORIGIN_TAG = "\u2060zync.photo\u2060";

export function hasPhotoOriginTag(name: string): boolean {
  return name.includes(PHOTO_ORIGIN_TAG);
}

export function tagPhotoOriginName(name: string): string {
  if (hasPhotoOriginTag(name)) return name;
  return `${PHOTO_ORIGIN_TAG}${name}`;
}

export function stripPhotoOrigin(name: string): string {
  return name.split(PHOTO_ORIGIN_TAG).join("");
}
