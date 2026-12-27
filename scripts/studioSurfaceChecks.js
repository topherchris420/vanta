// Run against an export with playwright-core and CHROMIUM_PATH. Start on
// Light to exercise allocating, releasing and regaining the High passes.
const assert = require("node:assert/strict");
const { chromium } = require("playwright-core");
const { TIERS } = require("../lib/studio/quality");
const base = process.argv[2] || "http://localhost:3000";

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
  });
  try {
    const errors = [];
    const page = await browser.newPage({ viewport: { width: 800, height: 480 }, deviceScaleFactor: .65, reducedMotion: "reduce" });
    page.setDefaultTimeout(240000);
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => {
      if (message.type() === "error") errors.push(message.text());
    });
    await page.goto(new URL("/studio?inspect&tier=low", base).href, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => {
      const d = window.__vantaStudio?.debug();
      return d?.probe && d.surfaceLight && d.gi.updates > 0 && !!d.scene.getObjectByName("Chrisw");
    });
    const inspect = () => page.evaluate(() => {
      const d = window.__vantaStudio.debug();
      const dust = d.scene.getObjectByName("Window dust");
      const grains = dust.visible ? dust.geometry.drawRange.count : 0;
      let maps;
      d.scene.traverse(o => {
        const m = o.material;
        if (m?.name === "North terrace · pressed grit") {
          maps = !!m.normalMap && !!m.roughnessMap && m.roughnessMap === m.aoMap;
        }
      });
      return { grains, maps, sky: d.skyHDR, tier: d.tier, post: d.post,
        reflection: d.planar, frame: d.renderer.info.render.frame, error: d.renderer.getContext().getError() };
    });
    let state = await inspect();
    assert.equal(state.tier, "low");
    assert.ok(state.maps && state.sky);
    assert.deepEqual(state.reflection, { active: false, captures: 0 });
    assert.equal(state.grains, 0);
    assert.equal(state.error, 0);

    for (const tier of ["high", "medium", "low", "high"]) {
      const before = state;
      await page.evaluate(tier => window.__vantaStudio.setTier(tier), tier);
      await page.waitForFunction(({ frame, tier }) => {
        const d = window.__vantaStudio.debug();
        return d.renderer.info.render.frame > frame && (tier !== "high" || d.planar.active);
      }, { frame: before.frame, tier });
      state = await inspect();
      assert.equal(state.post, TIERS[tier].post);
      assert.equal(state.grains, TIERS[tier].dust);
      assert.equal(state.reflection.active, tier === "high");
      assert.equal(state.reflection.captures > before.reflection.captures, tier === "high");
      assert.equal(state.error, 0);
      console.log("ok", tier, state.post, state.grains, "motes", state.reflection);
    }
    await page.evaluate(() => window.__vantaStudio.setNight(true));
    await page.waitForFunction(() => window.__vantaStudio.debug().night === 1);
    const night = await inspect();
    assert.ok(night.reflection.captures > state.reflection.captures);
    assert.equal(night.error, 0);
    assert.deepEqual(errors, []);
    console.log("ok · reduced-motion night redraw, no shader or WebGL errors");
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
