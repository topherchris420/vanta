const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { BoxGeometry } = require("three");
const { mergeGeometries } = require("three/examples/jsm/utils/BufferGeometryUtils.js");

const cabins = require("../lib/titanic/cabins");

const { CABIN, paneUvs, roomHit, tracedShare, windowState } = cabins;

test("window states follow their shares", () => {
  const counts = { dark: 0, drawn: 0, parted: 0, open: 0 };
  const n = 10000;
  for (let i = 0; i < n; i += 1) counts[windowState((i + 0.5) / n)] += 1;
  for (const [state, share] of Object.entries(CABIN.shares)) {
    assert.ok(Math.abs(counts[state] / n - share) <= 0.01, `${state}: ${counts[state] / n} vs ${share}`);
  }
  const total = Object.values(CABIN.shares).reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(total - 1) < 1e-9);
});

test("roomHit finds the face a ray from the glass meets", () => {
  const { width, height, depth, sill } = CABIN.room;
  const room = { lo: [-width / 2, -sill, 0], hi: [width / 2, height - sill, depth] };
  const straight = roomHit([0, 0.5, 0], [0, 0, 1], room);
  assert.equal(straight.face, "back");
  assert.ok(Math.abs(straight.t - depth) < 1e-9);
  const down = roomHit([0, 0.5, 0], [0, -Math.SQRT1_2, Math.SQRT1_2], room);
  assert.equal(down.face, "floor");
  const left = roomHit([0, 0.5, 0], [-0.9, 0, 0.1], room);
  assert.equal(left.face, "left");
  const up = roomHit([0, 0.5, 0], [0, 0.8, 0.2], room);
  assert.equal(up.face, "ceiling");
});

test("paneUvs: each pane its own seed, uvs from its own corner, and its wall's axis", () => {
  const a = new BoxGeometry(0.69, 0.97, 0.04).translate(2.0, 1.5, -100);
  const b = new BoxGeometry(0.69, 0.97, 0.04).translate(5.0, 1.5, -100);
  const side = new BoxGeometry(0.03, 1.25, 0.92).translate(9.0, 1.6, -90);
  const sky = new BoxGeometry(0.52, 0.15, 0.68).translate(12.0, 4.0, -80);
  const geometry = mergeGeometries([a, b, side, sky].map((g) => g.toNonIndexed()));
  const { uv, color } = paneUvs(geometry);
  const count = geometry.attributes.position.count;
  const per = count / 4;
  const range = (from, to, k) => {
    let lo = Infinity, hi = -Infinity;
    for (let v = from; v < to; v += 1) { lo = Math.min(lo, uv[v * 2 + k]); hi = Math.max(hi, uv[v * 2 + k]); }
    return [lo, hi];
  };
  for (const pane of [0, 1]) {
    const [u0, u1] = range(pane * per, (pane + 1) * per, 0);
    const [v0, v1] = range(pane * per, (pane + 1) * per, 1);
    assert.ok(Math.abs(u0) < 1e-6 && Math.abs(u1 - 0.69) < 1e-5, `pane ${pane} u ${u0}..${u1}`);
    assert.ok(Math.abs(v0) < 1e-6 && Math.abs(v1 - 0.97) < 1e-5, `pane ${pane} v ${v0}..${v1}`);
    assert.ok(Math.abs(color[pane * per * 4 + 1] - 0.69 / 4) < 1e-6);
    assert.ok(Math.abs(color[pane * per * 4 + 2] - 0.97 / 4) < 1e-6);
    // Wide along x.
    assert.equal(color[pane * per * 4 + 3], 1);
  }
  assert.notEqual(color[0], color[per * 4]);
  // The whole of a pane shares its seed.
  for (let v = 0; v < per; v += 1) assert.equal(color[v * 4], color[0]);
  // A pane in a wall running along z.
  const [su0, su1] = range(2 * per, 3 * per, 0);
  assert.ok(Math.abs(su0) < 1e-6 && Math.abs(su1 - 0.92) < 1e-5);
  assert.equal(color[2 * per * 4 + 3], 0.5);
  // A skylight: no room under it.
  assert.equal(color[3 * per * 4 + 3], 0);
});

test("paneUvs: the sashes of one window share its seed and its room", () => {
  // Upper and lower sash, 5 cm apart: one window 0.69 wide, 1.99 tall.
  const lower = new BoxGeometry(0.69, 0.97, 0.04).translate(2.0, 1.5, -100);
  const upper = new BoxGeometry(0.69, 0.97, 0.04).translate(2.0, 2.52, -100);
  // Left and right panes of another window, 4 cm apart.
  const left = new BoxGeometry(0.4, 1.0, 0.04).translate(6.0, 1.5, -100);
  const right = new BoxGeometry(0.4, 1.0, 0.04).translate(6.44, 1.5, -100);
  const geometry = mergeGeometries([lower, upper, left, right].map((g) => g.toNonIndexed()));
  const { uv, color } = paneUvs(geometry);
  const per = geometry.attributes.position.count / 4;
  assert.equal(color[0], color[per * 4]);
  assert.equal(color[2 * per * 4], color[3 * per * 4]);
  assert.notEqual(color[0], color[2 * per * 4]);
  // One room: uvs from the window's corner, its whole size in the colour.
  let top = 0;
  for (let v = per; v < 2 * per; v += 1) top = Math.max(top, uv[v * 2 + 1]);
  assert.ok(Math.abs(top - 1.99) < 1e-5, `${top}`);
  assert.ok(Math.abs(color[2] - 1.99 / 4) < 1e-6);
  let rightU = Infinity;
  for (let v = 3 * per; v < 4 * per; v += 1) rightU = Math.min(rightU, uv[v * 2]);
  assert.ok(Math.abs(rightU - 0.44) < 1e-5, `${rightU}`);
  assert.ok(Math.abs(color[2 * per * 4 + 1] - 0.84 / 4) < 1e-6);
});

test("tracedShare: what the windows give off on average", () => {
  const share = tracedShare();
  assert.ok(share > 0.3 && share < 0.6, `${share}`);
  const expected = Object.entries(CABIN.shares).reduce((sum, [state, s]) => sum + s * CABIN.levels[state], 0);
  assert.ok(Math.abs(share - expected) < 1e-12);
});

test("interior shader is wired", () => {
  const { code } = require("../lib/obscura/shaders/gbuffer");
  assert.match(code, /interiorRoom\(/);
  const resources = fs.readFileSync(require.resolve("../lib/obscura/resources.js"), "utf8");
  assert.match(resources, /data\[o \+ 42\] = material\.userData\?\.interior \? 1 : 0/);
  const gi = fs.readFileSync(require.resolve("../lib/obscura/passes/gi.js"), "utf8");
  assert.match(gi, /tracedShare/);
  const ship = fs.readFileSync(require.resolve("../lib/titanic/ship.js"), "utf8");
  assert.match(ship, /paneUvs\(/);
});

test("interior shader: the room's lamp at the open level, parted curtains open on the middle half", () => {
  const { INTERIOR, INTERIOR_WGSL } = require("../lib/obscura/shaders/interior");
  // A port of the room's light, averaged from the deck, gives off what
  // CABIN.levels.open says against drawn curtains at this level
  // (calibrated in node: 0.89 of drawn at 0.5, 1.56 at 1).
  assert.equal(INTERIOR.lamp.light, 0.5);
  assert.match(INTERIOR_WGSL, /const LAMP_LIGHT = 0\.5;/);
  assert.match(INTERIOR_WGSL, /brightness \* LAMP_LIGHT \* \(roomLamp\(/);
  assert.equal(INTERIOR.parted, 0.25);
  assert.match(INTERIOR_WGSL, /smoothstep\(width \* PARTED - 0\.03, width \* PARTED \+ 0\.03, abs\(o\.x\)\)/);
});

test("G-buffer: only window materials compile the room, by a pipeline constant", async () => {
  const { code } = require("../lib/obscura/shaders/gbuffer");
  assert.match(code, /override INTERIOR: bool = false;/);
  assert.match(code, /if \(INTERIOR && m\.surface\.z > 0\.5 && in\.color\.a > 0\.2\)/);
  const { GBufferPass } = await import("../lib/obscura/passes/gbuffer.js");
  const device = { createPipelineLayout: () => ({}), createRenderPipeline: (descriptor) => ({ descriptor }) };
  const pass = new GBufferPass(device, {}, {}, {});
  const plain = { skinned: false, cull: "back", frontFace: "ccw", material: { userData: {} } };
  const window = { ...plain, material: { userData: { interior: true } } };
  assert.deepEqual(pass.pipeline(plain).descriptor.fragment.constants, { INTERIOR: 0 });
  assert.deepEqual(pass.pipeline(window).descriptor.fragment.constants, { INTERIOR: 1 });
  assert.notEqual(pass.pipeline(plain), pass.pipeline(window));
  assert.equal(pass.pipeline(window), pass.pipeline({ ...window }));
});
