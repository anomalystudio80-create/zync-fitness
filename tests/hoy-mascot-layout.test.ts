import assert from "node:assert/strict";
import { test } from "node:test";

import {
  HERO_MASCOT_BREAKOUT,
  HERO_MASCOT_BUTTON_GAP,
  HOY_MASCOT_LAYOUT,
  chromeFill,
  chromeLabel,
  chromeRing,
  contrastRatio,
  fitMascotAboveActions,
  hoyMascotLayout,
  makeTheme,
} from "../src/lib/splitTheme.ts";

test("every split theme has a Hoy mascot layout with room for title copy", () => {
  for (const [id, fit] of Object.entries(HOY_MASCOT_LAYOUT)) {
    assert.ok(fit.width > 0, `${id} width`);
    assert.ok(fit.height > 0, `${id} height`);
    assert.ok(fit.textInset >= 110, `${id} textInset should clear the mascot column`);
    assert.ok(fit.right >= 12, `${id} stays inset from the card's right edge`);
    // Mid-right in the title/chips band — not stuck in the corner, not over CTAs.
    assert.ok(fit.top >= 24, `${id} top sits in the mid-right band`);
    assert.ok(fit.top <= 40, `${id} top stays above the action stack`);
    assert.ok(fit.height <= 112, `${id} height stays inside the info band`);
    assert.ok(fit.top + fit.height <= 140, `${id} bottom clears the first CTA band`);
  }
  assert.equal(HERO_MASCOT_BREAKOUT, 0);
  assert.equal(HERO_MASCOT_BUTTON_GAP, 10);
  assert.equal(hoyMascotLayout(null).textInset, HOY_MASCOT_LAYOUT.brand.textInset);
});

test("fitMascotAboveActions shrinks so feet stay gap px above the first button", () => {
  const base = hoyMascotLayout("full_body");
  // Typical pick-card layout: actions start ~168px from the card top.
  const fitted = fitMascotAboveActions(base, 168, 10);
  assert.ok(fitted.top + fitted.height <= 158, "bottom clears actionsTop − gap");
  assert.ok(fitted.height <= base.height, "never grows taller than the base pose");
  assert.ok(fitted.width <= base.width, "scales width with height when shrinking");

  const untouched = fitMascotAboveActions(base, null);
  assert.deepEqual(untouched, base);

  // Tight SE card — force a shrink.
  const tight = fitMascotAboveActions(base, 110, 10);
  assert.ok(tight.top + tight.height <= 100, "SE tight card still clears");
  assert.ok(tight.height < base.height, "SE tight card scales the pose down");
});

test("wide-prop poses (PHUL, PPL) tuck further right than upright poses", () => {
  const phul = hoyMascotLayout("phul");
  const ppl = hoyMascotLayout("ppl_6");
  const full = hoyMascotLayout("full_body");
  assert.ok(phul.right >= full.right, "PHUL barbell does not sit further left than upright poses");
  assert.ok(phul.textInset > full.textInset, "PHUL keeps a wider title column inset");
  assert.ok((phul.cropLeft ?? 0) >= 0.2, "PHUL crops the left barbell plates");
  assert.ok(phul.textInset >= 148, "PHUL keeps a wide title column");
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
