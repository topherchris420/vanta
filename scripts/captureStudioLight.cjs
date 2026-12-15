// Photograph the studio from fixed viewpoints, day and after dark, on one
// graphics tier, to judge lighting changes side by side.
//   node scripts/captureStudioLight.cjs <base-url> <out-dir> [tier] [label]
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const [base = "http://localhost:3123", out = "shots", tierId = "high", label = "now"] = process.argv.slice(2);
const zones = (process.env.ZONES || "hall,writing,music,art,archive").split(",");

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
    page.on("pageerror", (error) => console.error("pageerror", error.message));
    page.on("console", (m) => m.type() === "error" && console.error("console", m.text()));
    await page.goto(`${base}/studio?inspect`, { waitUntil: "domcontentloaded", timeout: 120000 });
    await page.waitForFunction(() => window.__vantaStudio, null, { timeout: 120000 });
    await page.evaluate(() => window.__vantaStudio.setTier("low"));
    await page.getByRole("button", { name: "Enter the Studio" }).click({ timeout: 180000 });
    await page.waitForFunction(() => window.__vantaStudio.mode === "walk", null, { timeout: 180000 });
    await page.evaluate((t) => window.__vantaStudio.setTier(t), tierId);
    // Wait for the baked light and the probe.
    await page.waitForFunction(() => { const d = window.__vantaStudio.debug(); return d.surfaceLight && d.probe; }, null, { timeout: 180000 });
    await page.evaluate(() => document.querySelectorAll("[class*='hud'],[class*='Hud'],nav,header").forEach((el) => (el.style.visibility = "hidden")));
    for (const night of [false, true]) {
      await page.evaluate((n) => { window.__vantaStudio.setReducedMotion(true); window.__vantaStudio.setNight(n); }, night);
      for (const zone of zones) {
        await page.evaluate((z) => window.__vantaStudio.goto(z), zone);
        await page.waitForTimeout(1500);
        await page.evaluate(() => window.__vantaStudio.renderNow());
        await page.waitForTimeout(400);
        const file = path.join(out, `${label}-${tierId}-${zone}-${night ? "night" : "day"}.png`);
        await page.locator("canvas").first().screenshot({ path: file });
        console.log("wrote", file);
      }
    }
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
