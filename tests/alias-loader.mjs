import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const srcRoot = path.resolve(import.meta.dirname, "../src");

const stubs = path.resolve(import.meta.dirname, "stubs");
const STUBBED = new Map([
  ["expo-localization", path.join(stubs, "expo-localization.ts")],
  ["@react-native-async-storage/async-storage", path.join(stubs, "async-storage.ts")],
]);

const RASTER = /\.(webp|png|jpe?g|gif|svg)$/i;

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
    if (RASTER.test(resolved) && existsSync(resolved)) {
      return { url: pathToFileURL(resolved).href, shortCircuit: true };
    }
    if (resolved.endsWith(".json") && existsSync(resolved)) {
      return { url: pathToFileURL(resolved).href, shortCircuit: true };
    }
    const hit = firstExisting(resolved);
    if (hit) return { url: pathToFileURL(hit).href, shortCircuit: true };
  }

  return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
  if (url.startsWith("file:")) {
    const file = fileURLToPath(url);
    if (RASTER.test(file)) {
      return {
        format: "module",
        shortCircuit: true,
        source: "export default 1;",
      };
    }
    if (file.endsWith(".json")) {
      const source = readFileSync(file, "utf8");
      return {
        format: "json",
        shortCircuit: true,
        source,
      };
    }
  }
  return nextLoad(url, context);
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
