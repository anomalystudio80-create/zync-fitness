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
const VIEWPORT = { width: 390, height: 844 };

const shots = [
  { name: "carousel-full-body", path: "/routines-preview?screen=split" },
  { name: "carousel-arnold", path: "/routines-preview?screen=split-arnold" },
  { name: "carousel-ppl", path: "/routines-preview?screen=split-mid" },
  { name: "carousel-bg-full-body", path: "/routines-preview?screen=split" },
  { name: "carousel-bg-arnold", path: "/routines-preview?screen=split-arnold" },
  { name: "carousel-mid-swipe", path: "/routines-preview?screen=split-swipe" },
  { name: "paywall-arnold", path: "/routines-preview?screen=paywall&kind=arnold" },
  { name: "paywall-ppl", path: "/routines-preview?screen=paywall&kind=ppl_3" },
  { name: "carousel-paywall-static", path: "/routines-preview?screen=paywall&kind=arnold" },
];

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
  const url = `${BASE}${shot.path}`;
  console.log("open", url);
  page.on("pageerror", (err) => console.error("pageerror", err.message));
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 120000 }).catch(async () => {
    await page.goto(url, { waitUntil: "load", timeout: 120000 });
  });
  await page.getByTestId("routines-preview").waitFor({ state: "visible", timeout: 90000 }).catch(() => null);
  await page.waitForTimeout(shot.name.includes("mid-swipe") ? 700 : 1100);

  const file = path.join(OUT, `${shot.name}.png`);
  await page.screenshot({ path: file, fullPage: false });
  console.log("wrote", file);
  await context.close();
}

await browser.close();
console.log("done");
