/**
 * Capture iPhone-size screenshots of /routines-preview screens.
 * Usage: node scripts/capture-routines-preview.mjs
 */
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import path from "node:path";

const BASE = process.env.ROUTINES_PREVIEW_URL ?? "http://localhost:8081";
const OUT = process.env.ROUTINES_ARTIFACT_DIR ?? "/opt/cursor/artifacts";
mkdirSync(OUT, { recursive: true });

const VIEWPORT = { width: 390, height: 844 };

const shots = [
  { name: "routines-split-picker", screen: "split" },
  { name: "routines-list", screen: "list" },
  { name: "routines-editor-day", screen: "editor" },
  { name: "routines-exercise-sheet", screen: "exercise" },
  { name: "routines-today-custom", screen: "today" },
  { name: "routines-locked-paywall", screen: "locked" },
];

async function waitReady(page) {
  await page
    .getByTestId("routines-preview")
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
    locale: "es-MX",
  });
  const page = await context.newPage();
  const url = `${BASE}/routines-preview?screen=${shot.screen}`;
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
  await page.screenshot({ path: file, fullPage: false });
  console.log("wrote", file);
  await context.close();
}

await browser.close();
console.log("done");
