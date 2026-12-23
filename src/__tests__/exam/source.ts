import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { expect } from "./harness.ts";

const examDir = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(examDir, "../../..");

export function readSrc(rel: string): string {
  return readFileSync(path.join(REPO_ROOT, rel), "utf8");
}

export function srcHas(rel: string, pattern: RegExp): boolean {
  return pattern.test(readSrc(rel));
}

export function expectSrcMatch(rel: string, pattern: RegExp, message: string): void {
  expect(srcHas(rel, pattern), `${message}\n  file: ${rel}\n  pattern: ${pattern}`);
}

export function expectSrcNoMatch(rel: string, pattern: RegExp, message: string): void {
  expect(!srcHas(rel, pattern), `${message}\n  file: ${rel}\n  pattern: ${pattern}`);
}

/** Slice a source file around a named function / const for tighter assertions. */
export function excerpt(rel: string, start: RegExp, end: RegExp, maxChars = 4000): string {
  const src = readSrc(rel);
  const from = src.search(start);
  expect(from >= 0, `${rel} is missing ${start}`);
  const rest = src.slice(from);
  const until = rest.search(end);
  return until > 0 ? rest.slice(0, Math.min(until, maxChars)) : rest.slice(0, maxChars);
}
