import assert from "node:assert/strict";
import { test } from "node:test";

import {
  SPLIT_THEMES,
  contrastRatio,
  makeTheme,
  themeForSplitKind,
} from "../src/lib/splitTheme.ts";
import { SPLIT_KINDS } from "../src/lib/routines/types.ts";
import { SPLIT_VISUAL } from "../src/lib/routines/splitVisual.ts";
import { ZYNC } from "../src/lib/theme.ts";

test("SPLIT_THEMES matches split-card visual tokens for every kind", () => {
  for (const kind of SPLIT_KINDS) {
    const theme = makeTheme(kind);
    const visual = SPLIT_VISUAL[kind];
    assert.equal(theme.a, visual.a, `${kind}.a`);
    assert.equal(theme.b, visual.b, `${kind}.b`);
    assert.equal(theme.deep, visual.deep, `${kind}.deep`);
    assert.equal(theme.ghost, visual.ghostWord, `${kind}.ghost`);
    assert.equal(theme.ramp.length, 6);
  }
  assert.equal(makeTheme("ppl_6").ghost, "PPL");
  assert.equal(SPLIT_VISUAL.ppl_6.ghostWord, "PPL");
});

test("brand fallback uses orange CTA tokens", () => {
  const brand = makeTheme("brand");
  assert.equal(brand.id, "brand");
  assert.equal(brand.a, ZYNC.orange);
  assert.equal(themeForSplitKind("custom").id, "brand");
  assert.equal(themeForSplitKind(null).id, "brand");
});

test("hi on obsidian and on on midpoint meet contrast floors", () => {
  for (const id of Object.keys(SPLIT_THEMES) as (keyof typeof SPLIT_THEMES)[]) {
    const theme = SPLIT_THEMES[id];
    assert.ok(
      contrastRatio(theme.hi, ZYNC.obsidian) >= 4.5,
      `${id} hi contrast ${contrastRatio(theme.hi, ZYNC.obsidian).toFixed(2)}`,
    );
    assert.ok(
      contrastRatio(theme.on, theme.mid) >= 4.5,
      `${id} on contrast ${contrastRatio(theme.on, theme.mid).toFixed(2)}`,
    );
  }
});
