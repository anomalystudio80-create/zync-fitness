import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

import {
  decideMealScan,
  MEAL_SCAN_PREMIUM_DAILY,
  MAX_ESTIMATE_ITEMS,
  MAX_IMAGE_BASE64_CHARS,
  MEAL_PHOTO_BODY_BYTES,
  MEAL_PHOTO_MAX_SIDE,
  parseMealEstimate,
  resizeTarget,
  validateMealPhotoRequest,
} from "../src/lib/fuel/mealScan.ts";
import { classifyScanError, photoEstimateToFoods } from "../src/lib/fuel/photoFoods.ts";
import { applyCalorieCorrection, mealReadyToSave } from "../src/lib/fuel/parseMealText.ts";
import {
  hasPhotoOriginTag,
  PHOTO_ORIGIN_TAG,
  stripPhotoOrigin,
} from "../src/lib/fuel/photoOrigin.ts";
import { entrySourceForFood, persistableFuelName } from "../src/lib/fuel/totals.ts";

const root = path.resolve(import.meta.dirname, "..");
const read = (file: string) => readFileSync(path.join(root, file), "utf8");
const jpeg = "/9j/" + "A".repeat(996);

test("server and app copies of mealScan stay in lockstep", () => {
  const body = (file: string) => read(file).split("\n").slice(1).join("\n");
  assert.equal(body("src/lib/fuel/mealScan.ts"), body("supabase/functions/_shared/mealScan.ts"));
});

test("photo request validation: JPEG base64 only, size-capped", () => {
  assert.deepEqual(validateMealPhotoRequest({ image: jpeg }), { ok: true, value: { imageBase64: jpeg, hint: null } });
  assert.equal(validateMealPhotoRequest({ image: `data:image/jpeg;base64,${jpeg}` }).ok, true);
  assert.deepEqual(validateMealPhotoRequest({}), { ok: false, error: "missing-image" });
  assert.deepEqual(validateMealPhotoRequest(null), { ok: false, error: "missing-image" });
  assert.deepEqual(validateMealPhotoRequest({ image: "/9j/" + "A".repeat(MAX_IMAGE_BASE64_CHARS) }), {
    ok: false,
    error: "image-too-large",
  });
  assert.deepEqual(validateMealPhotoRequest({ image: "iVBORw0K" + "A".repeat(992) }), { ok: false, error: "not-jpeg" });
  assert.deepEqual(validateMealPhotoRequest({ image: "/9j/<script>" + "A".repeat(988) }), { ok: false, error: "bad-encoding" });
  assert.deepEqual(validateMealPhotoRequest({ image: "/9j/AAA" }), { ok: false, error: "bad-encoding" });
  const hinted = validateMealPhotoRequest({ image: jpeg, hint: "  arepa   con queso " + "x".repeat(300) });
  assert.ok(hinted.ok && hinted.value.hint && hinted.value.hint.length <= 120 && hinted.value.hint.startsWith("arepa con queso"));
  assert.ok(MAX_IMAGE_BASE64_CHARS + 2_000 < MEAL_PHOTO_BODY_BYTES, "body cap leaves room for the JSON wrapper");
});

test("scan limits: Premium only, 3 a day; free users get none", () => {
  assert.equal(MEAL_SCAN_PREMIUM_DAILY, 3);
  assert.deepEqual(decideMealScan({ premium: false, todayScans: 0 }), { allowed: false, reason: "premium-required" });
  assert.deepEqual(decideMealScan({ premium: true, todayScans: 0 }), { allowed: true, remaining: 2 });
  assert.deepEqual(decideMealScan({ premium: true, todayScans: 2 }), { allowed: true, remaining: 0 });
  assert.deepEqual(decideMealScan({ premium: true, todayScans: 3 }), { allowed: false, reason: "scan-daily-limit" });
});

test("model output parsing: clamps, recomputes totals, rejects non-food", () => {
  const estimate = parseMealEstimate(
    JSON.stringify({
      is_food: true,
      items: [
        { name: "Arroz blanco", portion: "1 taza", grams: 160, kcal: 205.4, protein_g: 4.2, carbs_g: 45, fat_g: 0.4, confidence: "high" },
        { name: "  Pollo\n<b>asado</b> ", portion: "1 presa", grams: null, kcal: 99999, protein_g: 900, carbs_g: -3, fat_g: "12", confidence: "weird" },
        { name: "", kcal: 100 },
        { name: "Sin kcal", kcal: "n/a" },
      ],
      total: { kcal: 1 },
    }),
  );
  assert.ok(estimate);
  assert.equal(estimate.items.length, 2);
  assert.deepEqual(estimate.items[0], {
    name: "Arroz blanco",
    portion: "1 taza",
    grams: 160,
    kcal: 205,
    protein_g: 4,
    carbs_g: 45,
    fat_g: 0,
    confidence: "high",
  });
  const chicken = estimate.items[1]!;
  assert.equal(chicken.name, "Pollo b asado /b");
  assert.equal(chicken.kcal, 2500);
  assert.equal(chicken.protein_g, 250);
  assert.equal(chicken.carbs_g, 0);
  assert.equal(chicken.fat_g, 12);
  assert.equal(chicken.confidence, "medium");
  assert.deepEqual(estimate.total, { kcal: 2705, protein_g: 254, carbs_g: 45, fat_g: 12 });
  assert.equal(parseMealEstimate({ is_food: false, items: [] }), null);
  assert.equal(parseMealEstimate({ is_food: true, items: [] }), null);
  assert.equal(parseMealEstimate("not json"), null);
  assert.equal(parseMealEstimate([1, 2]), null);
  const many = parseMealEstimate({ items: Array.from({ length: 20 }, (_, i) => ({ name: `F${i}`, kcal: 10 })) });
  assert.equal(many?.items.length, MAX_ESTIMATE_ITEMS);
});

test("photo estimate rows persist as source photo with an untagged name", () => {
  const foods = photoEstimateToFoods(parseMealEstimate({ items: [{ name: "Arepa", portion: "1 unidad", kcal: 220, protein_g: 5, carbs_g: 30, fat_g: 8 }] })!);
  assert.equal(foods[0]!.certainty, "photo");
  assert.equal(foods[0]!.note, "1 unidad");
  assert.equal(mealReadyToSave(foods), true);
  assert.equal(entrySourceForFood(foods[0]!, "text"), "photo");
  const savedName = persistableFuelName(foods[0]!);
  assert.equal(savedName, foods[0]!.name);
  assert.equal(hasPhotoOriginTag(savedName), false);
  assert.equal(hasPhotoOriginTag(`${PHOTO_ORIGIN_TAG}Arepa`), true);
  assert.equal(hasPhotoOriginTag("Arepa zync.photo"), false);
  assert.equal(stripPhotoOrigin(`${PHOTO_ORIGIN_TAG}Arepa`), foods[0]!.name);
  assert.match(read("src/lib/fuel/summary.ts"), /stripPhotoOrigin\(entry\.name\)/);
  const edited = applyCalorieCorrection(foods[0]!, 300);
  assert.equal(edited.calories, 300);
  assert.equal(edited.protein_g, 5);
  assert.equal(edited.certainty, "corrected");
  assert.equal(edited.photoOrigin, true);
  assert.equal(entrySourceForFood(edited, "text"), "photo");
  assert.equal(applyCalorieCorrection(foods[0]!, null), foods[0]);
});

test("scan errors map to the right UI", () => {
  assert.equal(classifyScanError(402, "premium-required"), "premium-required");
  assert.equal(classifyScanError(402, null), "premium-required");
  assert.equal(classifyScanError(429, "scan-daily-limit"), "limit-daily");
  assert.equal(classifyScanError(422, "no-food"), "no-food");
  assert.equal(classifyScanError(413, null), "too-large");
  assert.equal(classifyScanError(503, null), "unavailable");
  assert.equal(classifyScanError(null, null), "unavailable");
});

test("client resizes to ≤768 px and never upscales", () => {
  assert.deepEqual(resizeTarget(4032, 3024), { width: MEAL_PHOTO_MAX_SIDE });
  assert.deepEqual(resizeTarget(3024, 4032), { height: MEAL_PHOTO_MAX_SIDE });
  assert.equal(resizeTarget(640, 480), null);
});

test("zync-ai mealPhoto keeps auth, body caps, limits and no client keys", () => {
  const src = read("supabase/functions/zync-ai/index.ts");
  const order = ["requireUser(req)", "req.headers.get(MEAL_PHOTO_ACTION_HEADER)", "readJsonBody(req", 'Deno.env.get("OPENAI_API_KEY")', "handleMealPhoto("];
  let last = -1;
  for (const marker of order) {
    const at = src.indexOf(marker);
    assert.ok(at > last, `${marker} in order`);
    last = at;
  }
  assert.match(src, /photoRequest \? MEAL_PHOTO_BODY_BYTES : MAX_BODY_BYTES/);
  assert.match(src, /photoRequest !== \(body\.action === "mealPhoto"\)/);
  const handler = src.slice(src.indexOf("const request = validateMealPhotoRequest"));
  assert.ok(handler.indexOf("validateMealPhotoRequest") < handler.indexOf("enforceMealScanQuota"));
  assert.ok(handler.indexOf("enforceMealScanQuota") < handler.indexOf("fetch(OPENAI_URL"));
  assert.match(handler, /json_schema: MEAL_ESTIMATE_SCHEMA/);
  assert.match(handler, /catch \(error\) \{\s*await releaseMealScan/);
  const auth = read("supabase/functions/_shared/auth.ts");
  assert.match(auth, /export async function enforceMealScanQuota/);
  assert.match(auth, /consume_meal_scan/);
  const quota = auth.slice(auth.indexOf("export async function enforceMealScanQuota"));
  // Non-Premium: the one free scan (grantFreeScan); once used, 402 before anything is counted.
  const gate = quota.indexOf("if (!premium) return await grantFreeScan(admin, userId)");
  assert.ok(gate > 0 && gate < quota.indexOf("bump_ai_usage"), "free users branch off before Premium counting");
  const free = auth.slice(auth.indexOf("async function grantFreeScan"));
  const refused = free.indexOf('return scanDenied("premium-required", 402)');
  assert.ok(refused > 0 && refused < free.indexOf("bump_ai_usage"), "a used free scan is refused before anything is counted");
  assert.doesNotMatch(auth, /scan-free-exhausted|p_premium/);
  assert.match(auth, /bump_ai_usage/);
  const client = read("src/services/mealScan.ts");
  assert.doesNotMatch(client, /OPENAI|api\.openai\.com|sk-/i);
  assert.match(client, /functions\.invoke\("zync-ai"/);
});

test("meal scan migration is prepared, service-role only", () => {
  const sql = read("supabase/migrations/20261124073000_meal_scan_usage.sql");
  assert.match(sql, /NOT APPLIED LIVE/);
  assert.match(sql, /enable row level security/);
  assert.match(sql, /revoke all on table public\.meal_scan_usage from public, anon, authenticated/);
  assert.match(sql, /revoke all on function public\.consume_meal_scan\(uuid\) from public, anon, authenticated/);
  assert.match(sql, /grant execute on function public\.consume_meal_scan\(uuid\) to postgres, service_role/);
  assert.match(sql, /security definer\s+set search_path = ''/);
  assert.match(sql, /pg_advisory_xact_lock/);
  assert.match(sql, /v_limit constant integer := 3;/);
  assert.doesNotMatch(sql, /p_premium|v_limit := 10|lifetime \(/);
  assert.doesNotMatch(sql, /create policy/i);
});

test("camera and photo permission strings exist in Spanish and English", () => {
  const app = JSON.parse(read("app.json")).expo;
  assert.ok(app.ios.infoPlist.NSCameraUsageDescription);
  assert.ok(app.ios.infoPlist.NSPhotoLibraryUsageDescription);
  for (const [lang, file] of Object.entries(app.locales as Record<string, string>)) {
    const strings = JSON.parse(read(file)).ios;
    assert.ok(strings.NSCameraUsageDescription, `${lang} camera`);
    assert.ok(strings.NSPhotoLibraryUsageDescription, `${lang} photos`);
  }
  assert.match(JSON.parse(read("locales/es.json")).ios.NSCameraUsageDescription, /cámara/);
});

test("photo scans: free users hit the paywall; paywall copy never states a scan count", () => {
  const sheet = read("src/components/fuel/LogMealSheet.tsx");
  const scan = sheet.slice(sheet.indexOf("const scanPhoto"));
  const gate = scan.indexOf('photoScanGate({ isPremium, used: freeUsed }) === "paywall"');
  assert.ok(gate > 0 && gate < scan.indexOf("pickMealPhoto"), "free users without a free scan never open the camera");
  assert.match(sheet, /moment: "photo-scan"/);
  assert.match(sheet, /fuel\.premiumBadge/);
  for (const lang of ["en", "es"]) {
    const src = read(`src/i18n/${lang}.ts`);
    const block = (ns: string) => src.slice(src.indexOf(`\n  ${ns}: {`), src.indexOf("\n  },", src.indexOf(`\n  ${ns}: {`)));
    for (const ns of ["paywall", "offer"]) {
      for (const line of block(ns).split("\n").filter((l) => /foto|photo|scan|escane/i.test(l))) {
        const value = line.slice(line.indexOf(":") + 1);
        assert.doesNotMatch(value, /\d/, `${lang} ${ns}: ${line.trim()}`);
      }
    }
    assert.doesNotMatch(src, /photoRemaining|photoLastFree|Hasta 10|Up to 10|3 free photos|3 fotos gratis/);
  }
});
