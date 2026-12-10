/**
 * Capture carousel + dedicated paywall previews.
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
  { name: "carousel-paywall-static", path: "/routines-preview?screen=paywall&kind=arnold" },
  { name: "carousel-flow-list-to-paywall", path: "/routines-preview?screen=flow" },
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
  await page.waitForTimeout(2200);

  if (shot.name === "carousel-ppl") {
    // Nudge scroll for a mid-swipe feel between cards.
    await page.evaluate(() => {
      const scroller = document.querySelector('[testID="split-carousel"]') || document.body;
      const node = [...document.querySelectorAll("div")].find((el) => el.scrollWidth > el.clientWidth + 80);
      if (node) node.scrollLeft = Math.round(node.clientWidth * 0.35);
    });
    await page.waitForTimeout(600);
  }

  const file = path.join(OUT, `${shot.name}.png`);
  await page.screenshot({ path: file, fullPage: false });
  console.log("wrote", file);
  await context.close();
}

// Mid-swipe capture on live carousel interaction
{
  const context = await browser.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: 3,
    colorScheme: "dark",
    locale: "es-MX",
  });
  const page = await context.newPage();
  await page.goto(`${BASE}/routines-preview?screen=split`, { waitUntil: "domcontentloaded", timeout: 120000 });
  await page.getByTestId("routines-preview").waitFor({ state: "visible", timeout: 90000 }).catch(() => null);
  await page.waitForTimeout(1800);
  const box = await page.evaluate(() => {
    const nodes = [...document.querySelectorAll("div")];
    const scroller = nodes.find((el) => el.scrollWidth > el.clientWidth + 120);
    if (!scroller) return null;
    const r = scroller.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width };
  });
  if (box) {
    await page.mouse.move(box.x, box.y);
    await page.mouse.down();
    await page.mouse.move(box.x - box.w * 0.28, box.y, { steps: 18 });
    await page.waitForTimeout(120);
    const file = path.join(OUT, "carousel-mid-swipe.png");
    await page.screenshot({ path: file, fullPage: false });
    console.log("wrote", file);
    await page.mouse.up();
  }
  await context.close();
}

await browser.close();
console.log("done");
