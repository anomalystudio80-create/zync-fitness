import assert from "node:assert/strict";
import { test } from "node:test";

import en from "../src/i18n/en.ts";
import es from "../src/i18n/es.ts";
import { macroRings, macrosComplete, shouldShowMacroComplete } from "../src/lib/fuel/macroComplete.ts";
import { emptySets } from "../src/lib/ghostSets.ts";
import {
  greetingFor,
  mondayOf,
  ringProgress,
  shouldCelebrate,
  splitMinutes,
  summarizeWeek,
  workoutKcal,
} from "../src/lib/weekProgress.ts";
import {
  bumpRep,
  confirmWithReps,
  countdownElapsedSeconds,
  countdownLeft,
  firstOpenSet,
  formatClock,
  nextOpenExercise,
  pauseCountdown,
  resumeCountdown,
  segmentFill,
  setProgress,
  startCountdown,
  targetReps,
  timedMinutesLogged,
} from "../src/lib/workoutRunner.ts";
import type { WorkoutWithExercises } from "../src/types/database.ts";

const lift = (id: string, sets = 3) => ({
  id,
  workout_id: "w",
  exercise_name: id,
  sets,
  reps: 10,
  weight_used: 20,
  time_minutes: null,
  target_muscles: [],
  position: 0,
});

const workout = (id: string, date: string, status: "Completed" | "Pending", type: "Workout" | "Active Recovery" = "Workout"): WorkoutWithExercises => ({
  id,
  user_id: "u",
  type,
  status,
  date,
  user_feedback: null,
  created_at: `${date}T12:00:00Z`,
  exercises: [lift(`${id}-a`), lift(`${id}-b`)],
});

test("week starts on Monday", () => {
  assert.equal(mondayOf("2026-11-26"), "2026-11-23"); // Thursday
  assert.equal(mondayOf("2026-11-23"), "2026-11-23");
  assert.equal(mondayOf("2026-11-29"), "2026-11-23"); // Sunday
});

test("weekly ring counts this week's training sessions; recovery checks the day but not the ring", () => {
  const history = [
    workout("mon", "2026-11-23", "Completed"),
    workout("tue", "2026-11-24", "Completed", "Active Recovery"),
    workout("wed", "2026-11-25", "Completed"),
    workout("lastweek", "2026-11-20", "Completed"),
  ];
  const today = workout("thu", "2026-11-26", "Completed");
  const week = summarizeWeek({ history, todaySession: today, today: "2026-11-26", weeklyTarget: 5, weightKg: 80 });
  assert.equal(week.done, 3);
  assert.equal(week.doneBeforeToday, 2);
  assert.equal(week.target, 5);
  assert.equal(week.completedToday, true);
  assert.deepEqual(week.days.map((d) => d.done), [true, true, true, true, false, false, false]);
  assert.deepEqual(week.days.map((d) => d.isToday), [false, false, false, true, false, false, false]);
  assert.ok(week.kcal > 0 && week.activeMinutes > 0);
  const pending = summarizeWeek({ history, todaySession: workout("thu", "2026-11-26", "Pending"), today: "2026-11-26" });
  assert.equal(pending.done, 2);
  assert.equal(pending.target, 3);
  assert.equal(pending.completedToday, false);
});

test("ring progress, time split, greeting", () => {
  assert.equal(ringProgress(4, 5), 0.8);
  assert.equal(ringProgress(7, 5), 1);
  assert.equal(ringProgress(1, 0), 0);
  assert.deepEqual(splitMinutes(155), { hours: 2, minutes: 35 });
  assert.equal(greetingFor(8), "morning");
  assert.equal(greetingFor(16), "afternoon");
  assert.equal(greetingFor(22), "evening");
  assert.equal(greetingFor(2), "evening");
});

test("kcal estimate scales with body weight and has a sane default", () => {
  const w = workout("x", "2026-11-26", "Completed");
  assert.ok(workoutKcal(w, 100) > workoutKcal(w, 60));
  assert.equal(workoutKcal(w, null), workoutKcal(w, 70));
  assert.ok(workoutKcal({ ...w, type: "Active Recovery" }, 70) < workoutKcal(w, 70));
});

test("celebration plays once per day, only after a check-in", () => {
  assert.equal(shouldCelebrate({ completedToday: true, today: "2026-11-26", celebratedOn: null }), true);
  assert.equal(shouldCelebrate({ completedToday: true, today: "2026-11-26", celebratedOn: "2026-11-26" }), false);
  assert.equal(shouldCelebrate({ completedToday: true, today: "2026-11-27", celebratedOn: "2026-11-26" }), true);
  assert.equal(shouldCelebrate({ completedToday: false, today: "2026-11-26", celebratedOn: null }), false);
});

test("macros complete: calories in window and protein on target, once per day", () => {
  const target = { calories: 2150, protein_g: 160, carbs_g: 230, fat_g: 72 };
  assert.equal(macrosComplete({ calories: 2150, protein: 160, carbs: 220, fat: 70 }, target), true);
  assert.equal(macrosComplete({ calories: 2000, protein: 160, carbs: 220, fat: 70 }, target), false); // 93%
  assert.equal(macrosComplete({ calories: 2500, protein: 160, carbs: 220, fat: 70 }, target), false); // over
  assert.equal(macrosComplete({ calories: 2150, protein: 140, carbs: 220, fat: 70 }, target), false);
  assert.equal(macrosComplete({ calories: 2150, protein: 160, carbs: 0, fat: 0 }, null), false);
  assert.equal(shouldShowMacroComplete({ complete: true, today: "2026-11-26", shownOn: null }), true);
  assert.equal(shouldShowMacroComplete({ complete: true, today: "2026-11-26", shownOn: "2026-11-26" }), false);
  assert.equal(shouldShowMacroComplete({ complete: false, today: "2026-11-26", shownOn: null }), false);
  const rings = macroRings({ calories: 2150, protein: 160, carbs: 220, fat: 70 }, target);
  assert.deepEqual(rings.map((r) => r.key), ["calories", "protein", "carbs", "fat"]);
  assert.equal(rings[2]!.progress, 220 / 230);
  assert.equal(rings[0]!.progress, 1);
});

test("player: rep ring + Serie hecha map onto the existing set drafts", () => {
  const ghost = { reps: 10, weightKg: 20 };
  const rows = emptySets(3);
  assert.equal(firstOpenSet(rows), 0);
  assert.equal(bumpRep(6), 7);
  assert.equal(bumpRep(500), 500);
  const tapped = confirmWithReps(rows[0]!, ghost, 7);
  assert.deepEqual(tapped, {
    reps: 7,
    weightKg: 20,
    confirmed: true,
    set_type: "working",
    value_origin: "edited",
    confirmed_by: "player",
  });
  const untapped = confirmWithReps(rows[1]!, ghost, 0);
  assert.deepEqual(
    untapped,
    {
      reps: 10,
      weightKg: 20,
      confirmed: true,
      set_type: "working",
      value_origin: "accepted_prefill",
      confirmed_by: "player",
    },
    "no taps keeps the one-tap ghost log",
  );
  const next = [tapped, untapped, rows[2]!];
  assert.equal(firstOpenSet(next), 2);
  assert.equal(setProgress(next), 2 / 3);
  assert.equal(firstOpenSet([tapped, untapped, tapped]), -1);
  assert.equal(targetReps(null, 12), 12);
  assert.equal(targetReps(null, null), null);
});

test("player: next exercise wraps to skipped ones, null when all done", () => {
  assert.equal(nextOpenExercise([true, false, false, false], 1), 2);
  assert.equal(nextOpenExercise([false, true, true, true], 3), 0);
  assert.equal(nextOpenExercise([true, true, true], 1), null);
  assert.equal(segmentFill({ timed: false, timedDone: false, setFraction: 0.5 }), 0.5);
  assert.equal(segmentFill({ timed: true, timedDone: true, setFraction: 0 }), 1);
});

test("player: countdown pauses and timed minutes are honest", () => {
  let clock = startCountdown(90, 0);
  assert.equal(countdownLeft(clock, 30_000), 60);
  clock = pauseCountdown(clock, 30_000);
  assert.equal(countdownLeft(clock, 90_000), 60, "paused clock doesn't move");
  clock = resumeCountdown(clock, 90_000);
  assert.equal(countdownLeft(clock, 100_000), 50);
  assert.equal(countdownElapsedSeconds(clock, 100_000), 40);
  assert.equal(countdownLeft(clock, 999_000), 0);
  assert.equal(formatClock(65), "1:05");
  assert.equal(timedMinutesLogged(10, 600, true), 10);
  assert.equal(timedMinutesLogged(10, 125, false), 3);
  assert.equal(timedMinutesLogged(10, 5, false), 1);
  assert.equal(timedMinutesLogged(10, 1200, false), 10);
});

test("refresh copy exists in ES and EN", () => {
  const get = (tree: unknown, key: string) =>
    key.split(".").reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], tree);
  const pairs: Array<[string, string]> = [
    ["todayHero.readyName", "¿Listo, {{name}}?"],
    ["todayHero.todayWorkout", "Entreno de hoy"],
    ["todayHero.talkCoach", "Habla con el coach"],
    ["todayHero.startWorkout", "Empezar entreno"],
    ["todayHero.doneKicker", "Completado hoy"],
    ["todayHero.logged", "Entreno registrado"],
    ["todayHero.comeBack", "Vuelve mañana para {{next}}"],
    ["player.tapHint", "Toca el anillo para sumar rep"],
    ["player.setDone", "Serie hecha"],
    ["player.swipeHint", "Desliza para ver la rutina completa"],
    ["player.next", "Siguiente"],
    ["complete.share", "Compartir"],
    ["complete.done", "Listo"],
    ["macros.titleAccent", "completados!"],
  ];
  for (const [key, value] of pairs) {
    assert.equal(get(es, key), value, key);
    assert.equal(typeof get(en, key), "string", `en ${key}`);
  }
  assert.equal(get(es, "todayHero.streakDays_other"), "¡Racha de {{count}} días!");
});

test("round-3 app-wide copy exists in ES and EN with matching keys", () => {
  const get = (tree: unknown, key: string) =>
    key.split(".").reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], tree);
  const keys = [
    "states.loading",
    "states.errorTitle",
    "states.errorBody",
    "states.retry",
    "states.historyError",
    "coachUi.kicker",
    "coachUi.typing",
    "coachUi.emptyTitle",
    "coachUi.exercises_other",
    "profileUi.title",
    "scanUi.title",
    "scanUi.body",
    "scanUi.or",
    "scanUi.kcal",
  ];
  for (const key of keys) {
    assert.equal(typeof get(es, key), "string", `es ${key}`);
    assert.equal(typeof get(en, key), "string", `en ${key}`);
  }
  assert.equal(get(es, "coachUi.typing"), "El coach está escribiendo…");
  assert.doesNotMatch(String(get(es, "scanUi.body")), /\d/, "scan copy never mentions a number (daily cap stays unmentioned)");
});

test("analytics module slots exist and render nothing until a module is added", async () => {
  const { readFileSync } = await import("node:fs");
  const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
  const slot = read("src/components/ui/ModuleSlot.tsx");
  assert.match(slot, /if \(!children\) return null;/);
  assert.match(read("app/(tabs)/index.tsx"), /<ModuleSlot id="today\.belowPanels" \/>/);
  const progress = read("app/(tabs)/progress.tsx");
  assert.match(progress, /<ModuleSlot id="progress\.belowSummary" \/>/);
  assert.match(progress, /<ModuleSlot id="progress\.bottom" \/>/);
});

test("indigo glow stays reserved for reward moments", async () => {
  const { readFileSync } = await import("node:fs");
  const glow = readFileSync(new URL("../src/components/ui/HeroGlow.tsx", import.meta.url), "utf8");
  const warm = glow.slice(glow.indexOf("function WarmGlow"));
  assert.doesNotMatch(warm, /5B4BFF|1A1580|171452/i, "everyday glow is orange only");
});


test("round-3 leftover screens: i18n covers former hardcoded English", () => {
  const get = (tree: unknown, key: string) =>
    key.split(".").reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], tree);
  assert.equal(get(es, "streak.dayStreak"), "Racha de {{count}} días");
  assert.equal(get(es, "muscleSheet.body"), "Cuéntale al coach cómo se siente este grupo, o fíjalo como objetivo de hoy.");
  assert.equal(get(es, "splash.tagline"), "Tu entrenador de fitness con IA.");
  assert.equal(get(es, "auth.welcome"), "Bienvenido");
  for (const key of ["splash.tagline", "muscleSheet.body", "auth.welcome", "auth.signInTab", "auth.signUpTab"]) {
    assert.equal(typeof get(en, key), "string", `en ${key}`);
    assert.equal(typeof get(es, key), "string", `es ${key}`);
  }
});

test("streak and muscle sheets no longer hardcode English copy", async () => {
  const { readFileSync } = await import("node:fs");
  const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
  assert.match(read("src/components/streak/StreakSheet.tsx"), /t\("streak\.dayStreak"/);
  assert.doesNotMatch(read("src/components/streak/StreakSheet.tsx"), /day streak/i);
  assert.match(read("src/components/avatar/MuscleSheet.tsx"), /t\("muscleSheet\.body"\)/);
  assert.doesNotMatch(read("src/components/avatar/MuscleSheet.tsx"), /Tell the coach how this group feels/);
});
