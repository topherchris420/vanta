const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { createRequire } = require("node:module");
const { transformSync } = require("next/dist/build/swc");
const { ARCHIVE_DETAIL } = require("../lib/signalExperience");
const models = require("../lib/displayPedestalModels.json");

// Exercise the production modules without a DOM or graphics device. Use the
// site's compiler for ESM/JSON imports, with page globals local to this test.
function loadArchive(context) {
  const window = {
    AudioContext: class { constructor() { assert.fail("opened an audio device"); } },
    effekseer: {
      initRuntime: (_, ready) => ready(),
      createContext: () => context,
      releaseContext() {},
    },
  };
  const load = filename => {
    const { code } = transformSync(fs.readFileSync(filename, "utf8"), {
      filename, module: { type: "commonjs" },
    });
    const local = createRequire(filename);
    const exports = {};
    const resolve = name => ["./blackHole/gas", "./blackHole/hole"].includes(name)
      ? load(local.resolve(name)) : local(name);
    new Function("require", "exports", "window", "fetch", "OfflineAudioContext", code)(
      resolve, exports, window, async () => ({ ok: true, arrayBuffer: () => new ArrayBuffer(0) }), class {}
    );
    return exports;
  };
  return load(require.resolve("../lib/eventHorizonArchive")).createEventHorizonArchive;
}

test("gas draws once after settling, reuses a paused texture and recovers from a failed draw", async t => {
  let draws = 0;
  let releases = 0;
  const context = {
    init() {}, setRestorationOfStatesFlag() {}, setCameraMatrix() {}, setProjectionMatrix() {},
    loadEffect(data, scale, ready) { ready(); return {}; },
    play() { return { setRandomSeed() {}, setRotation() {} }; },
    update() {},
    draw() { if (++draws === 4) throw new Error("simulated draw failure"); },
    stopAll() { releases++; },
  };
  const previous = {};
  let target = previous;
  const renderer = {
    capabilities: { isWebGL2: true, getMaxAnisotropy: () => 4 },
    extensions: { has: () => true },
    getContext() {}, resetState() {}, getClearAlpha() { return 1; },
    getClearColor() {}, setClearColor() {}, clear() {}, render() {},
    autoClear: true, getRenderTarget: () => target, setRenderTarget(value) { target = value; },
  };
  const createArchive = loadArchive(context);
  const archive = createArchive({ detail: ARCHIVE_DETAIL.full, model: models[0] });
  t.after(() => archive.dispose());
  let uniforms;
  archive.scene.traverse(obj => {
    if (obj.material?.name === "BlackHole") uniforms = obj.material.uniforms;
  });
  assert.equal(await archive.ignite(renderer), true);
  archive.settle(2);
  assert.equal(draws, 0);
  archive.develop();
  assert.equal(draws, 1);
  assert.equal(uniforms.uGasReady.value, 1);
  assert.ok(uniforms.uGas.value);
  archive.ingestPulse();
  const frame = dt => { archive.update(dt); archive.develop(); };
  frame(0);
  frame(0);
  assert.equal(draws, 2, "a flare invalidates the texture even with the clock paused");
  frame(0);
  frame(0);
  assert.equal(draws, 2, "a paused flare reuses the texture");
  frame(0.02);
  assert.equal(uniforms.uGasAge.value, 0.02);
  frame(0.02);
  assert.equal(draws, 3);
  assert.equal(uniforms.uGasAge.value, 0);
  const warn = t.mock.method(console, "warn", () => {});
  frame(0.02);
  frame(0.02);
  frame(1);
  assert.equal(warn.mock.callCount(), 1);
  assert.equal(draws, 4);
  assert.equal(releases, 1);
  assert.equal(target, previous);
  assert.equal(renderer.autoClear, true);
  assert.equal(uniforms.uGas.value, null);
  assert.equal(uniforms.uGasReady.value, 0);
});
