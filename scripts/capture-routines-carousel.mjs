/**
 * Capture custom-routine carousel + paywall previews (localized pricing).
 * Usage: node scripts/capture-routines-carousel.mjs
 */
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import path from "node:path";

const BASE = process.env.ROUTINES_PREVIEW_URL ?? "http://localhost:8081";
const OUT = process.env.ROUTINES_ARTIFACT_DIR ?? "/opt/cursor/artifacts";
mkdirSync(OUT, { recursive: true });

const STANDARD = { width: 390, height: 844 };
const SE = { width: 375, height: 667 };

const shots = [
  {
    name: "carousel-full_body",
    path: "/routines-preview?screen=split&kind=full_body",
    viewport: STANDARD,
  },
  {
    name: "carousel-upper_lower",
    path: "/routines-preview?screen=split&kind=upper_lower",
    viewport: STANDARD,
  },
  {
    name: "carousel-ppl_6",
    path: "/routines-preview?screen=split&kind=ppl_6",
    viewport: STANDARD,
  },
  {
    name: "carousel-arnold",
    path: "/routines-preview?screen=split&kind=arnold",
    viewport: STANDARD,
  },
  {
    name: "carousel-bro",
    path: "/routines-preview?screen=split&kind=bro",
    viewport: STANDARD,
  },
  {
    name: "carousel-phul",
    path: "/routines-preview?screen=split&kind=phul",
    viewport: STANDARD,
  },
  {
    name: "carousel-mid-swipe",
    path: "/routines-preview?screen=split-swipe",
    viewport: STANDARD,
  },
  {
    name: "paywall-cop-arnold",
    path: "/routines-preview?screen=paywall&kind=arnold&offer=CO",
    viewport: STANDARD,
  },
  {
    name: "paywall-cop-ppl",
    path: "/routines-preview?screen=paywall&kind=ppl_6&offer=CO",
    viewport: STANDARD,
  },
  {
    name: "paywall-cop-se",
    path: "/routines-preview?screen=paywall&kind=arnold&offer=CO",
    viewport: SE,
  },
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
    locale: shot.name.includes("cop") ? "es-CO" : "es-MX",
  });
  const page = await context.newPage();
  const url = `${BASE}${shot.path}`;
  console.log("open", url, shot.viewport);
  page.on("pageerror", (err) => console.error("pageerror", err.message));
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 120000 }).catch(async () => {
    await page.goto(url, { waitUntil: "load", timeout: 120000 });
  });
  await page.getByTestId("routines-preview").waitFor({ state: "visible", timeout: 90000 }).catch(() => null);
  // Ensure carousel lands on ?kind= (RN web can desync scrollLeft vs contentOffset).
  const kindMatch = /[?&]kind=([a-z0-9_]+)/i.exec(shot.path);
  if (kindMatch && shot.path.includes("screen=split")) {
    await page.waitForTimeout(700);
    await page.evaluate((kind) => {
      const order = ["full_body", "upper_lower", "ppl_3", "ppl_6", "arnold", "bro", "phul"];
      const idx = Math.max(0, order.indexOf(kind));
      const scroller = document.querySelector('[data-testid="split-carousel-scroll"]');
      if (!scroller) return;
      // Card layout width is 276 on 390pt; gap 24 — use layout width not scaled bounds.
      const step = 276 + 24;
      scroller.scrollLeft = idx * step;
      scroller.dispatchEvent(new Event("scroll"));
    }, kindMatch[1]);
  }
  if (shot.path.includes("split-swipe")) {
    await page.waitForTimeout(500);
    await page.evaluate(() => {
      const step = 276 + 24;
      const scroller = document.querySelector('[data-testid="split-carousel-scroll"]');
      // Mid-swipe between Upper/Lower (idx 1) and PPL (idx 2) — distinct colors/mascots.
      if (scroller) scroller.scrollLeft = step * 1 + step * 0.45;
    });
  }
  await page.waitForTimeout(1800);

  const file = path.join(OUT, `${shot.name}.png`);
  await page.screenshot({ path: file, fullPage: false });
  console.log("wrote", file);
  await context.close();
}

await browser.close();
console.log("done");
