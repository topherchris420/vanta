// Test the exported site with Playwright installed outside the app.
const assert = require("node:assert/strict");
const { chromium } = require("playwright-core");
const { cabinet, plinths } = require("../lib/studio/gallery");
const base = process.argv[2] || "http://localhost:3000";

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1152, height: 720 }, reducedMotion: "reduce" });
    page.setDefaultTimeout(90000);
    const errors = [];
    page.on("pageerror", err => errors.push(err.message));
    page.on("console", m => { if (/THREE.WebGLProgram|Shader Error/.test(m.text())) errors.push(m.text()); });
    const button = name => page.getByRole("button", { name, exact: true });
    const panel = page.locator('aside[data-kind="sculpture"]');
    const focus = title => page.getByRole("heading", { name: title, exact: true }).waitFor();
    const status = () => page.evaluate(() => window.__vantaStudio.mode);
    const shot = async name => {
      if (process.env.STUDIO_SHOTS) await page.screenshot({ path: process.env.STUDIO_SHOTS + "/" + name + ".png" });
    };
    await page.goto(base + "/studio?inspect&tier=low", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("canvas[data-painted]");
    await button("Enter the Studio").click();
    await page.waitForFunction(() => window.__vantaStudio.mode === "walk");
    await button("Map").click();
    await page.getByRole("dialog").getByRole("button", { name: /The Gallery/ }).click();
    await page.waitForFunction(() => window.__vantaStudio.getPose().zone === "art");
    await shot("room");
    await button("Index").click();
    await page.locator("#studio-index").getByRole("button", { name: /Part the painted portrait/ }).click();
    for (const work of [...plinths.slice(1), plinths[0]]) {
      if (work !== plinths[1]) await panel.getByRole("button", { name: work.title + " →" }).click();
      await focus(work.title);
      await page.waitForFunction(() => window.__vantaStudio.mode === "focus");
      const angle = () => page.evaluate(id => window.__vantaStudio.debug().scene.getObjectByName(id).rotation.y, work.id);
      const original = await angle();
      await shot(work.id);
      const drag = await page.locator("[data-sculpture-drag]").boundingBox();
      const x = drag.x + drag.width/2, y = drag.y + drag.height/2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 80, y - 54);
      await page.mouse.up();
      assert.ok((await angle()) > original + .2, "drag right to turn");
      assert.ok(Number(await page.locator("#sculpture-amount").inputValue()) > 32, "drag up to spread");
      await page.locator("#sculpture-amount").press("End");
      await page.locator("#sculpture-turn").press("End");
      assert.ok(Math.abs((await angle()) - original - Math.PI) < .001);
      await button("Reset shape").click();
      assert.equal(await angle(), original);
      console.log("ok ·", work.title);
    }
    const select = page.locator("#study-selection");
    const show = async (name, href) => {
      await button(name).click();
      const frame = page.frameLocator("iframe");
      await frame.locator("body").waitFor();
      assert.equal(await page.locator("iframe").getAttribute("src"), href);
      if (href.endsWith("-film")) {
        await frame.locator("video").first().waitFor({ state: "attached" });
        assert.ok(await frame.locator("video").first().evaluate(video => video.paused));
      } else {
        assert.ok((await frame.locator("body").innerText()).length > 40);
      }
      await button("← Back to sculpture").click();
      await page.locator("iframe").waitFor({ state: "detached" });
      assert.equal(await status(), "focus");
    };
    for (const work of cabinet) {
      await select.selectOption(work.form);
      assert.ok(await page.evaluate(form => window.__vantaStudio.debug().scene.getObjectByName("Study " + form).visible, work.form));
      await show("Play here", work.href);
      if (work.film) await show("Watch " + work.film + " →", work.href + "-film");
      console.log("ok ·", work.href);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await select.selectOption("ix");
    await page.evaluate(() => window.__vantaStudio.renderNow());
    await shot("phone-cabinet");
    await button("Play here").click();
    await page.frameLocator("iframe").getByRole("navigation", { name: "Autopoiesis studies" }).waitFor();
    await page.frameLocator("iframe").locator("body").press("Escape");
    await panel.waitFor();
    await page.locator("iframe").waitFor({ state: "detached" });
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => window.__vantaStudio.mode === "walk");
    await button("Map").click();
    await page.getByRole("dialog").getByRole("button", { name: /The Gallery/ }).click();
    await page.waitForFunction(() => window.__vantaStudio.getTarget()?.id === "experiment-cabinet");
    await shot("phone-gallery");
    await page.mouse.click(195, 420);
    await select.waitFor();
    assert.equal(await select.inputValue(), "ix");
    console.log("ok · phone framing, direct picking and return from the score");
    await page.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function(kind, ...rest) {
        return kind.includes("webgl") ? null : get.call(this, kind, ...rest);
      };
    });
    await page.goto(base + "/studio", { waitUntil: "domcontentloaded" });
    await page.locator('[data-studio-root][data-webgl="fallback"]').waitFor();
    await button("Enter the Studio").click();
    await button("Play the experiment cabinet").click();
    await select.selectOption("x");
    await button("Play here").click();
    await page.frameLocator("iframe").getByRole("navigation", { name: "Autopoiesis studies" }).waitFor();
    await button("← Back to sculpture").click();
    await select.waitFor();
    assert.deepEqual(errors, []);
    console.log("ok · text index without WebGL, no page or shader errors");
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
