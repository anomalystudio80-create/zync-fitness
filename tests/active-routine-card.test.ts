import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { setLanguage } from "../src/i18n/index.ts";
import {
  activeRoutineSubtitle,
  buildActiveWeekDays,
} from "../src/lib/routines/activeCard.ts";
import { RUTINAS_MASCOT_LAYOUT, rutinasMascotLayout } from "../src/lib/splitTheme.ts";

const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

test("ActiveRoutineCard follows mock-v2: Activa pill, week strip, Editar, whole-card tap", () => {
  const src = read("src/components/routines/ActiveRoutineCard.tsx");
  assert.match(src, /activePill/);
  assert.match(src, /activeDot/);
  assert.match(src, /rutinasMascotLayout/);
  assert.match(src, /active-routine-edit/);
  assert.match(src, /onPress=\{onPress\}/);
  assert.doesNotMatch(src, /t\("routines\.openRoutine"\)/);
  assert.doesNotMatch(src, /styles\.primary/);
});

test("Rutinas mascot layouts are large right-half frames", () => {
  for (const [id, fit] of Object.entries(RUTINAS_MASCOT_LAYOUT)) {
    assert.ok(fit.width >= 170, `${id} width`);
    assert.ok(fit.height >= 210, `${id} height`);
    assert.ok(fit.right <= 0, `${id} crops at the right edge`);
    assert.ok(fit.textInset >= 160, `${id} keeps title clear`);
  }
  assert.equal(rutinasMascotLayout(null).width, RUTINAS_MASCOT_LAYOUT.brand.width);
});

test("activeRoutineSubtitle is day count · focus parts in Spanish", async () => {
  await setLanguage("es");
  assert.equal(activeRoutineSubtitle("phul", 4), "4 días · Fuerza + hipertrofia");
  assert.equal(activeRoutineSubtitle("arnold", 3), "3 días · Volumen clásico");
  assert.equal(activeRoutineSubtitle("ppl_6", 6), "6 días · Empuje · Jalón · Core");
  assert.equal(activeRoutineSubtitle("upper_lower", 4), "4 días · Superior · Inferior");
});

test("buildActiveWeekDays marks planned / done / today", () => {
  const days = buildActiveWeekDays("phul", { todayIndex: 3, doneIndexes: [0, 1] });
  assert.equal(days.length, 7);
  assert.equal(days[0]!.done, true);
  assert.equal(days[0]!.planned, true);
  assert.equal(days[2]!.planned, false);
  assert.equal(days[3]!.isToday, true);
  assert.equal(days[3]!.planned, true);
  assert.equal(days[4]!.planned, true);
  assert.equal(days[4]!.done, false);
});
