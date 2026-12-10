import assert from "node:assert/strict";
import { test } from "node:test";

import {
  HERO_MASCOT_BREAKOUT,
  HOY_MASCOT_LAYOUT,
  chromeFill,
  chromeLabel,
  chromeRing,
  contrastRatio,
  hoyMascotLayout,
  makeTheme,
} from "../src/lib/splitTheme.ts";

test("every split theme has a Hoy mascot layout with room for title copy", () => {
  for (const [id, fit] of Object.entries(HOY_MASCOT_LAYOUT)) {
    assert.ok(fit.width > 0, `${id} width`);
    assert.ok(fit.height > 0, `${id} height`);
    assert.ok(fit.textInset >= 110, `${id} textInset should clear the mascot column`);
    assert.ok(fit.right >= 12, `${id} stays inset from the card's right edge`);
    assert.ok(fit.top >= 36, `${id} top sits in the mid-right band`);
    assert.ok(fit.top <= 60, `${id} top stays above the action stack`);
    assert.ok(fit.height <= 136, `${id} height stays inside the card`);
  }
  assert.equal(HERO_MASCOT_BREAKOUT, 0);
  assert.equal(hoyMascotLayout(null).textInset, HOY_MASCOT_LAYOUT.brand.textInset);
});

test("wide-prop poses (PHUL, PPL) tuck further right than upright poses", () => {
  const phul = hoyMascotLayout("phul");
  const ppl = hoyMascotLayout("ppl_6");
  const full = hoyMascotLayout("full_body");
  assert.ok(phul.right >= full.right, "PHUL barbell does not sit further left than upright poses");
  assert.ok(phul.textInset > full.textInset, "PHUL keeps a wider title column inset");
  assert.ok((phul.cropLeft ?? 0) >= 0.2, "PHUL crops the left barbell plates");
  assert.ok(phul.textInset >= 150, "PHUL keeps a wide title column");
  assert.ok(ppl.right >= full.right, "PPL bar stays inset");
  assert.ok(ppl.textInset >= full.textInset);
  assert.ok((ppl.cropLeft ?? 0) > 0, "PPL crops the sled/bar overhang");
});

test("week chrome mutes neon accents toward the deep panel", () => {
  for (const id of ["full_body", "upper_lower", "ppl_6", "arnold", "bro", "phul"] as const) {
    const theme = makeTheme(id);
    const fill = chromeFill(theme);
    const ring = chromeRing(theme);
    assert.notEqual(fill.toLowerCase(), theme.a.toLowerCase(), `${id} fill is deeper than raw a`);
    assert.notEqual(ring[0]!.toLowerCase(), theme.a.toLowerCase(), `${id} ring start is muted`);
  }
});

test("today label tint stays readable on the dark week card", () => {
  const surface = "#1C1E26";
  for (const id of ["full_body", "upper_lower", "ppl_6", "arnold", "bro", "phul"] as const) {
    const label = chromeLabel(makeTheme(id));
    assert.ok(contrastRatio(label, surface) >= 4.5, `${id} label contrast`);
  }
});
