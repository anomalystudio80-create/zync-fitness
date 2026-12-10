/**
 * Capture v5 theme rollout previews (pre-workout + active workout).
 * Usage: node scripts/capture-theme-rollout.mjs
 */
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import path from "node:path";

const BASE = process.env.THEME_PREVIEW_URL ?? "http://localhost:8081";
const OUT = process.env.THEME_ARTIFACT_DIR ?? "/opt/cursor/artifacts";
mkdirSync(OUT, { recursive: true });

const STANDARD = { width: 390, height: 844 };

const shots = [
  { name: "preworkout-phul", path: "/theme-rollout-preview?screen=preworkout&kind=phul" },
  { name: "preworkout-full_body", path: "/theme-rollout-preview?screen=preworkout&kind=full_body" },
  { name: "workout-phul", path: "/theme-rollout-preview?screen=workout&kind=phul" },
  { name: "workout-full_body", path: "/theme-rollout-preview?screen=workout&kind=full_body" },
  { name: "complete-phul", path: "/theme-rollout-preview?screen=complete&kind=phul" },
  { name: "complete-full_body", path: "/theme-rollout-preview?screen=complete&kind=full_body" },
];

const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || "/usr/local/bin/google-chrome",
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});

for (const shot of shots) {
  const context = await browser.newContext({
    viewport: STANDARD,
    deviceScaleFactor: 3,
    colorScheme: "dark",
    locale: "es-MX",
  });
  const page = await context.newPage();
  const url = `${BASE}${shot.path}`;
  console.log("capturing", shot.name, url);
  await page.goto(url, { waitUntil: "networkidle", timeout: 120_000 });
  await page.waitForTimeout(1200);
  const file = path.join(OUT, `${shot.name}.png`);
  await page.screenshot({ path: file, fullPage: false });
  console.log("saved", file);
  await context.close();
}

await browser.close();
console.log("done");
