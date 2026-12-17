// Capture the production scene, once per probe per lighting state.
// CHROMIUM_PATH=/usr/bin/chromium node scripts/bakeStudioReflections.cjs http://localhost:3000
const { chromium } = require("playwright-core");
const { DataUtils } = require("three");
const sharp = require("sharp");
const path = require("node:path");
const studio = path.join(__dirname, "../public/materials/studio");
const { PROBES } = require("../lib/studio/reflectionProbes");

const side = 128;
const width = side * 3, height = side * 4;
const atlas = Buffer.alloc(4 * width * 4 * height * 3);
const base = process.argv[2] || "http://localhost:3000";

async function bake() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 400, height: 270 }, reducedMotion: "reduce" });
    page.setDefaultTimeout(300000);
    page.on("pageerror", error => console.error(error));
    page.on("console", message => { if (message.type() === "error") console.error(message.text()); });
    // A static export can still be serving the previous bake. Intercept
    // only our newly computed maps so the capture always sees this run.
    await page.route("**/materials/studio/*", route => {
      const name = path.basename(new URL(route.request().url()).pathname);
      if (/^(?:transport\.bin|(?:surface|floor)-(?:light-day|light-lamp|visibility)\.webp)$/.test(name)) {
        return route.fulfill({ path: path.join(studio, name) });
      }
      return route.continue();
    });
    await page.goto(new URL("/studio?inspect", base).href, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => {
      const d = window.__vantaStudio?.debug();
      return d?.probe && d.gi.updates && d.surfaceLight && d.scene.getObjectByName("Chrisw");
    });
    await page.evaluate(() => {
      const { scene } = window.__vantaStudio.debug();
      scene.traverse(o => {
        if (o.isSprite || o.isPoints || o.userData.noProbe) o.visible = false;
      });
    });

    for (const night of [0, 1]) {
      await page.evaluate(n => window.__vantaStudio.setNight(Boolean(n)), night);
      await page.waitForFunction(n => window.__vantaStudio.debug().night === n, night);
      for (const probe of PROBES) {
        const raw = await page.evaluate(({ position, side }) => {
          const { scene, renderer, pmrem, reflectionUniforms } = window.__vantaStudio.debug();
          // No probe may see itself in the previous export.
          scene.environmentIntensity = 0.2;
          reflectionUniforms.uRoomProbesOn.value = 0;
          const at = scene.position.clone().fromArray(position);
          const target = pmrem.fromScene(scene, 0.03, 0.1, 140, { position: at, size: side });
          const pixels = new Uint16Array(target.width * target.height * 4);
          renderer.readRenderTargetPixels(target, 0, 0, target.width, target.height, pixels);
          target.dispose();
          const bytes = new Uint8Array(pixels.buffer);
          let str = "";
          for (let i = 0; i < bytes.length; i += 16384) str += String.fromCharCode(...bytes.subarray(i, i+16384));
          return btoa(str);
        }, { position: probe.position, side });
        const data = Buffer.from(raw, "base64");
        if (data.length !== width * height * 8) throw Error("Unexpected PMREM size");
        let peak = 0;
        for (let y = 0; y < height; y++) {
          let dest = 3 * (width * (probe.index % 4) + (height * (Math.floor(probe.index/4) + night*2) + y) * 4 * width);
          for (let x = 0; x < width; x++) for (let c = 0; c < 3; c++) {
            const linear = Math.max(0, DataUtils.fromHalfFloat(data.readUInt16LE((y*width+x)*8+c*2)));
            peak = Math.max(peak, linear);
            atlas[dest++] = Math.min(255, Math.round(255 * Math.log2(1 + 64 * linear) / 12));
          }
        }
        if (!Number.isFinite(peak) || peak <= 0) throw Error("Empty or invalid probe");
        console.log(night ? "Night" : "Day", probe.id, "peak", peak);
      }
    }
    await sharp(atlas, { raw: { width: 4*width, height: 4*height, channels: 3 } })
      .webp({ lossless: true }).toFile(path.join(studio, "room-reflections.webp"));
  } finally {
    await browser.close();
  }
}
bake().catch(error => { console.error(error); process.exitCode = 1; });
