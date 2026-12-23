/**
 * Run after npm run build. Uses the export on disk, never the public site.
 * Needs playwright-core and a WebGL-capable Chromium.
 * CHROMIUM_PATH selects an installed browser. --live also draws the room.
 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright-core");
const root = path.resolve(__dirname, "../out");
const html = fs.readFileSync(path.join(root, "studio.html"), "utf8");
const initial = new Set(Array.from(html.matchAll(/<script[^>]*src="([^"]+\.js)"/g), match => match[1]));
const url = "http://127.0.0.1/studio?inspect&tier=low";

function gate() {
  let release;
  const waiting = new Promise(resolve => { release = resolve; });
  return { waiting, release };
}

async function check(browser, scenario) {
  const page = await browser.newPage({ viewport: { width: 980, height: 670 }, reducedMotion: "reduce" });
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const boot = gate();
  const stage = gate();
  let requests = 0;
  let reject = false;
  await page.addInitScript(unsupported => {
    window.audioStarts = 0;
    window.AudioContext = class extends AudioContext {
      constructor(...args) { super(...args); window.audioStarts++; }
    };
    if (unsupported) {
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        return type.includes("webgl") ? null : get.call(this, type, ...args);
      };
    }
  }, scenario === "unsupported");
  await page.route("**/*", async route => {
    const { origin, pathname } = new URL(route.request().url());
    if (origin !== new URL(url).origin) return route.abort();
    if (pathname.endsWith(".js")) {
      if (initial.has(pathname)) await boot.waiting;
      else {
        requests++;
        await stage.waiting;
        if (reject) return route.abort();
      }
    }
    const file = path.join(root, pathname === "/studio" ? "studio.html" : pathname);
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file)) return route.fulfill({ status: 404 });
    return route.fulfill({ path: file });
  });
  const intro = page.locator('section[aria-labelledby="studio-title"]');
  const button = (within, name) => within.getByRole("button", { name, exact: true });
  const press = button(intro, "Play the Chord Press");
  const enter = button(intro, "Enter the Studio");
  const tour = button(intro, "Guided Tour");
  const panel = page.locator('aside[data-kind="coda"]');
  const keys = panel.getByRole("group", { name: "Notes in your print" }).getByRole("button");
  const state = value => page.locator('[data-studio-root][data-webgl="' + value + '"]');
  const focused = selector => page.locator(selector + ":focus").waitFor();
  const silence = async () => {
    assert.equal(await page.locator('[data-sound="off"]').count(), 1);
    assert.equal(await page.evaluate(() => window.audioStarts), 0);
  };
  try {
    await page.goto(url, { waitUntil: "commit" });
    await intro.getByRole("status").filter({ hasText: "Loading studio controls…" }).waitFor();
    for (const choice of [press, enter, tour]) assert.ok(await choice.isDisabled());
    assert.ok(await intro.getByRole("link", { name: "Reload the studio" }).isVisible());
    boot.release();
    await intro.locator("button:enabled").filter({ hasText: "Play the Chord Press" }).waitFor();
    await silence();

    if (scenario === "unsupported") {
      await state("fallback").waitFor();
      assert.match(await intro.innerText(), /3D is unavailable/);
      assert.equal(requests, 0);
      await press.click();
      await panel.getByRole("img", { name: /Chord print/ }).waitFor();
      await page.keyboard.press("Escape");
      await page.locator('#studio-index[data-open="true"]').waitFor();
    } else if (scenario === "intro") {
      // The 3D module can fail before the visitor has chosen a destination.
      await button(intro, "Use text studio").focus();
      reject = true;
      stage.release();
      await state("fallback").waitFor();
      await focused("#studio-enter");
      await intro.getByText(/couldn’t load/).waitFor();
      await press.press("Enter");
      await focused("#object-panel-title");
      await panel.getByRole("img", { name: /Chord print/ }).waitFor();
    } else {
      await enter.press("Space");
      await intro.getByText("Opening the studio…").waitFor();
      await state("pending").waitFor();
      assert.equal(await enter.getAttribute("aria-busy"), "true");
      if (!requests) await page.waitForRequest(r => {
        const name = new URL(r.url()).pathname;
        return name.endsWith(".js") && !initial.has(name);
      });
      if (scenario === "walk") {
        reject = true;
        stage.release();
        await state("fallback").waitFor();
        await focused("#studio-index");
        await page.locator("#studio-index").getByText(/couldn’t load/).waitFor();
        await button(page.locator("#studio-index"), "Play the Chord Press").press("Enter");
        await focused("#object-panel-title");
      } else if (scenario === "tour") {
        await page.keyboard.press("Escape");
        assert.equal(await enter.getAttribute("aria-busy"), "false");
        await tour.press("Enter");
        await focused("#tour-title");
        await page.keyboard.press("Escape");
        await intro.getByText("Opening the studio…").waitFor();
        await button(intro, "Use text studio").press("Enter");
        await focused("#studio-index");
      } else {
        // Supersede the pending walk without retrying either choice.
        await page.keyboard.press("Tab");
        await page.keyboard.press("Tab");
        assert.ok(await press.evaluate(el => el === document.activeElement));
        await page.keyboard.press("Enter");
        await focused("#object-panel-title");
        await panel.getByText("Preparing the 3D room…").waitFor();
        await panel.getByRole("img", { name: /Chord print/ }).waitFor();
        await page.keyboard.press("Escape");
        await press.waitFor();
        assert.ok(await press.evaluate(el => el === document.activeElement));
        await page.keyboard.press("Space");
        await focused("#object-panel-title");
        await keys.nth(1).press("Space");
        assert.equal(await keys.nth(1).getAttribute("aria-pressed"), "false");
        if (scenario === "text") {
          await button(panel, "Use text studio").press("Enter");
          await focused("#object-panel-title");
          stage.release();
          await page.waitForLoadState("networkidle");
          await state("fallback").waitFor();
          assert.equal(await page.locator("[data-studio-canvas]").count(), 0);
          await panel.getByText(/Text studio\. All instruments/).waitFor();
        } else if (scenario === "live") {
          stage.release();
          await state("active").waitFor({ timeout: 180000 });
          await page.waitForFunction(() => window.__vantaStudio?.mode === "focus", null, { timeout: 90000 });
          assert.equal(await panel.getByText("Preparing the 3D room…").count(), 0);
          assert.ok(await keys.nth(1).evaluate(el => el === document.activeElement));
          await page.keyboard.press("Escape");
          await focused("#studio-main");
          await button(page, "Index").press("Enter");
          await focused("#studio-index");
          const again = button(page.locator("#studio-index"), "Play the Chord Press");
          await again.focus();
          const start = performance.now();
          await page.keyboard.press("Space");
          await focused("#object-panel-title");
          console.log("Warm index activation to observed focus (ms)", Math.round(performance.now() - start));
          await state("active").waitFor();
          // Lose the actual test canvas, without changing browser settings.
          await page.locator("[data-studio-canvas] canvas[data-painted]").evaluate(canvas => {
            canvas.getContext("webgl2").getExtension("WEBGL_lose_context").loseContext();
          });
          await state("fallback").waitFor();
          await panel.getByRole("img", { name: /Chord print/ }).waitFor();
        } else {
          reject = true;
          stage.release();
          await state("fallback").waitFor();
          await panel.getByText(/couldn’t load/).waitFor();
          await panel.getByRole("img", { name: /Chord print/ }).waitFor();
          assert.ok(await keys.nth(1).evaluate(el => el === document.activeElement));
          await checkEdition(page, panel, keys);
          await silence();
          reject = false;
          await panel.getByRole("link", { name: "Reload to try 3D" }).press("Enter");
          await press.waitFor();
          await button(intro, "Use text studio").click();
          await focused("#studio-index");
        }
        if (scenario !== "fail") assert.equal(await keys.nth(1).getAttribute("aria-pressed"), "false");
      }
    }
    await silence();
    assert.deepEqual(errors, []);
    console.log("ok", scenario);
  } finally {
    boot.release();
    stage.release();
    await page.close();
  }
}

async function checkEdition(page, panel, keys) {
  const saving = page.waitForEvent("download");
  await panel.getByRole("button", { name: "Save print (PNG)" }).click();
  const png = fs.readFileSync(await (await saving).path());
  // Remove only the press's tEXt chunk. Both PNGs still have the same pixels.
  const at = 8 + 12 + png.readUInt32BE(8);
  assert.equal(png.toString("ascii", at + 4, at + 12), "tEXtVant");
  const stripped = Buffer.concat([png.subarray(0, at), png.subarray(at + 12 + png.readUInt32BE(at))]);
  const reopen = async buffer => {
    const choosing = page.waitForEvent("filechooser");
    await panel.getByRole("button", { name: "Reopen an edition" }).press("Enter");
    await (await choosing).setFiles({ name: "print.png", mimeType: "image/png", buffer });
  };
  await keys.nth(1).click();
  await reopen(stripped);
  await panel.getByText(/does not carry a Chord Press edition/).waitFor();
  assert.equal(await keys.nth(1).getAttribute("aria-pressed"), "true");
  await reopen(png);
  await panel.getByText(/^Reopened /).waitFor();
  assert.equal(await keys.nth(1).getAttribute("aria-pressed"), "false");
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    for (const scenario of ["unsupported", "intro", "tour", "walk", "text", "fail"]) await check(browser, scenario);
    if (process.argv.includes("--live")) await check(browser, "live");
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
