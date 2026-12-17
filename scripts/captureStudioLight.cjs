// Photograph the studio from fixed viewpoints, day and after dark, on one
// graphics tier, to judge lighting changes side by side.
//   node scripts/captureStudioLight.cjs <base-url> <out-dir> [tier] [label]
// The tier "ultra" needs WebGPU. Headless Chromium cannot present a WebGPU
// canvas, so Ultra's frames are read back into a 2D canvas, as the Ultra
// checks do, and each view waits for the picture to settle.
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const [base = "http://localhost:3123", out = "shots", tierId = "high", label = "now"] = process.argv.slice(2);
const zones = (process.env.ZONES || "hall,writing,music,art,archive").split(",");
const ultra = tierId === "ultra";

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const args = ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"];
  const browser = await chromium.launch({ args: ultra ? ["--enable-unsafe-webgpu", ...args] : args });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
    page.on("pageerror", (error) => console.error("pageerror", error.message));
    page.on("console", (m) => m.type() === "error" && console.error("console", m.text()));
    if (ultra) await page.addInitScript(() => { window.__obscuraReadback = true; });
    await page.goto(`${base}/studio?inspect${ultra ? "&tier=ultra" : ""}`, { waitUntil: "domcontentloaded", timeout: 120000 });
    await page.waitForFunction(() => window.__vantaStudio, null, { timeout: 300000 });
    if (ultra) {
      // Enter once Ultra has taken over from the WebGL room.
      await page.waitForFunction(() => window.__vantaStudio.debug().ultra?.active === true, null, { timeout: 600000, polling: 1000 });
    } else {
      await page.evaluate(() => window.__vantaStudio.setTier("low"));
    }
    await page.getByRole("button", { name: "Enter the Studio" }).click({ timeout: 180000 });
    await page.waitForFunction(() => window.__vantaStudio.mode === "walk", null, { timeout: 180000 });
    if (ultra) {
      await page.waitForFunction(() => window.__vantaStudio.debug().ultra?.stats?.gi.ready, null, { timeout: 900000, polling: 1000 });
    } else {
      await page.evaluate((t) => window.__vantaStudio.setTier(t), tierId);
      // Wait for the baked light and the probe.
      await page.waitForFunction(() => { const d = window.__vantaStudio.debug(); return d.surfaceLight && d.probe; }, null, { timeout: 180000 });
    }
    await page.evaluate(() => document.querySelectorAll("[class*='hud'],[class*='Hud'],nav,header").forEach((el) => (el.style.visibility = "hidden")));
    // Ultra: draw until the picture settles (the studio stops drawing) with
    // the exposure on its target, or for SETTLE_FRAMES frames (the probes
    // settle twenty cycles of six frames after the light changes).
    const ultraStats = () => page.evaluate(() => window.__vantaStudio.debug().ultra?.stats ?? null);
    const settle = async () => {
      const most = Number(process.env.SETTLE_FRAMES || 200);
      const start = (await ultraStats()).frame;
      let last = start;
      for (;;) {
        await page.waitForTimeout(3000);
        const stats = await ultraStats();
        const { exposure } = stats;
        const exposed = exposure.readings > 0 && Math.abs(exposure.ev - exposure.target) < 0.05;
        const idle = stats.frame === last && stats.frame - start >= 24;
        if ((exposed && idle) || stats.frame - start >= most) return;
        last = stats.frame;
      }
    };
    for (const night of [false, true]) {
      await page.evaluate((n) => { window.__vantaStudio.setReducedMotion(true); window.__vantaStudio.setNight(n); }, night);
      for (const zone of zones) {
        await page.evaluate((z) => window.__vantaStudio.goto(z), zone);
        await page.waitForTimeout(1500);
        if (ultra) {
          await settle();
        } else {
          await page.evaluate(() => window.__vantaStudio.renderNow());
          await page.waitForTimeout(400);
        }
        const file = path.join(out, `${label}-${tierId}-${zone}-${night ? "night" : "day"}.png`);
        const canvas = ultra ? page.locator('canvas[data-engine="obscura"]:visible') : page.locator("canvas").first();
        await canvas.screenshot({ path: file });
        console.log("wrote", file);
      }
    }
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
