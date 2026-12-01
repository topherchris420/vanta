/** Workbench browser smoke + screenshots; Playwright is intentionally dev-only.
 *
 * URL mode: node scripts/studioWorkbenchChecks.js http://localhost:3000/
 * Static export mode: STUDIO_EXPORT_ROOT=out node scripts/studioWorkbenchChecks.js
 * Set CHROMIUM_PATH for an installed Chromium. STUDIO_FAKE_MIC_WAV should
 * name a local mono 240 Hz sine WAV; only fake audio is requested by this test.
 * Optional: STUDIO_BASELINE_ROOT, STUDIO_SCREENSHOTS, CHROMIUM_ARGS_JSON.
 */
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { chromium, devices } = require("playwright");

const base = (process.argv[2] || "https://studio.test").replace(/\/$/, "");
const currentRoot = process.env.STUDIO_EXPORT_ROOT;
const previousRoot = process.env.STUDIO_BASELINE_ROOT;
const wave = process.env.STUDIO_FAKE_MIC_WAV;
const textOnly = process.env.STUDIO_TEXT_ONLY === "1";
const reduced = process.env.STUDIO_REDUCED_MOTION === "1";
const screenshots = process.env.STUDIO_SCREENSHOTS;
const mime = {
  ".html": "text/html", ".js": "text/javascript", ".json": "application/json",
  ".css": "text/css", ".svg": "image/svg+xml", ".webp": "image/webp", ".jpg": "image/jpeg",
  ".png": "image/png", ".woff2": "font/woff2", ".glb": "model/gltf-binary", ".wav": "audio/wav",
};

async function open(browser, root, mobile = false) {
  const context = await browser.newContext({
    ...(mobile ? devices["iPhone 13"] : { viewport: { width: 1100, height: 760 } }),
    reducedMotion: mobile || reduced ? "reduce" : "no-preference",
    permissions: wave ? ["microphone"] : [],
  });
  if (root) {
    const out = path.resolve(root);
    await context.route("**/*", async (route) => {
      const target = new URL(route.request().url());
      if (target.origin !== new URL(base).origin) return route.abort();
      const url = decodeURIComponent(target.pathname);
      const name = path.resolve(out, "." + (url === "/" ? "/index.html" : path.extname(url) ? url : url + ".html"));
      if (!name.startsWith(out + path.sep)) return route.abort();
      try {
        return await route.fulfill({ body: await fs.readFile(name), contentType: mime[path.extname(name)] || "application/octet-stream" });
      } catch {
        return route.fulfill({ status: 404, body: "" });
      }
    });
  }
  const fallback = mobile || textOnly;
  await context.addInitScript(({ fallback }) => {
    window.workbenchAudit = { contexts: 0, stops: 0, panners: 0, loops: 0, draws: 0 };
    if (fallback) {
      const canvas = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
        return kind.startsWith("webgl") || kind === "experimental-webgl" ? null : canvas.call(this, kind, ...args);
      };
    }
    if (!fallback) {
      Object.defineProperty(navigator, "deviceMemory", { value: 4 });
      Object.defineProperty(navigator, "hardwareConcurrency", { value: 4 });
    }
    const stats = window.workbenchAudit;
    const Audio = window.AudioContext;
    window.AudioContext = class extends Audio {
      constructor() { super(); stats.contexts++; }
      createPanner() { stats.panners++; return super.createPanner(); }
      createBufferSource() {
        const node = super.createBufferSource();
        const start = node.start;
        node.start = function (...args) {
          if (this.loop) stats.loops++;
          return start.apply(this, args);
        };
        return node;
      }
    };
    const stop = MediaStreamTrack.prototype.stop;
    MediaStreamTrack.prototype.stop = function () {
      stats.stops++;
      return stop.call(this);
    };
    const gl2 = window.WebGL2RenderingContext;
    if (gl2) {
      for (const name of ["drawArrays", "drawElements", "drawArraysInstanced", "drawElementsInstanced"]) {
        const draw = gl2.prototype[name];
        gl2.prototype[name] = function (...args) {
          stats.draws++;
          return draw.apply(this, args);
        };
      }
    }
  }, { fallback });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`${base}/studio?inspect`, { waitUntil: "domcontentloaded", timeout: 90000 });
  console.log("loaded", mobile ? "phone text fallback" : "desktop");
  await page.waitForFunction((expected) => document.querySelector("[data-studio-root]")?.dataset.webgl === expected, fallback ? "fallback" : "active", { timeout: 90000 });
  if (!fallback) await page.evaluate(() => window.__vantaStudio.setTier("low"));
  assert.equal(await page.evaluate(() => window.workbenchAudit.contexts), 0, "silent on arrival");
  if (!fallback && root === currentRoot) await snapshot(page, "workbench-studio-entry");
  await page.getByRole("button", { name: "Enter the Studio" }).click();
  await page.waitForFunction(() => document.querySelector("[data-studio-root]")?.dataset.phase === "studio");
  if (fallback) await page.waitForFunction(() => document.activeElement?.id === "studio-index");
  console.log("entered", fallback ? "text fallback" : "desktop WebGL");
  return { context, page, errors };
}

async function fromIndex(page, name, keyboard = false) {
  const index = page.locator("#studio-index");
  if (await index.getAttribute("data-open") !== "true") {
    await page.getByRole("button", { name: "Index", exact: true }).click();
  }
  const target = index.getByRole("button", { name, exact: true });
  if (keyboard) await target.press("Enter");
  else await target.click();
}

const close = (page) => page.keyboard.press("Escape");
const panel = (page, title) => page.getByRole("complementary", { name: title });
const snapshot = async (page, name) => {
  if (!screenshots) return;
  const motion = await page.evaluate(() => Boolean(window.__vantaStudio) && !window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  if (motion) await page.evaluate(() => window.__vantaStudio.setReducedMotion(true));
  try {
    await page.screenshot({
      path: path.join(screenshots, name + ".jpg"), type: "jpeg", quality: 82,
      timeout: 90000,
    });
  } finally {
    if (motion) await page.evaluate(() => window.__vantaStudio.setReducedMotion(false));
  }
};

async function rate(page) {
  return page.evaluate(() => new Promise((resolve) => {
    const intervals = [];
    const start = performance.now();
    let last = start;
    const startDraws = window.workbenchAudit.draws;
    const next = (now) => {
      intervals.push(now - last);
      last = now;
      if (now - start < 3500) return requestAnimationFrame(next);
      const sorted = intervals.slice(1).sort((a, b) => a - b);
      const p95 = sorted[Math.floor(0.95 * (sorted.length - 1))];
      resolve({ rafCount: sorted.length, p95IntervalMs: p95, drawCalls: window.workbenchAudit.draws - startDraws });
    };
    requestAnimationFrame(next);
  }));
}

(async () => {
  if (screenshots) await fs.mkdir(screenshots, { recursive: true });
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: [...JSON.parse(process.env.CHROMIUM_ARGS_JSON || "[]"),
      "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist",
      ...(wave ? ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream",
        `--use-file-for-fake-audio-capture=${path.resolve(wave)}`] : [])],
  });
  try {
    const desktop = await open(browser, currentRoot);
    const { page } = desktop;
    await fromIndex(page, "Open the compass study", true);
    const compass = panel(page, "Compass study");
    await compass.waitFor();
    console.log("opened compass from index by keyboard");
    assert.equal(await page.evaluate(() => document.activeElement?.id), "object-panel-title");
    assert.equal(await compass.getByText("Lift the blotter").count(), 0);
    const step = compass.getByRole("button", { name: "Step the compass" });
    for (let i = 0; i < 6; i++) await step.press("Enter");
    await compass.getByText("Six steps. The last mark meets the first.").waitFor();
    await compass.locator('[class*="panelBody"]').evaluate((el) => { el.scrollTop = 0; });
    if (!textOnly && !reduced) await page.waitForTimeout(1900);
    await snapshot(page, "workbench-compass");
    console.log("captured compass finish");
    await compass.getByText("Lift the blotter").click();
    const foldedNote = compass.getByText("Unfold a loose leaf");
    await foldedNote.press("Enter");
    const decodedWord = compass.locator("#loose-leaf-reading");
    assert.equal(await decodedWord.isVisible(), false);
    const decode = compass.getByRole("button", { name: "Read the margin" });
    await decode.press("Enter");
    await decodedWord.waitFor();
    assert.match(await decodedWord.innerText(), /L · I · S · T · E · N spells LISTEN/);
    assert.equal(await compass.locator('[data-decoded="true"] li > span').allTextContents().then((values) => values.join("")), "LISTEN");
    assert.equal(await page.evaluate(() => window.workbenchAudit.contexts), 0, "decoding stays silent");
    await compass.getByRole("button", { name: "Follow the note to the plate" }).press("Enter");
    await panel(page, "Resonance plate").waitFor();
    assert.equal(await page.evaluate(() => window.workbenchAudit.contexts), 0, "following the note stays silent");
    await close(page);
    await fromIndex(page, "Open the compass study", true);
    for (let i = 0; i < 6; i++) await step.press("Enter");
    await compass.getByText("Lift the blotter").click();
    console.log("ok optional note: keyboard reveal and no audio side effects");
    await compass.getByRole("button", { name: "Sound", exact: true }).click();
    assert.equal(await compass.getByRole("link", { name: "Play the Monochord" }).getAttribute("href"), "/monochord");

    await page.getByRole("button", { name: "Sound off", exact: true }).first().click();
    await compass.getByRole("checkbox", { name: "Room tone" }).check();
    await page.waitForFunction((spatial) => window.workbenchAudit.loops === 1 && (!spatial || window.workbenchAudit.panners > 0), !textOnly);
    await page.getByRole("button", { name: "Sound on", exact: true }).first().click();
    assert.equal(await compass.getByRole("checkbox", { name: "Room tone" }).isChecked(), false);

    await compass.getByRole("button", { name: "Try the plate" }).click();
    const plate = panel(page, "Resonance plate");
    const drive = plate.getByRole("button", { name: "Drive the plate" });
    await drive.waitFor();
    await drive.click();
    if (!textOnly) await page.waitForTimeout(1600);
    await plate.locator('[class*="panelBody"]').evaluate((el) => { el.scrollTop = 0; });
    await snapshot(page, "workbench-plate");
    console.log("captured driven plate");
    const candidate = textOnly || reduced ? null : await rate(page);
    await plate.getByRole("button", { name: "Stop driving" }).click();
    if (wave) {
      await plate.getByRole("button", { name: "Use microphone" }).click();
      await plate.getByText("Listening on this device.", { exact: false }).waitFor();
      await page.waitForFunction(() => {
        const hz = Number(document.querySelector("[data-plate-frequency]")?.dataset.plateFrequency);
        return hz > 226 && hz < 254;
      });
      await close(page);
      await page.waitForFunction(() => window.workbenchAudit.stops > 0);
      console.log("ok fake microphone peak + teardown on Escape");
      await fromIndex(page, "Drive the resonance plate");
      await page.evaluate(() => {
        const media = navigator.mediaDevices;
        const capture = media.getUserMedia.bind(media);
        media.getUserMedia = (...args) => new Promise((resolve, reject) => {
          setTimeout(() => capture(...args).then(resolve, reject), 700);
        });
        window.workbenchAudit.previousStops = window.workbenchAudit.stops;
      });
      await plate.getByRole("button", { name: "Use microphone" }).click();
      await plate.getByRole("button", { name: "Cancel microphone request" }).click();
      await page.waitForFunction(() => window.workbenchAudit.stops > window.workbenchAudit.previousStops);
      await page.evaluate(() => {
        navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("fixture", "NotAllowedError"));
      });
      await plate.getByRole("button", { name: "Use microphone" }).click();
      await plate.getByText("Microphone permission was denied.", { exact: false }).waitFor();
      await plate.getByRole("button", { name: "Drive the plate" }).click();
      await plate.getByRole("button", { name: "Stop driving" }).waitFor();
      await close(page);
      console.log("ok permission cancellation releases late tracks; denial preserves oscillator");

    } else await close(page);
    assert.deepEqual(desktop.errors, []);

    const mobile = await open(browser, currentRoot, true);
    await fromIndex(mobile.page, "Open the compass study");
    const mobileCompass = panel(mobile.page, "Compass study");
    await mobileCompass.getByRole("button", { name: "Step the compass" }).tap();
    await mobileCompass.getByText("1 of 6 steps", { exact: true }).waitFor();
    assert.equal(await mobile.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    await snapshot(mobile.page, "workbench-phone-text");
    assert.deepEqual(mobile.errors, []);
    await mobile.context.close();

    let baseline = null;
    if (previousRoot && !textOnly && !reduced) {
      const previous = await open(browser, previousRoot);
      await fromIndex(previous.page, "Drive the resonance plate");
      await panel(previous.page, "Resonance plate").getByRole("button", { name: "Drive the plate" }).click();
      await previous.page.waitForTimeout(1600);
      baseline = await rate(previous.page);
      assert.deepEqual(previous.errors, []);
      await previous.context.close();
    }
    console.log(JSON.stringify({ candidate, baseline }));
    await desktop.context.close();
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
