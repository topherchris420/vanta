// The Ultra tier on /studio. Run against `npm run build && npm start` with
// Playwright installed outside the site:
// CHROMIUM_PATH=/path/to/chromium node scripts/studioUltraChecks.js http://localhost:3000 [ultra.png]
//
// Headless Chromium runs WebGPU on SwiftShader but cannot present a WebGPU
// canvas, so the page is asked to read Ultra's frames back into a 2D canvas
// (window.__obscuraReadback). Everything else is the visitor's path.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { chromium } = require("playwright-core");

const base = process.argv[2] || "http://localhost:3000";
const screenshot = process.argv[3] || "studio-ultra.png";

const until = async (check, what, timeout = 120000) => {
  const end = Date.now() + timeout;
  for (;;) {
    if (await check()) return;
    if (Date.now() > end) throw new Error(`Timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
};

const open = async (browser, init) => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" });
  page.setDefaultTimeout(120000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  if (init) await page.addInitScript(init);
  return { page, errors };
};

const enter = async (page) => {
  await page.waitForFunction(() => !!window.__vantaStudio);
  await page.getByRole("button", { name: "Enter the Studio" }).click();
  await page.waitForFunction(() => window.__vantaStudio.mode === "walk", null, { timeout: 120000 });
};

// The Graphics menu lives in the Help card.
const graphics = async (page) => {
  const help = page.getByRole("button", { name: "Help", exact: true });
  if ((await help.getAttribute("aria-pressed")) !== "true") await help.click();
  return page.locator("#studio-quality");
};
const closeHelp = async (page) => {
  const help = page.getByRole("button", { name: "Help", exact: true });
  if ((await help.getAttribute("aria-pressed")) === "true") await help.click();
};
const graphicsOptions = async (page) =>
  (await graphics(page)).locator("option").evaluateAll((options) => options.map((option) => option.value));

// Mean luminance of a frame Ultra reads back, and the frame as a PNG.
const capture = (page) =>
  page.evaluate(async () => {
    const image = await window.__vantaStudio.debug().ultra.capture();
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    canvas.getContext("2d").putImageData(new ImageData(image.data, image.width, image.height), 0, 0);
    let sum = 0;
    for (let i = 0; i < image.data.length; i += 4) sum += 0.2126 * image.data[i] + 0.7152 * image.data[i + 1] + 0.0722 * image.data[i + 2];
    return { mean: sum / (image.data.length / 4), png: canvas.toDataURL("image/png") };
  });

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ["--enable-unsafe-webgpu", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
  });
  try {
    // 1. A browser without WebGPU is not offered Ultra, and ?tier=ultra
    //    leaves it on its usual tier without an error.
    {
      const { page, errors } = await open(browser, () => {
        Object.defineProperty(Navigator.prototype, "gpu", { get: () => undefined });
      });
      await page.goto(base + "/studio?tier=ultra&inspect", { waitUntil: "domcontentloaded" });
      await enter(page);
      assert.ok(!(await graphicsOptions(page)).includes("ultra"), "Ultra is not offered without WebGPU");
      await page.waitForTimeout(1500);
      assert.notEqual(await page.evaluate(() => window.__vantaStudio.getTier()), "ultra");
      assert.deepEqual(errors, []);
      console.log("ok no WebGPU: Ultra not offered, ?tier=ultra ignored");
      await page.close();
    }

    // 2. When the GPU will not give Ultra a device, the studio stays on High
    //    and says so.
    {
      const { page } = await open(browser, () => {
        if (window.GPUAdapter) GPUAdapter.prototype.requestDevice = () => Promise.reject(new Error("no device (check)"));
      });
      await page.goto(base + "/studio?inspect", { waitUntil: "domcontentloaded" });
      await enter(page);
      await (await graphics(page)).selectOption("ultra");
      await page.getByText(/Ultra could not run here, so the studio is drawn on High/).waitFor();
      assert.equal(await page.evaluate(() => window.__vantaStudio.getTier()), "high");
      assert.equal(await (await graphics(page)).inputValue(), "high");
      assert.equal(await page.locator('canvas[data-engine="obscura"]').count(), 0, "no Ultra canvas left behind");
      console.log("ok failed device: back on High with an announcement");
      await page.close();
    }

    // 3. Ultra itself: it starts, the visitor walks, picks and turns the
    //    lights down, and a frame is saved.
    const { page, errors } = await open(browser, () => {
      // Two samples a pixel: enough to see the long exposure open, develop
      // and finish on a software GPU.
      window.__obscuraReadback = { filmSamples: 2, probesPerFrame: 11520 };
      // Keep each WebGPU device the page is given, so the check can lose
      // Ultra's mid-walk.
      window.__gpuDevices = [];
      if (window.GPUAdapter) {
        const requestDevice = GPUAdapter.prototype.requestDevice;
        GPUAdapter.prototype.requestDevice = async function (...args) {
          const device = await requestDevice.apply(this, args);
          window.__gpuDevices.push(device);
          return device;
        };
      }
    });
    await page.goto(base + "/studio?tier=ultra&inspect", { waitUntil: "domcontentloaded" });
    // Ultra starts behind the entry screen. On a software GPU the WebGL
    // room's own start (shader compiles) holds the page for minutes, so the
    // visitor enters once Ultra has taken over.
    await page.waitForFunction(() => !!window.__vantaStudio, null, { timeout: 300000 });
    await until(() => page.evaluate(() => window.__vantaStudio.debug().ultra?.active === true), "Ultra starts", 420000);
    // A WebGPU device stays alive across the WebGL portrait cut, including
    // when the light changes. Never draw the Archive over the sitter.
    const webgl = page.locator('canvas[data-painted]:not([data-engine="obscura"])');
    const obscura = page.locator('canvas[data-engine="obscura"]:visible');
    const devices = () => page.evaluate(() => window.__gpuDevices.length);
    const initialDevices = await devices();
    await page.getByRole("button", { name: "Artist portrait" }).click();
    await webgl.waitFor({ state: "visible" });
    assert.equal(await obscura.count(), 0);
    const nightSwitch = page.getByRole("button", { name: "After dark", exact: true });
    await nightSwitch.click();
    await page.waitForFunction(() => window.__vantaStudio.debug().night === 1);
    assert.ok(await webgl.isVisible());
    await nightSwitch.click();
    await page.waitForFunction(() => window.__vantaStudio.debug().night === 0);
    await page.keyboard.press("Escape");
    await obscura.waitFor();
    assert.equal(await webgl.isVisible(), false);
    assert.equal(await devices(), initialDevices);
    assert.equal(await page.evaluate(() => window.__vantaStudio.getTier()), "ultra");
    console.log("ok live portrait in both light settings and return to the same Ultra device");
    await enter(page);
    assert.equal(await page.evaluate(() => window.__vantaStudio.getTier()), "ultra");
    assert.ok((await graphicsOptions(page)).includes("ultra"));
    assert.equal(await (await graphics(page)).inputValue(), "ultra");
    assert.equal(await page.locator('canvas[data-engine="obscura"]:visible').count(), 1, "Obscura's picture is shown");
    const stats = await page.evaluate(() => window.__vantaStudio.debug().ultra.stats);
    assert.ok(stats.draws > 50, `the room is drawn natively (${stats.draws} draws)`);
    assert.ok(stats.lights > 0, "the lamps are lit");
    console.log(`ok Ultra starts: ${stats.draws} draws, ${stats.lights} lights, ${stats.size.join("x")}`);

    await closeHelp(page);
    const pose = () => page.evaluate(() => window.__vantaStudio.getPose());
    const before = await pose();
    await page.keyboard.down("KeyW");
    await until(async () => (await pose()).z < before.z - 0.6, "W walks north on Ultra", 90000);
    await page.keyboard.up("KeyW");
    const picked = await page.evaluate(() => {
      const api = window.__vantaStudio;
      const { camera } = api.debug();
      const ahead = camera.position.clone().add(camera.getWorldDirection(camera.position.clone()).multiplyScalar(3));
      const p = ahead.project(camera);
      return { centre: api.pick(p.x, p.y)?.id ?? null, sky: api.pick(0, 0.98) };
    });
    console.log(`ok walking and picking on Ultra (centre: ${picked.centre ?? "nothing in reach"})`);

    // The camera: the meter reads the picture and the exposure settles on
    //    it; the sunlit air and the dust are drawn.
    const ultraStats = () => page.evaluate(() => window.__vantaStudio.debug().ultra.stats);
    const gi = () => page.evaluate(() => window.__vantaStudio.debug().ultra.stats.gi);
    // The volume keeps part of the old light at each update of every probe
    // and bounces the rest from the last answer, so a change in the light
    // takes a few full cycles of updates to settle. Twenty cycles after the
    // light last changed the picture is finished, and a still room (these
    // pages ask for reduced motion) draws no more frames: the volume has
    // settled as far as it will.
    const settled = async (cycles = 4) => {
      const { updates: start, probes, perUpdate } = await gi();
      const count = cycles * Math.ceil(probes / perUpdate);
      await until(async () => {
        const { updates, finished } = await page.evaluate(() => {
          const ultra = window.__vantaStudio.debug().ultra;
          return { updates: ultra.stats.gi.updates, finished: ultra.settled };
        });
        return updates >= start + count || (finished && updates > start);
      }, `${count} probe updates`, 600000);
    };
    // A finished picture, drawn after the given frame: twenty cycles of the
    // probes, all of them traced each frame here, then the long exposure.
    const pictureSettles = async (when) => {
      const { frame: from } = await ultraStats();
      await until(
        () => page.evaluate((from) => {
          const ultra = window.__vantaStudio.debug().ultra;
          return ultra.settled && ultra.stats.frame > from;
        }, from),
        `the picture settles ${when}`,
        1800000,
      );
    };
    // The meter reads the picture a frame or two late, and a still frame
    // (these pages ask for reduced motion) takes its exposure at once, so
    // a few new readings come before the exposure is judged.
    const exposureSettles = async (when) => {
      const { exposure: { readings: from } } = await ultraStats();
      await until(async () => {
        const { exposure } = await ultraStats();
        return exposure.readings >= from + 4 && Math.abs(exposure.ev - exposure.target) < 0.05;
      }, `the exposure settles ${when}`, 180000);
    };
    await exposureSettles("by day");
    const dayCamera = await ultraStats();
    assert.equal(dayCamera.haze, true, "the sunlit air is drawn");
    assert.ok(dayCamera.particles > 0, `the dust is drawn (${dayCamera.particles})`);
    console.log(`ok camera by day: metered ${dayCamera.exposure.metered.toFixed(1)} nits, EV100 ${dayCamera.exposure.ev.toFixed(2)}; ${dayCamera.particles} motes`);

    // Help's lighting controls (and G): Direct only leaves the probes'
    // diffuse light out of the picture, and Exposure moves the camera a stop
    // at a time after metering. The meter reads nits before exposure, so the
    // compensation is not adapted away.
    {
      const lit = (await ultraStats()).exposure;
      await page.evaluate(() => window.__vantaStudio.setIndirect(false));
      await exposureSettles("with direct light only");
      const direct = (await ultraStats()).exposure;
      assert.ok(direct.metered < lit.metered * 0.95, `direct light only is darker (${lit.metered.toFixed(1)} -> ${direct.metered.toFixed(1)} nits)`);
      await page.evaluate(() => window.__vantaStudio.setIndirect(true));
      await exposureSettles("with the bounce back");
      const bounced = (await ultraStats()).exposure;
      assert.ok(bounced.metered > direct.metered * 1.05, `the bounce comes back (${direct.metered.toFixed(1)} -> ${bounced.metered.toFixed(1)} nits)`);
      await page.evaluate(() => window.__vantaStudio.setExposureCompensation(1));
      await exposureSettles("a stop brighter");
      const brighter = (await ultraStats()).exposure;
      // The probes are still converging here, so the metered light drifts a
      // little between readings: a quarter stop either way.
      assert.ok(Math.abs(brighter.ev - (bounced.ev - 1)) < 0.25, `+1 EV opens the camera a stop (EV100 ${bounced.ev.toFixed(2)} -> ${brighter.ev.toFixed(2)})`);
      await page.evaluate(() => window.__vantaStudio.setExposureCompensation(0));
      await exposureSettles("at the metered exposure again");
      console.log(`ok lighting controls: direct only ${lit.metered.toFixed(1)} -> ${direct.metered.toFixed(1)} nits; +1 EV takes EV100 ${bounced.ev.toFixed(2)} -> ${brighter.ev.toFixed(2)}`);
    }

    // The hand camera: a longer lens narrows the view, an open aperture
    //    develops a long exposure focused where the visitor clicks, and the
    //    photograph is a PNG. Putting it away gives the walking view back.
    {
      const fov = () => page.evaluate(() => window.__vantaStudio.debug().camera.fov);
      const walking = await fov();
      await page.keyboard.press("c");
      const camera = page.getByRole("region", { name: "Camera" });
      await camera.getByLabel("Lens").selectOption("85");
      await camera.getByLabel("Aperture").selectOption("1.4");
      await until(async () => (await fov()) < 20, "the 85 mm lens narrows the view");
      const focus = camera.getByLabel(/^Focus/);
      const from = await focus.inputValue();
      await page.mouse.click(640, 300);
      await until(async () => (await focus.inputValue()) !== from, "a click focuses");
      await until(
        () => page.evaluate(() => {
          const film = window.__vantaStudio.getExposureProgress();
          return Boolean(film?.of) && film.samples >= film.of;
        }),
        "the exposure develops",
        600000,
      );
      await camera.getByText("Developed", { exact: true }).waitFor();
      const [download] = await Promise.all([
        page.waitForEvent("download"),
        camera.getByRole("button", { name: "Save photograph" }).click(),
      ]);
      assert.equal(download.suggestedFilename(), "vanta-studio.png");
      const saved = fs.readFileSync(await download.path());
      assert.equal(saved.subarray(1, 4).toString(), "PNG");
      await page.keyboard.press("Escape");
      await camera.waitFor({ state: "detached" });
      await until(async () => Math.abs((await fov()) - walking) < 0.5, "the walking view comes back");
      console.log(`ok camera: 85 mm at f/1.4, focused by a click, developed and saved (${Math.round(saved.length / 1024)} KB)`);
    }

    const day = await capture(page);
    fs.writeFileSync(screenshot, Buffer.from(day.png.split(",")[1], "base64"));
    await page.evaluate(() => window.__vantaStudio.setNight(true));
    await until(() => page.evaluate(() => window.__vantaStudio.debug().night === 1), "night falls", 60000);
    const night = await capture(page);
    assert.ok(night.mean < day.mean, `night is darker than day (${night.mean.toFixed(1)} < ${day.mean.toFixed(1)})`);
    fs.writeFileSync(screenshot.replace(/\.png$/, "-night.png"), Buffer.from(night.png.split(",")[1], "base64"));
    console.log(`ok night: mean ${day.mean.toFixed(1)} -> ${night.mean.toFixed(1)}; saved ${screenshot}`);
    // The day's light leaves the probes over a few cycles, and the meter
    // follows the room as it darkens: judge the exposure once the picture
    // is finished, which puts the exposure on its target.
    // Nothing from here on looks at the pixels, and a software GPU's time goes
    // mostly on them: a smaller picture finishes in minutes.
    await page.setViewportSize({ width: 800, height: 500 });
    await pictureSettles("by night");
    const nightCamera = await ultraStats();
    assert.ok(
      nightCamera.exposure.ev < dayCamera.exposure.ev,
      `the camera opens up after dark (metered ${dayCamera.exposure.metered.toFixed(2)} -> ${nightCamera.exposure.metered.toFixed(2)} nits, EV100 ${dayCamera.exposure.ev.toFixed(2)} -> ${nightCamera.exposure.ev.toFixed(2)})`,
    );
    console.log(`ok camera by night: metered ${nightCamera.exposure.metered.toFixed(2)} nits, EV100 ${nightCamera.exposure.ev.toFixed(2)}`);

    // GI: the probe volume comes up, the probes buried in walls switch off,
    //    and the reading lamp's bounced light leaves with the lamp.
    await until(async () => (await gi()).ready, "the probe volume is ready", 600000);
    const volume = await gi();
    const lamp = await page.evaluate(() => Array.from(window.__vantaStudio.debug().lamp.matrixWorld.elements.slice(12, 15)));
    const probesNearLamp = () => page.evaluate((near) => window.__vantaStudio.debug().ultra.probeStats(near), { point: lamp, radius: 1.5 });
    // Each probe ray lights its hit with one lamp, chosen by its share, so
    // one reading is noisy: average five, a full cycle apart, from the
    // third cycle after the switch to the seventh, while the volume still
    // updates.
    const nearLamp = async () => {
      const readings = [];
      for (let i = 0; i < 5; i += 1) {
        await settled(1);
        readings.push(await probesNearLamp());
      }
      const values = readings.map((reading) => reading.meanIrradiance);
      return { ...readings.at(-1), meanIrradiance: values.reduce((sum, value) => sum + value, 0) / values.length, values };
    };
    await page.evaluate(() => window.__vantaStudio.setLamp(true));
    await settled(2);
    const lit = await nearLamp();
    assert.ok(lit.active > 0 && lit.inactive > 0, `probes are active (${lit.active}) and some switched off (${lit.inactive})`);
    assert.equal(lit.untraced, 0, "every probe has been traced");
    assert.ok(lit.counted > 0, "probes surround the reading lamp");
    await page.evaluate(() => window.__vantaStudio.setLamp(false));
    await settled(2);
    const dark = await nearLamp();
    // At night the reading lamp is one of the studio's nineteen lights: a
    // seventh to two fifths of the bounced light near it is its own.
    const shown = (state) => `${state.meanIrradiance.toFixed(2)} [${state.values.map((value) => value.toFixed(2)).join(" ")}]`;
    assert.ok(dark.meanIrradiance < lit.meanIrradiance * 0.9, `the lamp's bounced light leaves with it (${shown(lit)} -> ${shown(dark)} nits)`);
    console.log(`ok GI: ${volume.triangles} triangles, ${volume.probes} probes (${lit.active} active, ${lit.inactive} off); near the lamp ${shown(lit)} -> ${shown(dark)} nits`);

    // Reflections and glass: once the scene is traced, every frame traces
    //    its reflections, and the glass in view is drawn over the picture.
    const surfaces = await page.evaluate(() => window.__vantaStudio.debug().ultra.stats);
    assert.equal(surfaces.reflections.traced, true, "reflections are traced");
    assert.equal(surfaces.transparentDrawn, surfaces.transparent, `every transparent surface in view is drawn (${surfaces.transparentDrawn} of ${surfaces.transparent})`);
    console.log(`ok reflections at ${surfaces.reflections.size.join("x")}; ${surfaces.transparentDrawn} transparent surfaces drawn`);

    // 4. Ultra -> Light -> Ultra mid-walk: one canvas at a time, and Ultra
    //    starts again.
    await (await graphics(page)).selectOption("low");
    await until(() => page.evaluate(() => window.__vantaStudio.debug().ultra === null), "Ultra stops on Light");
    assert.equal(await page.locator('canvas[data-engine="obscura"]').count(), 0);
    assert.ok(await page.locator('canvas[data-painted]:not([data-engine="obscura"])').isVisible(), "the WebGL canvas is back");
    await (await graphics(page)).selectOption("ultra");
    await until(() => page.evaluate(() => window.__vantaStudio.debug().ultra?.active === true), "Ultra starts again", 180000);
    assert.equal(await page.locator('canvas[data-engine="obscura"]:visible').count(), 1);
    console.log("ok Ultra -> Light -> Ultra");

    // 5. The archive draws with its own WebGL shaders; on Ultra it reaches
    //    the picture through the foreign layer.
    const root = page.locator("[data-studio-root]");
    await closeHelp(page);
    if ((await page.locator("#studio-index").getAttribute("data-open")) !== "true") {
      await page.getByRole("button", { name: "Index", exact: true }).click();
    }
    await page.locator("#studio-index").getByRole("button", { name: "Approach the Event Horizon Archive", exact: true }).click();
    await until(async () => (await root.getAttribute("data-panel")) === "true", "the archive's panel opens", 180000);
    await page.keyboard.press("Escape");
    await until(async () => (await root.getAttribute("data-panel")) === "false", "Escape closes the panel");
    await until(async () => {
      const { foreign, foreignDrawn } = await page.evaluate(() => window.__vantaStudio.debug().ultra.stats);
      return foreign > 0 && foreignDrawn;
    }, "the archive is drawn through the foreign layer", 180000);
    const archive = await page.evaluate(() => window.__vantaStudio.debug().ultra.stats);
    console.log(`ok the archive through the foreign layer (${archive.foreign} foreign objects in view)`);

    // 6. A device lost mid-walk drops the studio to High, with the same
    //    announcement as a failed start.
    await page.evaluate(() => window.__gpuDevices.at(-1).destroy());
    await page.getByText(/Ultra could not run here, so the studio is drawn on High/).waitFor({ timeout: 120000 });
    await until(() => page.evaluate(() => window.__vantaStudio.getTier() === "high"), "the studio steps down to High");
    assert.equal(await page.locator('canvas[data-engine="obscura"]').count(), 0, "no Ultra canvas left behind");
    assert.ok(await page.locator('canvas[data-painted]:not([data-engine="obscura"])').isVisible(), "the WebGL canvas is back");
    console.log("ok lost device: back on High with an announcement");

    const unexpected = errors.filter((error) => !/Failed to load resource/.test(error));
    assert.deepEqual(unexpected, [], "no page errors");
    console.log("ok no errors");
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
