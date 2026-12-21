// The boat deck (/boat-deck) in a real browser. Run against the static
// build (`npm run build && npm start`) with Playwright installed outside the
// site:
// CHROMIUM_PATH=/path/to/chrome node scripts/boatDeckBrowserChecks.js http://localhost:3000 [out-dir]
//
// Headless Chromium runs WebGPU on SwiftShader, on the CPU, and cannot
// present a WebGPU canvas, so the page reads each frame back into a 2D
// canvas (window.__obscuraReadback). The pictures are the engine's; the
// frame times are a software GPU's and say nothing about a real one, except
// how the cost divides between passes.
//
// For a desktop and a phone viewport it opens the deck, walks, and takes
// pictures from set places once the probes and the exposure have had frames
// to settle. It writes PNGs and summary.json to the out directory.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright-core");

const base = process.argv[2] || "http://localhost:3000";
const out = process.argv[3] || "boat-deck-checks";
fs.mkdirSync(out, { recursive: true });

// Frames each view is given before its picture: enough for the probe volume
// (every probe each frame in checks), the exposure and the anti-aliasing.
const FRAMES = Number(process.env.BOAT_DECK_FRAMES || 6);

const VIEWS = [
  { name: "port-boats", x: 2.3, z: -58, yaw: 0, pitch: 0.02 },
  { name: "sky", x: 2.3, z: -58, yaw: -1.2, pitch: 0.95 },
  { name: "rail-sea", x: 1.0, z: -30, yaw: 1.2, pitch: -0.35 },
  { name: "starboard-aft", x: 26.0, z: -100, yaw: Math.PI, pitch: 0.0 },
  { name: "grand-entrance", x: 5.0, z: -104, yaw: -1.35, pitch: 0.12 },
  { name: "funnel-smoke", x: 2.3, z: -40, yaw: Math.PI - 0.35, pitch: 0.5 },
  { name: "wake-astern", x: 1.0, z: -4, yaw: Math.PI - 0.5, pitch: -0.28 },
];

const VIEWPORTS = [
  { name: "desktop", viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1, isMobile: false, hasTouch: false, views: VIEWS },
  { name: "phone", viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, views: VIEWS.slice(0, 2) },
];

const until = async (check, what, timeout = 600000) => {
  const end = Date.now() + timeout;
  for (;;) {
    if (await check()) return;
    if (Date.now() > end) throw new Error(`Timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
};

async function framesPass(page, count) {
  const start = await page.evaluate(() => window.__boatDeck.timings().frames);
  await until(() => page.evaluate((n) => window.__boatDeck.timings().frames >= n, start + count), `${count} frames`);
}

// Mean luminance of the picture on screen, 0 to 255.
const brightness = (page) =>
  page.evaluate(() => {
    const canvas = [...document.querySelectorAll("canvas")].find((c) => c.style.display !== "none" && c.width > 1);
    const context = canvas.getContext("2d");
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    let sum = 0;
    let bright = 0;
    for (let i = 0; i < data.length; i += 4) {
      const y = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
      sum += y;
      if (y > 200) bright += 1;
    }
    return { mean: sum / (data.length / 4), brightShare: bright / (data.length / 4), width: canvas.width, height: canvas.height };
  });

async function run() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ["--enable-unsafe-webgpu", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--enable-features=Vulkan"],
  });
  const summary = { base, frames: FRAMES, viewports: {} };
  try {
    for (const setup of VIEWPORTS) {
      const context = await browser.newContext({ viewport: setup.viewport, deviceScaleFactor: setup.deviceScaleFactor, isMobile: setup.isMobile, hasTouch: setup.hasTouch });
      const page = await context.newPage();
      page.setDefaultTimeout(600000);
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => {
        if (message.type() === "error") errors.push(message.text());
      });
      await page.addInitScript(() => {
        window.__obscuraReadback = true;
      });
      const opened = Date.now();
      await page.goto(`${base}/boat-deck?aboard`, { waitUntil: "load" });
      await until(() => page.evaluate(() => Boolean(window.__boatDeck)), "the deck to load");
      const ready = Date.now() - opened;
      const mode = await page.evaluate(() => window.__boatDeck.mode);
      console.log(`${setup.name}: loaded in ${ready} ms, drawn by ${mode}`);
      await framesPass(page, 2);
      const firstFrame = Date.now() - opened;
      console.log(`${setup.name}: two frames by ${firstFrame} ms`, JSON.stringify(await page.evaluate(() => window.__boatDeck.timings().median)));

      // Walking: hold W for a second and the walker moves forward.
      const before = await page.evaluate(() => window.__boatDeck.state);
      await page.evaluate(() => window.__boatDeck.keyDown("KeyW"));
      await page.waitForTimeout(1500);
      await page.evaluate(() => window.__boatDeck.keyUp("KeyW"));
      const after = await page.evaluate(() => window.__boatDeck.state);
      const walked = Math.hypot(after.x - before.x, after.z - before.z);

      const views = {};
      for (const view of setup.views) {
        await page.evaluate((v) => window.__boatDeck.teleport(v), view);
        await framesPass(page, FRAMES);
        const file = path.join(out, `${setup.name}-${view.name}.png`);
        await page.screenshot({ path: file });
        await page.screenshot({ path: file.replace(/\.png$/, ".jpg"), type: "jpeg", quality: 82 });
        views[view.name] = { file: path.basename(file), ...(await brightness(page)) };
        console.log(`${setup.name} ${view.name}`, JSON.stringify(views[view.name]));
      }
      const timings = await page.evaluate(() => {
        const t = window.__boatDeck.timings();
        return { mode: t.mode, frames: t.frames, median: t.median, p95: t.p95, gpu: t.gpu, gi: t.stats?.gi ?? null, exposure: t.stats?.exposure ?? null, lights: t.stats?.lights ?? null, size: t.stats?.size ?? null };
      });
      summary.viewports[setup.name] = { mode, readyMs: ready, firstFrameMs: firstFrame, walkedMetres: walked, views, timings, errors };
      console.log(setup.name, JSON.stringify(summary.viewports[setup.name].timings));
      await context.close();
    }

    // The WebGL stand-in, for browsers without WebGPU.
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`${base}/boat-deck?aboard&engine=webgl`, { waitUntil: "load" });
    await until(() => page.evaluate(() => Boolean(window.__boatDeck)), "the WebGL deck to load");
    await framesPass(page, 20);
    await page.screenshot({ path: path.join(out, "desktop-webgl.png") });
    await page.screenshot({ path: path.join(out, "desktop-webgl.jpg"), type: "jpeg", quality: 82 });
    summary.webgl = { mode: await page.evaluate(() => window.__boatDeck.mode), timings: await page.evaluate(() => window.__boatDeck.timings()), errors };
    await context.close();
  } finally {
    await browser.close();
    fs.writeFileSync(path.join(out, "summary.json"), JSON.stringify(summary, null, 2));
  }

  for (const [name, result] of Object.entries(summary.viewports)) {
    assert.equal(result.mode, "obscura", `${name} is drawn by Obscura`);
    assert.deepEqual(result.errors, [], `${name} raised no errors`);
    assert.ok(result.walkedMetres > 0.3, `${name}: walking moves the eye (${result.walkedMetres} m)`);
    assert.ok(result.views["port-boats"].mean > 3, `${name}: the deck is lit`);
  }
  assert.equal(summary.webgl.mode, "webgl");
  console.log("Boat deck checks passed.");
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
