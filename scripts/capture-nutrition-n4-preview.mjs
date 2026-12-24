/**
 * Capture iPhone-size screenshots of /nutrition-n4-preview screens.
 * Usage: node scripts/capture-nutrition-n4-preview.mjs
 */
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import path from "node:path";

const BASE = process.env.N4_PREVIEW_URL ?? "http://localhost:8081";
const OUT =
  process.env.N4_ARTIFACT_DIR ?? "/opt/cursor/artifacts/phase-n4-ui";
mkdirSync(OUT, { recursive: true });

const VIEWPORT = { width: 390, height: 844 };

const shots = [
  { name: "01-dashboard-en-calories", screen: "dashboard", lang: "en", mode: "standard", state: "normal" },
  { name: "02-dashboard-es-419-calories", screen: "dashboard", lang: "es", mode: "standard", state: "normal" },
  { name: "03-dashboard-calorie-hidden", screen: "dashboard", lang: "en", mode: "qualitative", state: "normal" },
  { name: "04-dashboard-incomplete-low-coverage", screen: "dashboard", lang: "en", mode: "standard", state: "incomplete" },
  { name: "05-scanner-confirm-disambiguation-fallback", screen: "scanner", lang: "es", mode: "standard", state: "normal" },
  { name: "05b-scanner-manual-fallback", screen: "manual", lang: "en", mode: "standard", state: "normal" },
  { name: "06-meal-memory-and-training-context", screen: "memory", lang: "es", mode: "standard", state: "normal" },
];

async function waitReady(page) {
  await page
    .getByTestId("nutrition-n4-preview")
    .waitFor({ state: "visible", timeout: 90000 })
    .catch(() => null);
  await page.waitForTimeout(1500);
}

const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || "/usr/local/bin/google-chrome",
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});

for (const shot of shots) {
  const context = await browser.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: 3,
    colorScheme: "dark",
    locale: shot.lang === "es" ? "es-419" : "en-US",
  });
  const page = await context.newPage();
  const url = `${BASE}/nutrition-n4-preview?screen=${shot.screen}&lang=${shot.lang}&mode=${shot.mode}&state=${shot.state}`;
  console.log("open", url);
  page.on("pageerror", (err) => console.error("pageerror", err.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") console.error("console", msg.text());
  });
  await page.goto(url, { waitUntil: "networkidle", timeout: 120000 }).catch(async () => {
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 120000 });
  });
  await waitReady(page);
  const file = path.join(OUT, `${shot.name}.png`);
  await page.screenshot({ path: file, fullPage: true });
  console.log("wrote", file);
  await context.close();
}

await browser.close();
console.log("done");
