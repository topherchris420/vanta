// Run from the repository root with optional esbuild and playwright on NODE_PATH.
// Fixed drawing buffer, deterministic camera and simulation clock. No governor.
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { buildSync } = require("esbuild");
const { chromium } = require("playwright");
const site = "http://archive.test/";
const bundle = root => buildSync({
  stdin: { resolveDir: root, contents: `
    import { WebGLRenderer, FloatType } from 'three';
    import { createEventHorizonArchive } from './lib/eventHorizonArchive';
    import { createExposure } from './lib/blackHole/exposure';
    import { createGas } from './lib/blackHole/gas';
    import models from './lib/displayPedestalModels.json';
    import signal from './lib/signalExperience';
    window.modules = { WebGLRenderer, FloatType, createEventHorizonArchive, createExposure, createGas,
      model: models[0], tiers: signal.ARCHIVE_DETAIL };
  ` }, bundle: true, write: false,
}).outputFiles[0].text;

async function* profile({ width, height, samples, mode, halfGas }) {
  const { WebGLRenderer, createEventHorizonArchive, createExposure, createGas, model, tiers } = window.modules;
  const detail = mode === "light" ? tiers.reduced : tiers.full;
  const renderer = new WebGLRenderer({ alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(width, height);
  const gl = renderer.getContext();
  const debug = gl.getExtension("WEBGL_debug_renderer_info");
  const device = debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  // Exercise the normal half-float fallback even on SwiftShader.
  if (halfGas) {
    const has = renderer.extensions.has.bind(renderer.extensions);
    renderer.extensions.has = name => name !== "EXT_float_blend" && has(name);
  }
  const pixel = new Uint8Array(4);
  // Include completion rather than measuring command submission. This adds a
  // readback cost, so compare like runs only, never infer display FPS.
  const sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
  const timings = {};
  const counts = {};
  // The Effekseer target is the only mipmapped target during develop().
  // Count real WebGL calls, excluding loading the source texture.
  let pyramids = 0;
  const generate = gl.generateMipmap;
  gl.generateMipmap = function (...args) {
    pyramids++;
    return generate.apply(this, args);
  };
  // Compare raw RGBA, including additive starlight at zero alpha, which
  // canvas PNG export may lose. Read outside the measured sections.
  const frames = {};
  const capture = name => {
    const bytes = new Uint8Array(width * height * 4);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
    let data = "";
    for (let i = 0; i < bytes.length; i += 8192) {
      data += String.fromCharCode(...bytes.subarray(i, i + 8192));
    }
    frames[name] = btoa(data);
  };
  const measure = function* (name, run) {
    for (let i = 0; i < 4 + samples; i++) {
      yield name; // Hand off to the other checkout outside the timed section.
      const start = performance.now();
      run();
      sync();
      if (i >= 4) (timings[name] ??= []).push(performance.now() - start);
    }
  };
  if (mode === "gas") {
    const start = performance.now();
    const gas = await createGas({ renderer, size: detail.gasTexels });
    sync();
    timings.loadAndWarm = [performance.now() - start];
    counts.gasType = gas.texture.type === window.modules.FloatType ? "RGBA32F" : "RGBA16F";
    pyramids = 0;
    const first = performance.now();
    gas.draw();
    sync();
    timings.firstDraw = [performance.now() - first];
    counts.firstDraw = pyramids;
    yield* measure("stepAndDraw", () => { gas.step(1 / 60); gas.draw(); });
    // Average a batch of simulation-only ticks to avoid timer quantization.
    const batch = performance.now();
    for (let i = 0; i < 120; i++) gas.step(1 / 60);
    timings.stepOnly = [(performance.now() - batch) / 120];
    gas.dispose();
  } else if (mode === "sweep") {
    // Extra pictures for equivalence checks, outside all timing loops.
    // Pass through the plane and both ends of the grazing transition.
    const archive = createEventHorizonArchive({ detail, model, embedded: true });
    const { camera, scene } = archive;
    archive.resize(width, height);
    if (!await archive.ignite(renderer)) throw Error("Missing gas");
    archive.settle(2);
    archive.ingestPulse();
    for (const [y, z] of [[-0.56, 10], [-0.54, 10], [-0.13, 10], [0, 10], [0.11, 10], [0.3, 10], [0.04, 3]]) {
      camera.position.set(0, y, z);
      camera.lookAt(0, 0, 0);
      archive.update(1 / 60, camera);
      archive.develop(camera);
      renderer.render(scene, camera);
      capture("y" + y + "-z" + z);
    }
    archive.dispose();
  } else if (mode === "away") {
    // Look away during a flare. Both implementations receive the same
    // simulation updates, then a clock jump forces the same visible instant.
    const archive = createEventHorizonArchive({ detail, model, embedded: true });
    const { camera, scene } = archive;
    archive.resize(width, height);
    if (!await archive.ignite(renderer)) throw Error("Missing gas");
    camera.position.set(0, -0.3, 10);
    camera.lookAt(0, 0, 20);
    archive.update(2, camera);
    archive.ingestPulse();
    pyramids = 0;
    yield* measure("develop", () => {
      archive.update(1 / 60, camera);
      archive.develop(camera);
    });
    counts.hidden = pyramids;
    camera.lookAt(0, 0, 0);
    archive.update(1.1, camera);
    archive.develop(camera);
    counts.returned = pyramids - counts.hidden;
    renderer.render(scene, camera);
    capture("returned");
    archive.dispose();
  } else {
    const embedded = mode === "studio" || mode === "light";
    const archive = createEventHorizonArchive({ detail, model, embedded });
    const exposure = embedded ? null : createExposure();
    exposure?.setSize(width, height);
    archive.setLinearOutput(!embedded);
    archive.resize(width, height);
    const { scene, camera } = archive;
    if (mode !== "noise" && !await archive.ignite(renderer)) throw Error("Missing gas");
    archive.settle(2);
    archive.develop(embedded ? camera : null);
    let hole;
    scene.traverse(obj => { if (obj.material?.name === "BlackHole") hole = obj; });
    const render = () => exposure ? exposure.render(renderer, scene, camera) : renderer.render(scene, camera);
    const tick = () => {
      if (embedded) {
        camera.position.set(0, mode === "light" ? 2 : 0.08, 10);
        camera.lookAt(0, 0, 0);
      }
      archive.update(1 / 60, embedded ? camera : null);
      archive.develop(embedded ? camera : null);
    };
    tick();
    if (mode === "flare") archive.ingestPulse();
    // Isolate the hole, with the same camera and a frozen gas texture.
    hole.layers.set(1);
    camera.layers.set(1);
    archive.setLinearOutput(false);
    yield* measure("hole", () => renderer.render(scene, camera));
    capture("hole");
    archive.setLinearOutput(!embedded);
    hole.layers.set(0);
    camera.layers.set(0);
    yield* measure("archive", () => { tick(); render(); });
    capture("archive");
    exposure?.dispose();
    archive.dispose();
  }
  if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR || window.audioCount) throw Error("GL or sound check failed");
  const image = renderer.domElement.toDataURL();
  gl.generateMipmap = generate;
  renderer.dispose();
  return { device, mode, width, height, timings, counts, image, frames };
}

async function prepare(browser, { root, code }, options) {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", msg => { if (msg.type() === "error") errors.push(msg.text()); });
  await page.route("**/*", route => {
    const url = route.request().url();
    if (url === site) return route.fulfill({ contentType: "text/html", body: "<!doctype html><title>Profile</title>" });
    if (!url.startsWith(site + "effekseer/")) return route.abort();
    return route.fulfill({ path: path.join(root, "public/effekseer", path.basename(url)) });
  });
  await page.addInitScript(() => {
    let seed = 1912;
    Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    window.audioCount = 0;
    window.AudioContext = class extends AudioContext {
      constructor(...args) { super(...args); window.audioCount++; }
    };
  });
  await page.goto(site);
  await page.addScriptTag({ content: code + "\n" + profile.toString() });
  await page.evaluate(args => { window.samples = profile(args); }, options);
  return { page, errors };
}

function record(browser, baseline, revision, samples, { image, frames, ...result }) {
  const { mode } = result;
  const capture = process.env.CAPTURE && path.join(process.env.CAPTURE, revision ?? "");
  if (capture) fs.mkdirSync(capture, { recursive: true });
  if (capture && mode !== "gas") {
    fs.writeFileSync(path.join(capture, mode + ".png"), Buffer.from(image.split(",")[1], "base64"));
  }
  const hashes = {};
  for (const [name, data] of Object.entries(frames)) {
    const bytes = Buffer.from(data, "base64");
    if (!bytes.some(value => value !== 0)) throw Error("Empty " + name);
    if (capture) {
      fs.writeFileSync(path.join(capture, mode + "-" + name + ".rgba"), bytes);
    }
    hashes[name] = createHash("sha256").update(bytes).digest("hex");
  }
  console.log(JSON.stringify({ revision, browser: browser.version(), ...result, hashes }));
  if (baseline && revision !== "before" && mode !== "gas") {
    const prior = baseline.find(entry => entry.mode === mode);
    assert.ok(prior, "Missing baseline for " + mode);
    assert.equal(prior.browser, browser.version());
    assert.equal(prior.device, result.device);
    assert.equal(prior.width, result.width);
    assert.equal(prior.height, result.height);
    if (mode !== "sweep") assert.equal((prior.timings.archive ?? prior.timings.develop).length, samples);
    assert.deepEqual(hashes, prior.hashes, mode + " pixels changed");
  }
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  try {
    const baseline = process.env.BASELINE
      ? fs.readFileSync(process.env.BASELINE, "utf8").trim().split("\n").map(line => JSON.parse(line))
      : null;
    const entries = process.env.PAIR_WITH
      ? [{ root: path.resolve(process.env.PAIR_WITH), revision: "before" }, { root: process.cwd(), revision: "after" }]
      : [{ root: process.cwd() }];
    for (const entry of entries) entry.code = bundle(entry.root);
    const modes = ["gas", "home", "noise", "flare", "studio", "light", "away"];
    const samples = Number(process.env.SAMPLES || 16);
    if (!Number.isInteger(samples) || samples < 1) throw Error("Invalid sample count");
    for (const mode of process.argv.length > 2 ? process.argv.slice(2) : modes) {
      if (!modes.includes(mode) && mode !== "sweep") throw Error("Unknown scene");
      const runs = [];
      for (const entry of entries) {
        const run = await prepare(browser, entry, {
          mode, width: 640, height: 480, samples, halfGas: process.env.HALF_GAS === "1",
        });
        runs.push({ revision: entry.revision, ...run });
      }
      // With two checkouts, run A then B for one sample, B then A for
      // the next. Never overlap GPU work. Each page has its own clock.
      for (let i = 0; ; i++) {
        for (const run of i % 2 ? [...runs].reverse() : runs) {
          run.result = await run.page.evaluate(() => window.samples.next());
          if (run.errors.length) throw Error(run.errors.join("\n"));
        }
        if (runs.every(run => run.result.done)) break;
        assert.ok(runs.every(run => !run.result.done && run.result.value === runs[0].result.value));
      }
      for (const { page, revision, result } of runs) {
        record(browser, baseline, revision, samples, result.value);
        await page.close();
      }
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
