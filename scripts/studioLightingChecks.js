// Run against the production export with playwright-core installed.
// CHROMIUM_PATH=/usr/bin/chromium node scripts/studioLightingChecks.js http://localhost:3000
const assert = require("node:assert/strict");
const { chromium } = require("playwright-core");
const base = process.argv[2] || "http://localhost:3000";

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 880, height: 540 }, reducedMotion: "reduce" });
    page.setDefaultTimeout(180000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", msg => { if (msg.type() === "error") errors.push(msg.text()); });
    const button = name => page.getByRole("button", { name, exact: true });
    const read = () => page.evaluate(() => {
      const { gi, night, readExposure, renderer } = window.__vantaStudio.debug();
      return { ...gi, night, frame: renderer.info.render.frame, meter: readExposure() };
    });
    // Reduced motion renders on demand. Wait for the next rendered frame
    // before comparing meter values, even if React already updated a control.
    const change = async (before, action) => {
      await action();
      await page.waitForFunction(frame => window.__vantaStudio.debug().renderer.info.render.frame > frame, before.frame);
      return read();
    };

    await page.goto(new URL("/studio?inspect", base).href, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => {
      const d = window.__vantaStudio?.debug();
      return d?.probe && d.surfaceLight && d.gi.updates > 0;
    });
    assert.equal(await page.evaluate(() => window.__vantaStudio.debug().probes.probes), 7);
    await button("Enter the Studio").click();
    await page.waitForFunction(() => window.__vantaStudio.mode === "walk");
    await button("Help").click();
    await page.getByText("Metered HDR", { exact: true }).waitFor();
    const diffuse = page.getByRole("combobox", { name: "Diffuse lighting" });
    const ev = page.getByRole("slider", { name: /Exposure/ });
    const day = await read();
    assert.ok(day.hdr && day.indirect && day.night === 0);
    assert.equal(day.compensation, 0);
    assert.equal(await diffuse.inputValue(), "global");
    const direct = await change(day, () => diffuse.selectOption("direct"));
    assert.equal(direct.indirect, false);
    assert.ok(direct.meter.logAverage < day.meter.logAverage, "diffuse bounce lifts scene luminance before metering");
    const biased = await change(direct, () => ev.press("ArrowRight"));
    assert.equal(biased.meter.compensation, 0.25);
    assert.ok(Math.abs(biased.meter.ev - direct.meter.ev - 0.25) < 0.01);
    await button("Close").click();
    await button("Help").click();
    assert.equal(await ev.inputValue(), "0.25");
    assert.equal(await diffuse.inputValue(), "direct");
    const reset = await change(biased, () => button("Reset exposure").click());
    assert.equal(reset.meter.compensation, 0);
    const restored = await change(reset, () => diffuse.selectOption("global"));
    assert.ok(restored.indirect && restored.meter.logAverage > direct.meter.logAverage);
    await button("Close").click();
    const noBounce = await change(restored, () => page.keyboard.press("g"));
    assert.equal(noBounce.indirect, false);
    const relit = await change(noBounce, () => page.keyboard.press("g"));
    assert.equal(relit.indirect, true);
    console.log("ok · global illumination, metered exposure, Help persistence and reset");

    const toggle = async (before, night) => {
      await button("After dark").click();
      await page.waitForFunction(({ night, updates }) => {
        const d = window.__vantaStudio.debug();
        return d.night === night && d.gi.updates > updates;
      }, { night, updates: before.updates });
      return read();
    };
    const dark = await toggle(relit, 1);
    assert.ok(dark.meter.logAverage < restored.meter.logAverage);
    const afternoon = await toggle(dark, 0);
    assert.ok(afternoon.meter.logAverage > dark.meter.logAverage);
    await button("Play E4 on the mobile").click();
    await page.waitForFunction(previous => window.__vantaStudio.debug().gi.updates > previous, afternoon.updates);
    assert.deepEqual(errors, []);
    console.log("ok · day, night and a note on the mobile relight the volume");
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
