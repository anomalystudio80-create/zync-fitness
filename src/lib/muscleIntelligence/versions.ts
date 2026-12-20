/**
 * Pinned versions for Muscle Intelligence v1.0-rc5 (PD-3).
 *
 * Historical `as of` queries must replay with the version stored on the
 * workout / exercise instance — never the latest engine code's defaults.
 * Bump these only when the rules themselves change, and keep the old
 * branches callable so a pinned workout does not silently recalculate.
 */
export const RULE_SET_VERSION = "muscle-rules-1.0.0" as const;
export const CLASSIFICATION_VERSION = "muscle-class-1.0.0" as const;
export const SNAPSHOT_SCHEMA_VERSION = 1 as const;

export const DEFAULT_TIMEZONE = "America/Bogota" as const;

export type RuleSetVersion = typeof RULE_SET_VERSION;
export type ClassificationVersion = typeof CLASSIFICATION_VERSION;
