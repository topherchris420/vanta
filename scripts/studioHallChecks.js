// Run against a static export with Playwright installed outside the site.
// CHROMIUM_PATH=/path/to/chromium node scripts/studioHallChecks.js http://localhost:3000
const assert = require("node:assert/strict");
const { chromium } = require("playwright-core");
const { voices } = require("../lib/studio/hallNotes");
const { channels } = require("../data/practice");

const base = process.argv[2] || "http://localhost:3000";
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce",
    });
    page.setDefaultTimeout(90000);
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
    await page.addInitScript(() => {
      window.tones = [];
      window.contexts = 0;
      window.AudioContext = class extends window.AudioContext {
        constructor(...args) { super(...args); window.contexts++; }
        createOscillator() {
          const oscillator = super.createOscillator();
          const set = oscillator.frequency.setValueAtTime.bind(oscillator.frequency);
          oscillator.frequency.setValueAtTime = (hz, time) => {
            window.tones.push(hz);
            return set(hz, time);
          };
          return oscillator;
        }
      };
    });
    await page.goto(base + "/studio?inspect", { waitUntil: "domcontentloaded" });
    const button = name => page.getByRole("button", { name, exact: true });
    const night = button("After dark");
    await page.waitForFunction(() => !!window.__vantaStudio);
    const root = page.locator("[data-studio-root]");
    assert.match(await root.evaluate(el => getComputedStyle(el).backgroundImage), /studio\/opening-phone\.webp/);
    const portrait = button("Artist portrait");
    await portrait.tap();
    const back = button("Back to the Hall");
    await back.waitFor();
    await page.waitForFunction(() => window.__vantaStudio.debug().camera.position.z < 2);
    assert.equal(await button("Enter the Studio").isVisible(), false);
    const view = () => page.evaluate(() => {
      const { scene, camera, renderer } = window.__vantaStudio.debug();
      const head = scene.getObjectByName("Head");
      const centre = head.getWorldPosition(camera.position.clone()).project(camera);
      let gaze;
      scene.getObjectByName("Chrisw").traverse(part => {
        if (part.material?.userData.eyes) gaze = part.material.userData.eyes.toArray();
      });
      return { gaze, x: centre.x, y: centre.y, error: renderer.getContext().getError() };
    });
    const day = await view();
    assert.ok(Math.abs(day.x) < .5 && Math.abs(day.y) < .5);
    assert.deepEqual(day.gaze, [0,0,0], "portrait looks up, reduced motion leaves eyes open");
    assert.equal(day.error, 0);
    await night.tap();
    await page.waitForFunction(() => window.__vantaStudio?.debug().night === 1);
    assert.deepEqual(await view(), day, "switching lights holds the portrait still");
    await page.keyboard.press("Escape");
    await portrait.waitFor();
    await page.waitForFunction(() => window.__vantaStudio.debug().camera.position.z > 3);
    assert.ok((await view()).gaze[1] > 0, "the reader returns to the page");
    console.log("ok · portrait, day and night, reduced motion and return to reading");
    await page.waitForSelector("canvas[data-painted]", { state: "visible" });
    const avatarVisible = visible => page.waitForFunction(visible =>
      window.__vantaStudio.debug().scene.getObjectByName("Chrisw")?.parent.visible === visible, visible);
    await avatarVisible(true);
    await button("Enter the Studio").tap();
    await page.waitForFunction(() => window.__vantaStudio.mode === "walk");
    assert.equal(await night.getAttribute("aria-pressed"), "true");
    const camera = button("First-person view");
    assert.equal(await camera.getAttribute("aria-pressed"), "true");
    await avatarVisible(false);
    const keys = page.getByRole("group", { name: "Play the hanging mobile" });
    assert.equal(await keys.getByRole("button").count(), 5);
    // Hit-test the mesh itself at its live projection, including the hollow forms.
    const points = await page.evaluate(ids => {
      const api = window.__vantaStudio;
      const { camera } = api.debug();
      return ids.map(id => {
        const p = camera.position.clone().fromArray(api.mobilePosition(id)).project(camera);
        return { id: api.pickMobile(p.x,p.y), x: (p.x+1)*innerWidth/2, y: (1-p.y)*innerHeight/2 };
      });
    }, voices(channels).map(v => v.id));
    assert.deepEqual(points.map(p => p.id), voices(channels).map(v => v.id));
    assert.ok(points.every(({ x, y }) => x > 0 && x < 390 && y > 0 && y < 844), "all five notes fit on a phone");
    await page.touchscreen.tap(points[1].x,points[1].y);
    const lit = id => page.waitForFunction(id => window.__vantaStudio.debug().state.chord.has(id), id);
    await lit("writing");
    await button("Play E4 on the mobile").tap();
    await lit("instruments");
    await page.keyboard.press("5");
    await lit("art");
    assert.equal(await page.evaluate(() => window.contexts), 0);
    console.log("ok · tap shapes, note buttons and keyboard while silent");
    await page.waitForFunction(() => {
      const { scene } = window.__vantaStudio.debug();
      const panels = ["west", "east"].map(side => scene.getObjectByName("Five voices · " + side));
      return panels.every(panel => panel?.material.uniforms.gain.value[4] === 1) &&
        scene.getObjectByName("Hall light print").visible &&
        scene.getObjectByName("Mobile · C5").material[0].emissiveIntensity > 2;
    });
    const rest = await page.evaluate(() => {
      const api = window.__vantaStudio;
      const z = api.debug().scene.getObjectByName("Mobile · C5").rotation.z;
      api.setReducedMotion(false);
      api.strikeChimes(["art"]);
      return z;
    });
    await page.waitForFunction(z => {
      const { scene } = window.__vantaStudio.debug();
      return Math.abs(scene.getObjectByName("Mobile · C5").rotation.z - z) > .01;
    }, rest);
    await page.evaluate(() => {
      window.__vantaStudio.setReducedMotion(true);
      window.__vantaStudio.setChord(null);
    });
    await page.waitForFunction(z => {
      const { scene } = window.__vantaStudio.debug();
      return !scene.getObjectByName("Hall light print").visible &&
        scene.getObjectByName("Mobile · C5").rotation.z === z;
    }, rest);
    console.log("ok · lighting, projection, swing and reduced motion");
    await button("Sound off").tap();
    await page.keyboard.press("1");
    await lit("music");
    assert.equal(await page.evaluate(() => window.tones.at(-1)), 196);
    await button("Sound on").tap();
    await night.tap();
    await page.waitForFunction(() => window.__vantaStudio.debug().night === 0);
    await button("Help").tap();
    await page.keyboard.press("4");
    assert.ok(!(await page.evaluate(() => window.__vantaStudio.debug().state.chord.has("worlds"))));
    await page.keyboard.press("Escape");
    console.log("ok · sound consent, pitch, overlay isolation and daylight");

    const map = button("Map");
    await map.click();
    const plan = page.getByRole("dialog", { name: "Choose a room" });
    await plan.waitFor();
    await page.keyboard.press("Escape");
    await plan.waitFor({ state: "hidden" });
    assert.ok(await map.evaluate(el => el === document.activeElement));
    await page.keyboard.press("v");
    assert.equal(await camera.getAttribute("aria-pressed"), "false");
    await avatarVisible(true);
    await camera.tap();
    assert.equal(await camera.getAttribute("aria-pressed"), "true");
    await avatarVisible(false);
    await page.keyboard.press("m");
    await plan.getByRole("button", { name: "Window seat" }).tap();
    await page.waitForFunction(() => window.__vantaStudio.mode === "focus");
    assert.ok(await button("Stand up").evaluate(el => el === document.activeElement));
    assert.equal(await page.evaluate(() => window.__vantaStudio.debug().camera.position.y), 1.18);
    assert.equal(await map.count(), 0);
    assert.ok(await button("Sound off").isVisible());
    await night.tap();
    await page.waitForFunction(() => window.__vantaStudio.debug().night === 1);
    await button("Stand up").tap();
    await page.waitForFunction(() => window.__vantaStudio.mode === "walk");
    assert.equal(await page.evaluate(() => window.__vantaStudio.getPose().zone), "archive");
    await map.tap();
    await plan.getByRole("button", { name: "Window seat" }).tap();
    await page.waitForFunction(() => window.__vantaStudio.mode === "focus");
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => window.__vantaStudio.mode === "walk");
    assert.equal(await night.getAttribute("aria-pressed"), "true");
    await night.tap();
    console.log("ok · window seat, light, sound preference, touch and Escape");
    await map.tap();
    await plan.getByRole("button", { name: /Event Horizon Archive/ }).tap();
    await page.waitForFunction(() => window.__vantaStudio.getPose().zone === "archive");
    await map.tap();
    await plan.getByRole("button", { name: /The Hall/ }).tap();
    await keys.waitFor();
    console.log("ok · map, focus return, Archive arrival and both camera controls");
    for (const [width, height] of [[320, 700], [768, 1024], [1152, 686]]) {
      await page.setViewportSize({ width, height });
      for (const el of [night, keys, button("Help")]) {
        const box = await el.boundingBox();
        assert.ok(box && box.x >= 0 && box.x + box.width <= width + 1 && box.y + box.height <= height + 1,
          width + "px " + JSON.stringify(box));
      }
    }
    await page.evaluate(() => window.__vantaStudio.goto("writing"));
    await keys.waitFor({ state: "hidden" });
    await page.keyboard.press("4");
    assert.ok(!(await page.evaluate(() => window.__vantaStudio.debug().state.chord.has("worlds"))));
    assert.deepEqual(errors, []);
    console.log("ok · narrow phone, tablet and desktop bounds, room isolation, no page or shader errors");
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
