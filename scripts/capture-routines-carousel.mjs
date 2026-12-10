/**
 * Capture carousel + dedicated paywall previews (Pedro polish).
 * Usage: node scripts/capture-routines-carousel.mjs
 */
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import path from "node:path";

const BASE = process.env.ROUTINES_PREVIEW_URL ?? "http://localhost:8081";
const OUT = process.env.ROUTINES_ARTIFACT_DIR ?? "/opt/cursor/artifacts";
mkdirSync(OUT, { recursive: true });

const shots = [
  { name: "paywall-arnold", path: "/routines-preview?screen=paywall&kind=arnold", viewport: { width: 390, height: 844 } },
  { name: "paywall-se", path: "/routines-preview?screen=paywall&kind=arnold", viewport: { width: 375, height: 667 } },
  { name: "carousel-paywall-static", path: "/routines-preview?screen=paywall&kind=arnold", viewport: { width: 390, height: 844 } },
];

const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || "/usr/local/bin/google-chrome",
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});

for (const shot of shots) {
  const context = await browser.newContext({
    viewport: shot.viewport,
    deviceScaleFactor: 3,
    colorScheme: "dark",
    locale: "es-MX",
  });
  const page = await context.newPage();
  const url = `${BASE}${shot.path}`;
  console.log("open", url, shot.viewport);
  page.on("pageerror", (err) => console.error("pageerror", err.message));
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 120000 }).catch(async () => {
    await page.goto(url, { waitUntil: "load", timeout: 120000 });
  });
  await page.getByTestId("routines-preview").waitFor({ state: "visible", timeout: 90000 }).catch(() => null);
  await page.waitForTimeout(1400);

  const file = path.join(OUT, `${shot.name}.png`);
  await page.screenshot({ path: file, fullPage: false });
  console.log("wrote", file);
  await context.close();
}

await browser.close();
console.log("done");
