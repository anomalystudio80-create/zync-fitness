import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const srcRoot = path.resolve(import.meta.dirname, "../src");

const stubs = path.resolve(import.meta.dirname, "stubs");
const STUBBED = new Map([
  ["expo-localization", path.join(stubs, "expo-localization.ts")],
  ["@react-native-async-storage/async-storage", path.join(stubs, "async-storage.ts")],
]);

export async function resolve(specifier, context, nextResolve) {
  const stub = STUBBED.get(specifier);
  if (stub) return asFile(stub, specifier);

  if (specifier.startsWith("@/")) {
    return asFile(path.join(srcRoot, specifier.slice(2)), specifier);
  }

  if (
    (specifier.startsWith("./") || specifier.startsWith("../")) &&
    context.parentURL
  ) {
    const parentDir = path.dirname(fileURLToPath(context.parentURL));
    const resolved = path.resolve(parentDir, specifier);
    const hit = firstExisting(resolved);
    if (hit) return { url: pathToFileURL(hit).href, shortCircuit: true };
  }

  return nextResolve(specifier, context);
}

function asFile(base, specifier) {
  const hit = firstExisting(base);
  if (!hit) throw new Error(`Cannot resolve ${specifier}`);
  return { url: pathToFileURL(hit).href, shortCircuit: true };
}

function firstExisting(base) {
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    path.join(base, "index.ts"),
    path.join(base, "index.tsx"),
  ];
  return candidates.find((file) => existsSync(file) && statSync(file).isFile()) ?? null;
}
