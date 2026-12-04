import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

import { classifyScanError } from "../src/lib/fuel/photoFoods.ts";
import {
  decideMealScan,
  freeScanGranted,
  MEAL_SCAN_FREE_LIFETIME,
  scanReleaseRpc,
} from "../src/lib/fuel/mealScan.ts";

const root = path.resolve(import.meta.dirname, "..");
const read = (file: string) => readFileSync(path.join(root, file), "utf8");

test("non-Premium: exactly one free scan, then the paywall (402)", () => {
  assert.equal(MEAL_SCAN_FREE_LIFETIME, 1);
  assert.deepEqual(decideMealScan({ premium: false, todayScans: 0, freeScanAvailable: true }), { allowed: true, remaining: 0, free: true });
  assert.deepEqual(decideMealScan({ premium: false, todayScans: 0, freeScanAvailable: false }), { allowed: false, reason: "premium-required" });
  assert.deepEqual(decideMealScan({ premium: false, todayScans: 0 }), { allowed: false, reason: "premium-required" });
});

test("Premium is unaffected by the free scan", () => {
  for (const freeScanAvailable of [true, false, undefined]) {
    assert.deepEqual(decideMealScan({ premium: true, todayScans: 0, freeScanAvailable }), { allowed: true, remaining: 2 });
    assert.deepEqual(decideMealScan({ premium: true, todayScans: 3, freeScanAvailable }), { allowed: false, reason: "scan-daily-limit" });
  }
  assert.equal(scanReleaseRpc(false), "release_meal_scan");
  assert.equal(scanReleaseRpc(true), "release_free_meal_scan");
});

test("only an explicit true from the RPC grants the free scan (errors deny)", () => {
  assert.equal(freeScanGranted({ data: true }), true);
  assert.equal(freeScanGranted({ data: false }), false);
  assert.equal(freeScanGranted({ data: null }), false);
  assert.equal(freeScanGranted({ data: "true" }), false);
  assert.equal(freeScanGranted({ data: 1 }), false);
  assert.equal(freeScanGranted({ errorMessage: "function does not exist", data: true }), false);
});

test("server gate: Premium path untouched, free path atomic and refunded on failure", () => {
  const auth = read("supabase/functions/_shared/auth.ts");
  const gate = auth.slice(auth.indexOf("export async function enforceMealScanQuota"), auth.indexOf("/**\n * The one free scan"));
  assert.match(gate, /if \(!premium\) return await grantFreeScan\(admin, userId\);/);
  assert.doesNotMatch(gate, /consume_free_meal_scan/, "Premium never touches the free scan");
  assert.match(gate, /consume_meal_scan/);
  const free = auth.slice(auth.indexOf("async function grantFreeScan"), auth.indexOf("function scanDenied"));
  assert.ok(free.indexOf("consume_free_meal_scan") < free.indexOf("bump_ai_usage"), "take the scan before counting the call");
  assert.equal((free.match(/releaseMealScan\(admin, userId, true\)/g) ?? []).length, 2, "refund on 503 and 429");
  const fn = read("supabase/functions/zync-ai/index.ts");
  assert.equal((fn.match(/releaseMealScan\(admin, userId, grant\.free === true\)/g) ?? []).length, 2, "refund on no-food and model error");
});

test("meal_scan_free migration: RLS, no client grants, pinned search_path", () => {
  const file = readdirSync(path.join(root, "supabase/migrations")).find((f) => f.endsWith("_meal_scan_free.sql"));
  assert.ok(file, "migration file exists");
  const sql = read(`supabase/migrations/${file}`);
  assert.match(sql, /user_id uuid primary key/);
  assert.match(sql, /alter table public\.meal_scan_free enable row level security/);
  assert.match(sql, /revoke all on table public\.meal_scan_free from public, anon, authenticated/);
  assert.doesNotMatch(sql, /create policy/i);
  for (const fn of ["consume_free_meal_scan", "release_free_meal_scan"]) {
    assert.match(sql, new RegExp(`revoke all on function public\\.${fn}\\(uuid\\) from public, anon, authenticated`));
    assert.match(sql, new RegExp(`grant execute on function public\\.${fn}\\(uuid\\) to postgres, service_role`));
  }
  assert.equal((sql.match(/security definer/g) ?? []).length, 2);
  assert.equal((sql.match(/set search_path = ''/g) ?? []).length, 2);
  assert.match(sql, /on conflict \(user_id\) do nothing/);
});

test("client: a used free scan (server 402) always lands on the photo paywall", () => {
  assert.equal(classifyScanError(402, "premium-required"), "premium-required");
  assert.equal(classifyScanError(402, null), "premium-required");
  const sheet = read("src/components/fuel/LogMealSheet.tsx");
  assert.match(sheet, /if \(reason === "premium-required"\) \{\s*openPhotoPaywall\(\);/);
  // Only a returned estimate counts locally; failures go through scanFailed and don't.
  const ok = sheet.indexOf("setFoods(photoEstimateToFoods(result.estimate))");
  const record = sheet.indexOf("recordFreeScanUsed(userId)");
  assert.ok(ok > 0 && record > ok, "recorded after a successful estimate");
  assert.match(sheet, /if \(!isPremium && !result\.premium\)/);
});
