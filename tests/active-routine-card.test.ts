import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { setLanguage } from "../src/i18n/index.ts";
import {
  activeRoutineSubtitle,
  buildActiveWeekDays,
  formatActiveRoutineTitle,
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
  assert.match(src, /adjustsFontSizeToFit/);
  assert.match(src, /formatActiveRoutineTitle/);
  assert.doesNotMatch(src, /t\("routines\.openRoutine"\)/);
  assert.doesNotMatch(src, /styles\.primary/);
});

test("formatActiveRoutineTitle puts the owner line on its own row", () => {
  assert.deepEqual(formatActiveRoutineTitle("Upper/Lower de Pedro"), {
    primary: "Upper/Lower",
    secondary: "de Pedro",
  });
  assert.deepEqual(formatActiveRoutineTitle("Full Body de Pedro"), {
    primary: "Full Body",
    secondary: "de Pedro",
  });
  assert.deepEqual(formatActiveRoutineTitle("PHUL de Pedro"), {
    primary: "PHUL",
    secondary: "de Pedro",
  });
  assert.deepEqual(formatActiveRoutineTitle("Custom"), { primary: "Custom" });
});

test("Rutinas mascot layouts are large right-half frames", () => {
  for (const [id, fit] of Object.entries(RUTINAS_MASCOT_LAYOUT)) {
    assert.ok(fit.width >= 160, `${id} width`);
    assert.ok(fit.height >= 210, `${id} height`);
    assert.ok(fit.right <= 0, `${id} crops at the right edge`);
    assert.ok(fit.textInset >= 140, `${id} keeps title clear`);
  }
  assert.equal(rutinasMascotLayout(null).width, RUTINAS_MASCOT_LAYOUT.brand.width);
});

test("activeRoutineSubtitle is day count · focus parts in Spanish", async () => {
  await setLanguage("es");
  assert.equal(activeRoutineSubtitle("phul", 4), "4 días · Fuerza + hipertrofia");
  assert.equal(activeRoutineSubtitle("arnold", 3), "3 días · Volumen clásico");
  assert.equal(activeRoutineSubtitle("ppl_6", 6), "6 días · Empuje · Jalón · Piernas");
  assert.equal(activeRoutineSubtitle("ppl_3", 3), "3 días · Empuje · Jalón · Piernas");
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

test("Full Body 2-day week strip has exactly two planned dots", () => {
  const three = buildActiveWeekDays("full_body", { trainingDays: 3 });
  assert.equal(three.filter((day) => day.planned).length, 3);
  const two = buildActiveWeekDays("full_body", { trainingDays: 2 });
  assert.equal(two.filter((day) => day.planned).length, 2);
  assert.equal(two[0]!.planned, true);
  assert.equal(two[2]!.planned, true);
  assert.equal(two[4]!.planned, false);
});

test("custom routine week map uses the actual day count", () => {
  const four = buildActiveWeekDays(null, { trainingDays: 4 });
  assert.equal(four.filter((day) => day.planned).length, 4);
  assert.deepEqual(
    four.flatMap((day, index) => (day.planned ? [index] : [])),
    [0, 1, 2, 3],
  );
});
