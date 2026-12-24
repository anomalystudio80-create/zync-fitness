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

export class UntrustedInputError extends Error {
  readonly code = "400 untrusted_input" as const;
  constructor(message: string) {
    super(message);
    this.name = "UntrustedInputError";
  }
}

export function sanitizeUntrustedText(value: unknown, maxLen: number): string {
  if (value == null) return "";
  if (typeof value !== "string") throw new UntrustedInputError("scanner field must be a string");
  const stripped = value.replace(CONTROL_CHARS, " ").replace(/\s+/g, " ").trim();
  const folded = stripped.toLowerCase();
  if (INJECTION_MARKERS.some((marker) => folded.includes(marker))) {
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
