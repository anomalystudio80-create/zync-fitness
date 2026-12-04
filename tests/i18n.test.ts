import assert from "node:assert/strict";
import { test } from "node:test";

import en from "../src/i18n/en.ts";
import es from "../src/i18n/es.ts";

type Tree = { [key: string]: string | Tree };

function leaves(tree: Tree, prefix = ""): Map<string, string> {
  const out = new Map<string, string>();
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === "string") out.set(path, value);
    else for (const [k, v] of leaves(value, path)) out.set(k, v);
  }
  return out;
}

const placeholders = (text: string) =>
  [...text.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort().join(",");

const EN = leaves(en as unknown as Tree);
const ES = leaves(es as unknown as Tree);

test("Spanish has exactly the English keys", () => {
  assert.deepEqual([...ES.keys()].sort(), [...EN.keys()].sort());
});

test("Spanish strings keep the same {{placeholders}}", () => {
  for (const [key, text] of EN) {
    assert.equal(placeholders(ES.get(key) ?? ""), placeholders(text), key);
  }
});

test("v1.1 strings exist and are translated", () => {
  for (const key of ["keyboard.done", "chat.newDay", "chat.engineEdge", "fallback.pushTitle", "fallback.insightSession"]) {
    assert.ok(EN.get(key), `en ${key}`);
    assert.ok(ES.get(key), `es ${key}`);
  }
  assert.equal(ES.get("keyboard.done"), "Listo");
  assert.notEqual(ES.get("chat.newDay"), EN.get("chat.newDay"));
});
