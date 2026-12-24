import { ICBF_TCAC_2018_AUTHORIZED } from "@/lib/nutritionIntelligence/versions";
import type { LicenseTag } from "@/lib/nutritionIntelligence/types";

export const ICBF_PROHIBITION_ES =
  "Prohibida su reproducción total o parcial sin la debida autorización del ICBF.";

export const AUTHORIZED_INGESTION_LICENSES: readonly LicenseTag[] = [
  "usda_cc0",
  "public_domain_cc0",
  "zync_recipe_cc0",
  "zync_decomposed_cc0",
  "user_transcribed_label",
];

export type CatalogIngestDraft = {
  food_id: string;
  license_tag: string;
  composition_source: string;
  source_id?: string | null;
  source_version?: string | null;
  source_ref_code?: string | null;
};

export class ICBFAuthorizationError extends Error {
  readonly code = "403 icbf_unauthorized" as const;
  constructor(message = `ICBF TCAC 2018 ingestion blocked. ${ICBF_PROHIBITION_ES}`) {
    super(message);
    this.name = "ICBFAuthorizationError";
  }
}

export class InvalidLicenseTagError extends Error {
  readonly code = "400 invalid_license_tag" as const;
  constructor(tag: string) {
    super(`400 invalid_license_tag: ${tag}`);
    this.name = "InvalidLicenseTagError";
  }
}

export function isIcbfAuthorized(): boolean {
  return ICBF_TCAC_2018_AUTHORIZED;
}

/** Format / zero-width / bidi / variation-selector characters stripped before ICBF checks. */
const FORMAT_CHARS =
  /[\u00AD\u061C\u180E\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF\uFE00-\uFE0F\p{Cf}]/gu;

/**
 * NFKC (fullwidth → ASCII), strip invisible/format chars, drop combining
 * marks, lowercase, collapse non-alphanumerics to spaces.
 */
export function foldProvenance(value: string | null | undefined): string {
  return (value ?? "")
    .normalize("NFKC")
    .replace(FORMAT_CHARS, "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Same fold with separators removed so `I C B F` and `ic\u200bbf` match `icbf`. */
export function compactProvenance(value: string | null | undefined): string {
  return foldProvenance(value).replace(/[^a-z0-9]/g, "");
}

function provenanceBlob(draft: CatalogIngestDraft): string {
  return compactProvenance(
    [
      draft.food_id,
      draft.license_tag,
      draft.composition_source,
      draft.source_id,
      draft.source_version,
      draft.source_ref_code,
    ]
      .filter((part) => part != null && String(part).length > 0)
      .join(" "),
  );
}

/**
 * Substring match on compacted provenance: icbf, tcac, or
 * tabladecomposicion (accent-normalized, separators stripped).
 */
export function looksLikeIcbf(draft: CatalogIngestDraft): boolean {
  const blob = provenanceBlob(draft);
  return blob.includes("icbf") || blob.includes("tcac") || blob.includes("tabladecomposicion");
}

export function isApprovedIngestLicense(tag: string): boolean {
  const folded = foldProvenance(tag).replace(/ /g, "_");
  return (AUTHORIZED_INGESTION_LICENSES as readonly string[]).includes(folded);
}

/**
 * Hard NPD-2 gate. Written ICBF authorization is locked false in V1.
 * Rejects ICBF/TCAC/tabla-de-composicion variants and unknown license tags.
 */
export function assertCatalogIngestAllowed(draft: CatalogIngestDraft): void {
  if (looksLikeIcbf(draft) && !isIcbfAuthorized()) {
    throw new ICBFAuthorizationError();
  }
  if (!isApprovedIngestLicense(draft.license_tag)) {
    if (looksLikeIcbf({ ...draft, food_id: "", composition_source: "", source_id: draft.license_tag })) {
      throw new ICBFAuthorizationError();
    }
    throw new InvalidLicenseTagError(draft.license_tag);
  }
}

export function isCommerciallyUsableLicense(tag: LicenseTag): boolean {
  if (tag === "icbf_authorized") return isIcbfAuthorized();
  return (AUTHORIZED_INGESTION_LICENSES as readonly string[]).includes(tag);
}
