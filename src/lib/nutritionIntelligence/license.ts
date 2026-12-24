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

export const BLOCKED_COMPOSITION_SOURCES = [
  "icbf_tcac_2018",
  "icbf_tcac",
  "tabla_icbf",
] as const;

export type CatalogIngestDraft = {
  food_id: string;
  license_tag: string;
  composition_source: string;
  source_id?: string | null;
  source_version?: string | null;
};

export class ICBFAuthorizationError extends Error {
  readonly code = "403 icbf_unauthorized" as const;
  constructor(message = `ICBF TCAC 2018 ingestion blocked. ${ICBF_PROHIBITION_ES}`) {
    super(message);
    this.name = "ICBFAuthorizationError";
  }
}

export function isIcbfAuthorized(): boolean {
  return ICBF_TCAC_2018_AUTHORIZED;
}

export function looksLikeIcbf(draft: CatalogIngestDraft): boolean {
  const id = draft.food_id.toLowerCase();
  const source = draft.composition_source.toLowerCase();
  const tag = draft.license_tag.toLowerCase();
  return (
    id.startsWith("icbf:") ||
    tag === "icbf_authorized" ||
    source.includes("icbf") ||
    BLOCKED_COMPOSITION_SOURCES.includes(source as (typeof BLOCKED_COMPOSITION_SOURCES)[number])
  );
}

/**
 * Hard NPD-2 gate. Written ICBF authorization is locked false in V1.
 * Rejects icbf_authorized / icbf:* / icbf_tcac_2018 drafts.
 */
export function assertCatalogIngestAllowed(draft: CatalogIngestDraft): void {
  if (looksLikeIcbf(draft) && !isIcbfAuthorized()) {
    throw new ICBFAuthorizationError();
  }
  if (draft.license_tag === "icbf_authorized" && !isIcbfAuthorized()) {
    throw new ICBFAuthorizationError();
  }
}

export function isCommerciallyUsableLicense(tag: LicenseTag): boolean {
  if (tag === "icbf_authorized") return isIcbfAuthorized();
  return (AUTHORIZED_INGESTION_LICENSES as readonly string[]).includes(tag);
}
