const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { FloatType, HalfFloatType } = require("three");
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

async function fixture(t, {
  embedded = false, failAt = Infinity, backend, missing, detail = ARCHIVE_DETAIL.full,
} = {}) {
  const stats = { draws: 0, releases: 0, ticks: 0, mips: [] };
  const context = {
    init() {}, setRestorationOfStatesFlag() {}, setCameraMatrix() {}, setProjectionMatrix() {},
    loadEffect(data, scale, ready) { ready(); return {}; },
    play() { return { setRandomSeed() {}, setRotation() {} }; },
    update(ticks) { stats.ticks += ticks; },
    draw() { if (++stats.draws === failAt) throw new Error("simulated draw failure"); },
    stopAll() { stats.releases++; },
  };
  const previous = {};
  let target = previous;
  const renderer = {
    capabilities: { isWebGL2: true, getMaxAnisotropy: () => 4 },
    extensions: { has: name => name !== missing },
    getContext: () => ({
      getExtension: () => backend ? { UNMASKED_RENDERER_WEBGL: 1 } : null,
      getParameter: () => {
        if (backend instanceof Error) throw backend;
        return backend;
      },
    }),
    resetState() {}, getClearAlpha() { return 1; },
    getClearColor() {}, setClearColor() {}, clear() {},
    render() { stats.mips.push(target.texture.generateMipmaps); },
    autoClear: true, getRenderTarget: () => target, setRenderTarget(value) {
      if (!stats.mips.length) stats.mips.push(value.texture.generateMipmaps);
      target = value;
    },
  };
  const createArchive = loadArchive(context);
  const archive = createArchive({ detail, model: models[0], embedded });
  t.after(() => archive.dispose());
  let uniforms;
  archive.scene.traverse(obj => {
    if (obj.material?.name === "BlackHole") uniforms = obj.material.uniforms;
  });
  assert.equal(await archive.ignite(renderer), true);
  return { archive, stats, renderer, previous, uniforms };
}

test("gas draws once after settling, reuses a paused texture and recovers from a failed draw", async t => {
  const { archive, stats, renderer, previous, uniforms } = await fixture(t, { failAt: 4 });
  archive.settle(2);
  assert.equal(stats.draws, 0);
  archive.develop();
  assert.equal(stats.draws, 1);
  assert.deepEqual(stats.mips, [false, true], "mipmaps only after drawing the particle field");
  assert.equal(uniforms.uGasReady.value, 1);
  assert.ok(uniforms.uGas.value);
  archive.ingestPulse();
  const frame = dt => { archive.update(dt); archive.develop(); };
  frame(0);
  frame(0);
  assert.equal(stats.draws, 2, "a flare invalidates the texture even with the clock paused");
  frame(0);
  frame(0);
  assert.equal(stats.draws, 2, "a paused flare reuses the texture");
  frame(0.02);
  assert.equal(uniforms.uGasAge.value, 0.02);
  frame(0.02);
  assert.equal(stats.draws, 3);
  assert.equal(uniforms.uGasAge.value, 0);
  const warn = t.mock.method(console, "warn", () => {});
  frame(0.02);
  frame(0.02);
  frame(1);
  assert.equal(warn.mock.callCount(), 1);
  assert.equal(stats.draws, 4);
  assert.equal(stats.releases, 1);
  assert.equal(renderer.getRenderTarget(), previous);
  assert.equal(renderer.autoClear, true);
  assert.equal(uniforms.uGas.value, null);
  assert.equal(uniforms.uGasReady.value, 0);
});

test("a hidden studio disk keeps simulating and draws once on re-entry, even at the edge", async t => {
  const { archive, stats, uniforms } = await fixture(t, { embedded: true });
  const { camera, root } = archive;
  camera.position.set(0, 0, 10);
  camera.lookAt(0, 0, 20);
  root.scale.setScalar(0.3);
  const frame = dt => { archive.update(dt, camera); archive.develop(camera); };
  const initial = stats.ticks;
  archive.ingestPulse();
  for (let i = 0; i < 10; i++) frame(1 / 60);
  assert.equal(stats.ticks - initial, 10);
  assert.equal(stats.draws, 0);
  assert.equal(uniforms.uGas.value, null);

  // Half-width at z=0 is 3.25. The centre is outside but the sphere
  // still extends into the picture, so a centre-only test would fail.
  camera.lookAt(0, 0, 0);
  root.position.x = 4;
  frame(0);
  assert.equal(stats.draws, 1);
  assert.equal(uniforms.uGasAge.value, 0);
  assert.ok(uniforms.uGas.value);
  root.position.x = 10;
  frame(0.02);
  frame(0.02);
  assert.equal(stats.draws, 1);
  root.position.x = 0;
  frame(0);
  assert.equal(stats.draws, 2);
  assert.equal(uniforms.uGasAge.value, 0);
  frame(0);
  assert.equal(stats.draws, 2);
  // Callers without a single authoritative view (Ultra) never cull.
  camera.lookAt(0, 0, 20);
  archive.update(0.25, camera);
  archive.develop();
  assert.equal(stats.draws, 3);
});

test("a missed flare draw survives the end of the flare and a paused return", async t => {
  const { archive, stats, uniforms } = await fixture(t, { embedded: true });
  const { camera } = archive;
  camera.position.set(0, 0, 10);
  const frame = dt => { archive.update(dt, camera); archive.develop(camera); };
  camera.lookAt(0, 0, 0);
  frame(0);
  archive.ingestPulse();
  camera.lookAt(0, 0, 20);
  for (let i = 0; i < 4; i++) frame(0.85);
  assert.equal(stats.draws, 1);
  // The flare has ended but the usual six-frame interval hasn't elapsed.
  camera.lookAt(0, 0, 0);
  frame(0);
  assert.equal(stats.draws, 2);
  assert.equal(uniforms.uGasAge.value, 0);
});

test("only full SwiftShader gas with float blending and filtering uses RGBA32F", async t => {
  const backend = "ANGLE (Google, Vulkan (SwiftShader Device), SwiftShader driver)";
  for (const [options, type] of [
    [{ backend }, FloatType],
    [{}, HalfFloatType],
    [{ backend: "ANGLE (hardware)" }, HalfFloatType],
    [{ backend: new Error("renderer query blocked") }, HalfFloatType],
    [{ backend, missing: "EXT_float_blend" }, HalfFloatType],
    [{ backend, missing: "OES_texture_float_linear" }, HalfFloatType],
    [{ backend, detail: ARCHIVE_DETAIL.reduced }, HalfFloatType],
    [{ backend, detail: { ...ARCHIVE_DETAIL.full, gasTexels: 2048 } }, HalfFloatType],
  ]) {
    const { archive, uniforms } = await fixture(t, options);
    archive.develop();
    assert.equal(uniforms.uGas.value.type, type);
    assert.equal(uniforms.uGas.value.anisotropy, 4);
    assert.equal(uniforms.uGas.value.generateMipmaps, true);
  }
});
