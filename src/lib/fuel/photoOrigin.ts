/**
 * Live `fuel_entries_source_check` is still (`text | template | manual`).
 * Photo estimates cannot be stored as `source = "photo"` until
 * `20261220002000_macro_intelligence_ledger.sql` is applied live.
 *
 * Origin is tagged on the stored name so a round-trip never looks like a
 * verified `text` row. Display helpers strip the tag.
 *
 * TODO: swap to the dedicated origin column once migration
 * `20261220002000_macro_intelligence_ledger.sql` is applied live.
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
