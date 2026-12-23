/**
 * Capture v5 theme rollout previews.
 * Usage: node scripts/capture-theme-rollout.mjs
 */
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import path from "node:path";

const BASE = process.env.THEME_PREVIEW_URL ?? "http://localhost:8081";
const OUT = process.env.THEME_ARTIFACT_DIR ?? "/opt/cursor/artifacts";
mkdirSync(OUT, { recursive: true });

const STANDARD = { width: 390, height: 844 };
const SE = { width: 375, height: 667 };

/** Six distinct mascot poses (ppl_3/ppl_6 share art — capture ppl_6). */
const HOY_KINDS = ["full_body", "upper_lower", "ppl_6", "arnold", "bro", "phul"];

const shots = [
  ...HOY_KINDS.map((kind) => ({
    name: `hoy-${kind}`,
    path: `/theme-rollout-preview?screen=hoy&kind=${kind}`,
    viewport: STANDARD,
  })),
  ...HOY_KINDS.map((kind) => ({
    name: `hoy-${kind}-se`,
    path: `/theme-rollout-preview?screen=hoy&kind=${kind}`,
    viewport: SE,
  })),
  ...HOY_KINDS.map((kind) => ({
    name: `rutinas-${kind}`,
    path: `/theme-rollout-preview?screen=rutinas&kind=${kind}`,
    viewport: STANDARD,
  })),
  { name: "preworkout-phul", path: "/theme-rollout-preview?screen=preworkout&kind=phul", viewport: STANDARD },
  { name: "preworkout-full_body", path: "/theme-rollout-preview?screen=preworkout&kind=full_body", viewport: STANDARD },
  { name: "workout-phul", path: "/theme-rollout-preview?screen=workout&kind=phul", viewport: STANDARD },
  { name: "workout-full_body", path: "/theme-rollout-preview?screen=workout&kind=full_body", viewport: STANDARD },
  { name: "workout-phul-se", path: "/theme-rollout-preview?screen=workout&kind=phul", viewport: SE },
  { name: "workout-full_body-se", path: "/theme-rollout-preview?screen=workout&kind=full_body", viewport: SE },
  { name: "rest-phul", path: "/theme-rollout-preview?screen=rest&kind=phul", viewport: STANDARD },
  { name: "rest-full_body", path: "/theme-rollout-preview?screen=rest&kind=full_body", viewport: STANDARD },
  { name: "rest-dock-phul", path: "/theme-rollout-preview?screen=rest-dock&kind=phul", viewport: STANDARD },
  { name: "bodymap-phul", path: "/theme-rollout-preview?screen=bodymap&kind=phul", viewport: STANDARD },
  { name: "bodymap-full_body", path: "/theme-rollout-preview?screen=bodymap&kind=full_body", viewport: STANDARD },
  { name: "complete-phul", path: "/theme-rollout-preview?screen=complete&kind=phul", viewport: STANDARD },
  { name: "complete-full_body", path: "/theme-rollout-preview?screen=complete&kind=full_body", viewport: STANDARD },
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
  console.log("capturing", shot.name, url);
  page.on("pageerror", (e) => console.log("pageerror", shot.name, e.message.slice(0, 160)));
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 120_000 });
  await page.waitForTimeout(1600);
  const file = path.join(OUT, `${shot.name}.png`);
  await page.screenshot({ path: file, fullPage: false });
  console.log("saved", file);
  await context.close();
}

await browser.close();
console.log("done");
