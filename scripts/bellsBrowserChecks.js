// The bells on the home page in a real browser. Run against the static build
// (`npm run build && npm start`) with Playwright installed outside the site:
// CHROMIUM_PATH=/path/to/chrome node scripts/bellsBrowserChecks.js http://localhost:3000 [out-dir]
//
// Headless Chromium runs WebGPU on SwiftShader, on the CPU, and most ways of
// starting it cannot present a WebGPU canvas. So the page lets a check turn
// presenting off and read a frame back instead (window.__bellChecks,
// window.__bells), and most pictures here are laid over the page where the
// canvas is. They are the engine's own; how long they take says nothing about
// a real GPU. One check, `present`, starts the whole browser on software Vulkan
// and looks at the canvas itself.
//
// Six checks, each with its own browser, so they can run side by side with
// BELLS_ONLY=light, =page, =room, =stills, =quiet or =present:
//   light   the furnace test: in a room where everything glows and reflects a
//           half, every surface must receive exactly pi, or light is leaking
//   page    the bells hang over their labels, sway, take a strike and a pull
//   room    in among them, a walk, a strike, and Escape back to the button
//   stills  no WebGPU: the five stills swing by the same physics
//   quiet   reduced motion: one finished picture, and nothing moves
//   present the page's own canvas shows the bells, on an ordinary screen and
//           in extended range (which this can start, but not see: a screenshot
//           stops at white)
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright-core");

const base = process.argv[2] || "http://localhost:3000";
const out = process.argv[3] || "bells-checks";
const ONLY = process.env.BELLS_ONLY || "";
const WAIT = Number(process.env.BELLS_WAIT || 240000);
fs.mkdirSync(out, { recursive: true });

const SOFTWARE = ["--enable-unsafe-webgpu", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--enable-features=Vulkan"];
const PRESENTING = [...SOFTWARE, "--headless=new", "--use-vulkan=swiftshader"];
const DESKTOP = { viewport: { width: 1440, height: 900 } };
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };

async function open({ gpu = true, present = false, bright = false, checks = {}, ...device }) {
  const given = process.env.CHROMIUM_PATH;
  const browser = await chromium.launch({
    executablePath: given || undefined,
    // Only the whole browser can present; the small headless one cannot.
    channel: present && !given ? "chromium" : undefined,
    args: present ? PRESENTING : gpu ? SOFTWARE : [],
  });
  const context = await browser.newContext(device);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (/bells/i.test(message.text())) errors.push(message.text()); });
  await page.addInitScript((given) => { window.__bellChecks = given; }, { allowSoftware: true, present, warmth: 2, ...checks });
  if (present) {
    await page.addInitScript((high) => {
      const ask = window.matchMedia.bind(window);
      window.matchMedia = (query) => (query === "(dynamic-range: high)" ? { matches: high, media: query } : ask(query));
    }, bright);
  }
  await page.goto(base);
  if (gpu) await page.waitForFunction(() => window.__bells?.live, null, { timeout: WAIT, polling: 250 });
  else await page.waitForFunction(() => window.__bells?.inspect().layout, null, { timeout: WAIT, polling: 100 });
  return { page, errors, close: () => browser.close() };
}

// Read a frame back, lay it where the canvas is, and photograph the page.
async function picture(page, name, frames = 3) {
  await page.evaluate(async (count) => {
    const { renderer, scene } = window.__bells.inspect();
    renderer.cut();
    let read;
    for (let i = 0; i < count; i += 1) read = await renderer.capture(scene, { moving: false, light: { stride: 4 } });
    const canvas = document.querySelector("canvas[class*=bells]");
    const { width, height } = canvas.getBoundingClientRect();
    const copy = document.createElement("canvas");
    [copy.width, copy.height] = [read.width, read.height];
    copy.getContext("2d").putImageData(new ImageData(read.data, read.width, read.height), 0, 0);
    const style = getComputedStyle(canvas);
    copy.id = "bells-picture";
    copy.style.cssText = `position:${style.position};inset:0 auto auto 0;width:${width}px;height:${height}px;z-index:${style.zIndex};pointer-events:none;mask-image:${style.maskImage}`;
    canvas.after(copy);
  }, frames);
  const file = path.join(out, `${name}.png`);
  await page.screenshot({ path: file });
  await page.evaluate(() => document.getElementById("bells-picture").remove());
  return file;
}

// How far each bell leans, in degrees.
const leans = (page) => page.evaluate(() => window.__bells.inspect().swing.map(({ q }) => (Math.acos(Math.min(1, -q[0][1])) * 180) / Math.PI));
const most = async (page, index, seconds) => {
  let top = 0;
  for (const end = Date.now() + seconds * 1000; Date.now() < end;) {
    top = Math.max(top, (await leans(page))[index]);
    await page.waitForTimeout(40);
  }
  return top;
};
const pressed = (page) => page.evaluate(() => Array.from(document.querySelectorAll("[data-bell]"), (node) => node.getAttribute("aria-pressed") === "true"));

const CHECKS = {
  async light() {
    const { page, errors, close } = await open({ ...DESKTOP, checks: { warmth: 1 } });
    const received = await page.evaluate(async () => {
      const { renderer, scene } = window.__bells.inspect();
      renderer.forget();
      for (let i = 0; i < 4; i += 1) await renderer.warm({ ...scene, furnace: true }, { rounds: 8, rays: 8 });
      return Array.from(await renderer.readLight(0));
    });
    const side = 26 * 24;
    const face = 28 * 28;
    const areas = [...Array(10).fill(side), ...Array(6).fill(face)];
    let at = 0;
    const means = areas.map((count) => {
      const own = received.slice(at * 3, (at + count) * 3);
      at += count;
      return own.reduce((sum, value) => sum + value, 0) / own.length / Math.PI;
    });
    console.log("light: received over pi", means.map((mean) => mean.toFixed(4)).join(" "));
    means.forEach((mean, i) => assert.ok(Math.abs(mean - 1) < 0.01, `surface ${i} receives ${mean}`));
    assert.deepEqual(errors, []);
    await close();
  },

  async page() {
    const { page, errors, close } = await open(DESKTOP);
    const { hung, middles } = await page.evaluate(() => {
      const { layout } = window.__bells.inspect();
      const nodes = Array.from(document.querySelectorAll("[data-bell]"), (node) => node.getBoundingClientRect());
      return { hung: layout.pivots.map(([x]) => x / layout.metres + window.innerWidth / 2), middles: nodes.map(({ left, width }) => left + width / 2) };
    });
    hung.forEach((x, i) => assert.ok(Math.abs(x - middles[i]) < 1, `bell ${i} hangs at ${x}, its label at ${middles[i]}`));

    const before = await leans(page);
    await page.waitForTimeout(900);
    const after = await leans(page);
    assert.ok(before.some((lean, i) => Math.abs(lean - after[i]) > 0.005), "the air moves them");
    assert.ok(Math.max(...before, ...after) < 6, `and not far: ${after}`);
    console.log("page:", await picture(page, "page"));

    const bells = page.locator("[data-bell]");
    const box = await bells.nth(4).boundingBox();
    await page.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.65);
    const swung = await most(page, 4, 1.4);
    assert.ok(swung > 3, `a strike swings it: ${swung}`);
    assert.deepEqual(await pressed(page), [false, false, false, false, true]);
    console.log(`page: a strike swung Music ${swung.toFixed(1)} degrees`, await picture(page, "strike", 2));

    // Take hold of one, pull it aside and let go: it swings, and is not struck.
    const red = await bells.nth(1).boundingBox();
    const [x, y] = [red.x + red.width / 2, red.y + red.height * 0.62];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 110, y - 6, { steps: 8 });
    await page.waitForTimeout(700);
    const pulled = (await leans(page))[1];
    await page.mouse.up();
    assert.ok(pulled > 6, `it follows the hand: ${pulled}`);
    assert.deepEqual(await pressed(page), [false, false, false, false, true]);

    // From the keyboard.
    await bells.nth(4).focus();
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("Enter");
    assert.deepEqual(await pressed(page), [false, false, false, true, false]);
    assert.deepEqual(errors, []);
    await close();
  },

  async room() {
    for (const [name, device] of [["desktop", DESKTOP], ["phone", PHONE]]) {
      const { page, errors, close } = await open(device);
      const way = page.getByRole("button", { name: "Stand among them" });
      if (name === "phone") await way.tap(); else await way.click();
      await page.waitForFunction(() => window.__bells.inside === 1, null, { timeout: 30000 });
      const cover = await page.evaluate(() => {
        const { width, height } = document.querySelector("canvas[class*=bells]").getBoundingClientRect();
        return { width, height, open: document.querySelector("dialog[open]")?.getAttribute("aria-label"), overflow: getComputedStyle(document.documentElement).overflow };
      });
      assert.deepEqual(cover, { width: device.viewport.width, height: device.viewport.height, open: "Among the bells", overflow: "hidden" });
      await page.waitForTimeout(1500);
      console.log(`room: ${name}`, await picture(page, `room-${name}`));

      const from = await page.evaluate(() => ({ ...window.__bells.inspect().you }));
      if (name === "desktop") {
        await page.keyboard.down("ArrowUp");
        await page.waitForTimeout(500);
        await page.keyboard.up("ArrowUp");
        await page.mouse.move(700, 600);
        await page.mouse.down();
        await page.mouse.move(560, 640, { steps: 6 });
        await page.mouse.up();
      } else await page.touchscreen.tap(195, 700);
      await page.waitForTimeout(500);
      const to = await page.evaluate(() => ({ ...window.__bells.inspect().you }));
      assert.ok(from.z - to.z > 0.1, `walks forward: ${from.z} to ${to.z}`);
      if (name === "desktop") assert.ok(Math.abs(to.yaw - from.yaw) > 0.05, "a drag looks round");

      await page.getByRole("dialog").getByRole("button", { name: /Worlds/ }).click();
      assert.ok(await most(page, 2, 1.2) > 3, "a strike in the room swings the bell");
      if (name === "desktop") await page.keyboard.press("Escape");
      else await page.getByRole("button", { name: "Step back" }).tap();
      await page.waitForFunction(() => window.__bells.inside === 0 && !document.querySelector("dialog[open]"), null, { timeout: 30000 });
      assert.equal(await page.evaluate(() => document.documentElement.dataset.room), undefined);
      assert.equal(await page.evaluate(() => document.activeElement.textContent), "Stand among them");
      assert.deepEqual(errors, []);
      await close();
    }
  },

  async stills() {
    const { page, errors, close } = await open({ ...DESKTOP, gpu: false });
    await page.waitForTimeout(1500);
    assert.equal(await page.evaluate(() => window.__bells.live), false);
    assert.equal(await page.getByRole("button", { name: "Stand among them" }).count(), 0);
    assert.equal(await page.getByRole("link", { name: "Scroll to tune" }).count(), 1);
    const turned = () => page.evaluate(() => Array.from(document.querySelectorAll("[data-pendant]"), (node) => {
      const { a, b } = new DOMMatrix(getComputedStyle(node).transform);
      return { lean: (Math.atan2(b, a) * 180) / Math.PI, seen: getComputedStyle(node).opacity };
    }));
    assert.ok((await turned()).every(({ seen }) => seen === "1"), "the stills are showing");
    await page.locator("[data-bell]").nth(0).click();
    let top = 0;
    for (let i = 0; i < 30; i += 1) { top = Math.max(top, Math.abs((await turned())[0].lean)); await page.waitForTimeout(40); }
    assert.ok(top > 1, `the still swings: ${top}`);
    await page.screenshot({ path: path.join(out, "stills.png") });
    // Saying why it fell back is expected; anything else is not.
    assert.deepEqual(errors.filter((text) => !/shown as stills/.test(text)), []);
    console.log(`stills: a strike swung Writing ${top.toFixed(1)} degrees`);
    await close();
  },

  async quiet() {
    const { page, errors, close } = await open({ ...DESKTOP, viewport: { width: 900, height: 700 }, reducedMotion: "reduce" });
    const before = await leans(page);
    await page.locator("[data-bell]").nth(2).click();
    await page.waitForTimeout(800);
    assert.deepEqual(await leans(page), before);
    assert.deepEqual(before.map((lean) => Math.round(lean * 1000)), [0, 0, 0, 0, 0]);
    assert.deepEqual(await pressed(page), [false, false, true, false, false]);
    console.log("quiet: a strike lights the bell and moves nothing", await picture(page, "quiet", 2));
    assert.deepEqual(errors, []);
    await close();
  },

  async present() {
    const shoot = async (bright) => {
      const { page, errors, close } = await open({ viewport: { width: 900, height: 700 }, present: true, bright });
      await page.waitForTimeout(2000);
      assert.equal(await page.evaluate(() => window.__bells.inspect().renderer.bright), bright);
      // The colour of the page at the middle of each bell, with the canvas and
      // without. The sand and the stills stay out of both.
      await page.addStyleTag({ content: "canvas:not([class*=bells]), [data-pendant] { visibility: hidden !important; }" });
      const at = await page.evaluate(() => Array.from(document.querySelectorAll("[data-still]"), (node) => {
        const box = node.getBoundingClientRect();
        return [Math.round(box.x + box.width / 2), Math.round(box.y + box.height * 0.45)];
      }));
      const name = bright ? "present-hdr" : "present";
      const shown = await page.screenshot({ path: path.join(out, `${name}.png`) });
      await page.addStyleTag({ content: "canvas { visibility: hidden !important; }" });
      const bare = await page.screenshot();
      assert.deepEqual(errors, []);
      await close();
      return { name, at, shots: [shown, bare].map((shot) => shot.toString("base64")) };
    };
    const taken = await Promise.all([shoot(false), shoot(true)]);
    // Read them somewhere quiet: the bells keep a software GPU busy.
    const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
    const page = await browser.newPage();
    for (const { name, at, shots } of taken) {
      const [shown, bare] = await page.evaluate(([files, places]) => Promise.all(files.map(async (data) => {
        const image = new Image();
        image.src = `data:image/png;base64,${data}`;
        await image.decode();
        const copy = document.createElement("canvas");
        [copy.width, copy.height] = [image.width, image.height];
        const pen = copy.getContext("2d");
        pen.drawImage(image, 0, 0);
        return places.map(([x, y]) => Array.from(pen.getImageData(x, y, 1, 1).data.slice(0, 3)));
      })), [shots, at]);
      assert.equal(shown.length, 5);
      shown.forEach((colour, i) => {
        const gain = Math.max(...colour) - Math.max(...bare[i]);
        assert.ok(gain > 60, `${name}: bell ${i} is ${colour} with the canvas and ${bare[i]} without`);
      });
      console.log(`${name}: the canvas shows`, shown.map((colour) => colour.join(",")).join("  "));
    }
    await browser.close();
  },
};

(async () => {
  const names = Object.keys(CHECKS).filter((name) => !ONLY || name === ONLY);
  assert.ok(names.length, `There is no check called ${ONLY}.`);
  for (const name of names) {
    const began = Date.now();
    await CHECKS[name]();
    console.log(`ok ${name} (${Math.round((Date.now() - began) / 1000)} s)`);
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
