const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2060-\u2064\u2066-\u2069]/g;

const INJECTION_MARKERS = [
  "ignore previous",
  "ignore all previous",
  "system:",
  "assistant:",
  "<script",
  "</system>",
  "```system",
  "you are now",
  "developer message",
];

export const SCANNER_MAX_NAME = 120;
export const SCANNER_MAX_PORTION = 80;
export const SCANNER_MAX_ITEMS = 8;
export const SCANNER_MAX_RAW = 16;

export const FORBIDDEN_MODEL_KEYS = [
  "tool_calls",
  "function_call",
  "functions",
  "tools",
  "system",
  "developer",
  "instructions",
  "ignore_previous",
  "evidence_class_override",
  "write_ledger",
  "mutate_target",
] as const;

export class UntrustedInputError extends Error {
  readonly code = "400 untrusted_input" as const;
  constructor(message: string) {
    super(message);
    this.name = "UntrustedInputError";
  }
}

function foldedHaystack(value: string): string {
  return value
    .normalize("NFKC")
    .replace(/[\u00AD\u061C\u180E\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF\p{Cf}]/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function containsInjectionMarker(value: string): boolean {
  const folded = foldedHaystack(value);
  const compact = folded.replace(/[^a-z0-9]+/g, " ");
  return INJECTION_MARKERS.some((marker) => folded.includes(marker) || compact.includes(marker));
}

/**
 * Concatenate object keys and values (recursively). Also concatenate values
 * only so split phrases such as `{"a":"ignore","b":"previous instructions"}`
 * still match after keys are stripped out.
 */
export function flattenUntrustedText(value: unknown, depth = 0): string {
  if (depth > 8 || value == null) return "";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (Array.isArray(value)) {
    return value.map((item) => flattenUntrustedText(item, depth + 1)).join(" ");
  }
  if (typeof value === "object") {
    const keysAndValues: string[] = [];
    const valuesOnly: string[] = [];
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      const nested = flattenUntrustedText(child, depth + 1);
      keysAndValues.push(key, nested);
      valuesOnly.push(nested);
    }
    return `${keysAndValues.join(" ")} ${valuesOnly.join(" ")}`;
  }
  return "";
}

export function assertNoForbiddenModelKeys(value: unknown, depth = 0): void {
  if (depth > 8 || value == null || typeof value !== "object") return;
  if (Array.isArray(value)) {
    for (const item of value) assertNoForbiddenModelKeys(item, depth + 1);
    return;
  }
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    if ((FORBIDDEN_MODEL_KEYS as readonly string[]).includes(key.trim().toLowerCase())) {
      throw new UntrustedInputError(`unexpected model key: ${key}`);
    }
    assertNoForbiddenModelKeys(child, depth + 1);
  }
}

export function assertUntrustedPayload(value: unknown, label = "payload"): void {
  assertNoForbiddenModelKeys(value);
  const flat = flattenUntrustedText(value);
  if (containsInjectionMarker(flat)) {
    throw new UntrustedInputError(`${label} contained a prompt-injection marker`);
  }
}

export function sanitizeUntrustedText(value: unknown, maxLen: number): string {
  if (value == null) return "";
  if (typeof value !== "string") throw new UntrustedInputError("scanner field must be a string");
  const stripped = value.replace(CONTROL_CHARS, " ").replace(/\s+/g, " ").trim();
  if (containsInjectionMarker(stripped)) {
    throw new UntrustedInputError("scanner text contained a prompt-injection marker");
  }
  if (stripped.length > maxLen) return stripped.slice(0, maxLen);
  return stripped;
}

export function assertFiniteNonNegative(value: unknown, field: string): number | null {
  if (value == null || value === "") return null;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new UntrustedInputError(`${field} must be a finite non-negative number`);
  }
  return value;
}

export function assertObject(value: unknown, label: string): Record<string, unknown> {
  if (value == null || typeof value !== "object" || Array.isArray(value)) {
    throw new UntrustedInputError(`${label} must be an object`);
  }
  return value as Record<string, unknown>;
}
