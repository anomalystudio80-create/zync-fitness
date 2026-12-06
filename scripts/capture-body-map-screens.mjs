/**
 * Capture iPhone-size screenshots of the real body-map preview screen (Expo web).
 * Usage: node scripts/capture-body-map-screens.mjs
 */
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import path from "node:path";

const BASE = process.env.BODY_MAP_PREVIEW_URL ?? "http://localhost:8081";
const OUT = process.env.BODY_MAP_ARTIFACT_DIR ?? "/opt/cursor/artifacts";
mkdirSync(OUT, { recursive: true });

const VIEWPORT = { width: 390, height: 844 }; // iPhone 12/13 logical → 1170×2532 @3x

const shots = [
  {
    name: "screen-male-front-arms-callout",
    path: "/body-map-preview?model=male&facing=front&select=arms&shell=today",
  },
  {
    name: "screen-female-back-glutes-callout",
    path: "/body-map-preview?model=female&facing=back&select=glutes&shell=today",
  },
  {
    name: "screen-male-front-stage",
    path: "/body-map-preview?model=male&facing=front&select=none&shell=today",
  },
  {
    name: "screen-compact-onboarding",
    path: "/body-map-preview?model=male&facing=front&select=none&shell=compact",
  },
];

async function waitForMap(page) {
  await page.waitForTimeout(2500);
  // Prefer the preview root; fall back to any Zync brand text.
  const ready = await Promise.race([
    page.getByTestId("body-map-preview").waitFor({ state: "visible", timeout: 60000 }).then(() => true),
    page.getByText("Zync").first().waitFor({ state: "visible", timeout: 60000 }).then(() => true),
    page.getByText("Mapa corporal").first().waitFor({ state: "visible", timeout: 60000 }).then(() => true),
  ]).catch(() => false);
  await page.waitForTimeout(1500);
  return ready;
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
  const url = `${BASE}${shot.path}`;
  console.log("open", url);
  page.on("pageerror", (err) => console.error("pageerror", err.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") console.error("console", msg.text());
  });
  await page.goto(url, { waitUntil: "networkidle", timeout: 120000 }).catch(async () => {
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 120000 });
  });
  const ok = await waitForMap(page);
  console.log(shot.name, ok ? "ready" : "partial");
  const file = path.join(OUT, `${shot.name}.png`);
  await page.screenshot({ path: file, fullPage: false });
  console.log("wrote", file);
  await context.close();
}

// Short recording: open male front, tap glutes chip / flip to back via UI
{
  const context = await browser.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: 3,
    colorScheme: "dark",
    locale: "es-MX",
    recordVideo: { dir: OUT, size: VIEWPORT },
  });
  const page = await context.newPage();
  await page.goto(`${BASE}/body-map-preview?model=male&facing=front&select=arms&shell=today`, {
    waitUntil: "domcontentloaded",
    timeout: 120000,
  });
  await waitForMap(page);
  await page.waitForTimeout(1200);
  /** Tap a point in the 720×1280 body viewBox, accounting for letterboxing. */
  async function tapSvg(nx, ny) {
    const box = await page.evaluate(() => {
      const svg = document.querySelector('svg[viewBox="0 0 720 1280"]');
      if (!svg) return null;
      const r = svg.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    });
    if (!box) return;
    const vbA = 720 / 1280;
    const svgA = box.w / box.h;
    let contentW;
    let contentH;
    let ox;
    let oy;
    if (svgA > vbA) {
      contentH = box.h;
      contentW = box.h * vbA;
      ox = (box.w - contentW) / 2;
      oy = 0;
    } else {
      contentW = box.w;
      contentH = box.w / vbA;
      ox = 0;
      oy = (box.h - contentH) / 2;
    }
    await page.mouse.click(box.x + ox + (nx / 720) * contentW, box.y + oy + (ny / 1280) * contentH);
  }

  // Tap left arm → flip to back → tap glute → flip front → tap right arm
  await tapSvg(214, 436);
  await page.waitForTimeout(900);
  const back = page.getByText("Espalda", { exact: true }).first();
  if (await back.count()) {
    await back.click({ force: true });
    await page.waitForTimeout(900);
  }
  await tapSvg(458, 674);
  await page.waitForTimeout(1100);
  const front = page.getByText("Frente", { exact: true }).first();
  if (await front.count()) {
    await front.click({ force: true });
    await page.waitForTimeout(700);
  }
  await tapSvg(506, 436);
  await page.waitForTimeout(1400);
  const video = page.video();
  await context.close();
  if (video) {
    const vpath = await video.path();
    const { copyFileSync, renameSync, existsSync } = await import("node:fs");
    const dest = path.join(OUT, "screen-body-map-tap.webm");
    if (existsSync(vpath)) copyFileSync(vpath, dest);
    console.log("video", dest);
  }
}

await browser.close();
console.log("done");
