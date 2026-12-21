const test = require("node:test");
const assert = require("node:assert/strict");
const { MAX_STRIDE, QUICK_MS, SLOW_MS, WINDOW, createPace, exposedCell, exposurePoint, lensShear, quasi4 } = require("../lib/obscura/filmPlan");
const { TOLERANCE, lightChanged } = require("../lib/obscura/lightChange");
const { IDENTITY, adaptationDegree, balanceMatrix, balanceStep, meteredLight } = require("../lib/obscura/whiteBalance");
const { LAYER_LEVELS, LAYER_SIZE, layerMips } = require("../lib/obscura/layers");
const { FLAG_GLOW_LAYER, NO_LAYER, RECORD_WORDS, SURFACE_WORDS, packTriangles, reorderTriangles, toHalf } = require("../lib/obscura/triangles");

const near = (a, b, tolerance, message) => assert.ok(Math.abs(a - b) <= tolerance, `${message ?? "near"}: ${a} against ${b}`);
const apply = (m, v) => m.map((row) => row.reduce((sum, value, i) => sum + value * v[i], 0));
const luminance = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

test("the long exposure reaches every pixel of a cell before it repeats one", () => {
  for (let stride = 1; stride <= MAX_STRIDE; stride += 1) {
    const cells = new Set(Array.from({ length: stride * stride }, (_, frame) => exposedCell(frame + 13, stride)));
    assert.equal(cells.size, stride * stride, `stride ${stride}`);
  }
});

test("its pace exposes more while frames are quick and never returns to one that was slow", () => {
  const pace = createPace();
  const run = (ms) => { for (let i = 0; i < WINDOW; i += 1) pace.next(ms); return pace.stride; };
  assert.equal(pace.stride, MAX_STRIDE);
  assert.equal(run(QUICK_MS - 5), MAX_STRIDE - 1);
  assert.equal(run((QUICK_MS + SLOW_MS) / 2), MAX_STRIDE - 1, "between the two it holds");
  assert.equal(run(QUICK_MS - 5), MAX_STRIDE - 2);
  assert.equal(run(SLOW_MS + 10), MAX_STRIDE - 1);
  assert.equal(run(QUICK_MS - 5), MAX_STRIDE - 1, "the slow stride is not tried again");
  pace.reset();
  assert.equal(run(QUICK_MS - 5), MAX_STRIDE - 2, "until the picture starts over");
  pace.next(5000);
  assert.equal(pace.stride, MAX_STRIDE - 2, "a pause is not a slow frame");
});

test("exposure points fill the pixel and the lens evenly, at any stride", () => {
  for (const step of [1, 16]) {
    const points = Array.from({ length: 256 }, (_, i) => quasi4(i * step));
    for (let axis = 0; axis < 4; axis += 1) {
      const halves = points.filter((point) => point[axis] < 0.5).length;
      near(halves, 128, 12, `axis ${axis}, every ${step}`);
      near(points.reduce((sum, point) => sum + point[axis], 0) / 256, 0.5, 0.02, `mean of axis ${axis}`);
    }
  }
  for (let i = 0; i < 64; i += 1) {
    const { jitter, lens } = exposurePoint(i, 1920, 1080);
    assert.ok(Math.abs(jitter[0]) <= 1 / 1920 && Math.abs(jitter[1]) <= 1 / 1080, "within its own pixel");
    assert.ok(Math.hypot(...lens) <= 1, "within the lens");
  }
});

test("a lens keeps what it is focused on in place", () => {
  const projection = [1.2, 0, 0, 0, 0, 1.9];
  const focus = 3;
  const [shear] = lensShear(projection, [0.02, 0], focus);
  const offset = (z) => (projection[0] * (0.5 - 0.02)) / z - shear - (projection[0] * 0.5) / z;
  near(offset(focus), 0, 1e-12, "in focus");
  assert.ok(Math.abs(offset(1)) > 1e-3 && Math.abs(offset(30)) > 1e-3, "nearer and farther move");
});

test("a flickering lamp keeps what has accumulated; a switch does not", () => {
  assert.equal(lightChanged([100, 40], [100 * (1 + TOLERANCE / 2), 40]), false);
  assert.equal(lightChanged([100, 40], [100, 0]), true);
  assert.equal(lightChanged([0, 0], [0.04, 0]), false, "below what is seen");
  assert.equal(lightChanged([100], [100, 40]), true, "a lamp more");
  assert.equal(lightChanged(null, [100]), true, "the first reading");
});

test("white balance moves coloured light toward neutral, never all the way unless asked", () => {
  const lamp = [1.75, 0.86, 0.24];
  const spread = (c) => Math.max(...c) / Math.min(...c);
  assert.deepEqual(balanceMatrix(lamp, 0), IDENTITY);
  assert.deepEqual(balanceMatrix(null, 1), IDENTITY);
  const half = apply(balanceMatrix(lamp, 0.5), lamp);
  const full = apply(balanceMatrix(lamp, 1), lamp);
  assert.ok(spread(full) < spread(half) && spread(half) < spread(lamp));
  near(luminance(full), luminance(lamp), 1e-6, "a grey keeps its luminance");
  const white = apply(balanceMatrix([1, 1, 1], 1), [1, 1, 1]);
  white.forEach((value) => near(value, 1, 1e-3, "white light is left alone"));
  assert.ok(adaptationDegree(0) < adaptationDegree(100) && adaptationDegree(1e5) <= 1);
  assert.equal(meteredLight([0, 0, 0]), null);
  near(luminance(meteredLight([30, 20, 5])), 1, 1e-9, "unit luminance");
});

test("the balance follows the light over a moment, or at once", () => {
  assert.deepEqual(balanceStep(null, [1, 1, 1], 0.016), [1, 1, 1]);
  assert.deepEqual(balanceStep([1, 1, 1], [2, 1, 0], 0.016, true), [2, 1, 0]);
  const step = balanceStep([1, 1, 1], [2, 1, 0], 0.1);
  assert.ok(step[0] > 1 && step[0] < 1.2 && step[2] < 1 && step[2] > 0.8);
  assert.deepEqual(balanceStep([1, 1, 1], null, 1), [1, 1, 1]);
});

test("a surface's picture averages in linear light down to one texel", () => {
  // Black and white columns, one texel wide: half the light, not half the byte.
  const size = LAYER_SIZE;
  const data = new Uint8Array(size * size * 4).map((_, i) => (i % 4 === 3 || (i >> 2) % 2 ? 255 : 0));
  const mips = layerMips({ width: size, height: size, data });
  assert.equal(mips.length, LAYER_LEVELS);
  assert.deepEqual(mips.map((mip) => mip.size), Array.from({ length: LAYER_LEVELS }, (_, i) => size >> i));
  near(mips.at(-1).data[0], 188, 1, "sRGB of one half");
  const tinted = layerMips({ width: 1, height: 1, data: [255, 255, 255, 255] }, { color: [1, 0.5, 0] }).at(-1).data;
  assert.equal(tinted[0], 255);
  near(tinted[1], 188, 1);
  assert.equal(tinted[2], 0);
  const rows = { width: 1, height: 2, data: [255, 0, 0, 255, 0, 0, 255, 255] };
  assert.equal(layerMips(rows)[0].data[0], 255);
  assert.equal(layerMips(rows, { flipY: true })[0].data[0], 0, "flipY turns it over");
});

test("halves round to nearest and never overflow", () => {
  assert.equal(toHalf(0), 0);
  assert.equal(toHalf(1), 0x3c00);
  assert.equal(toHalf(-2), 0xc000);
  assert.equal(toHalf(0.5), 0x3800);
  assert.equal(toHalf(1e9), 0x7bff);
  assert.equal(toHalf(NaN), 0);
  assert.equal(toHalf(2 ** -24), 1, "the smallest one");
});

test("each triangle knows where it lies on its picture, through reordering", () => {
  const positions = [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 1, 0, 1, 0, 1, 1];
  const uvs = [5, 7, 6, 7, 5, 8, 0, 0, 1, 0, 0, 1];
  const world = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const packed = packTriangles(
    [{ positions, uvs, matrix: world, material: 0 }, { positions, matrix: world, material: 0 }],
    [{ color: [1, 1, 1], layer: 9, glowLayer: true }],
  );
  assert.equal(packed.count, 4);
  assert.equal(packed.surfaces.length, 4 * SURFACE_WORDS);
  assert.equal(packed.surfaces[3] >>> 24, 9);
  assert.deepEqual([...packed.surfaces.subarray(0, 3)], [...packed.surfaces.subarray(SURFACE_WORDS, SURFACE_WORDS + 3)], "whole repeats are dropped");
  assert.ok((packed.records[0] >>> 24) & FLAG_GLOW_LAYER);
  assert.equal(packed.surfaces[2 * SURFACE_WORDS + 3] >>> 24, NO_LAYER, "no UVs, no picture");
  assert.equal((packed.records[2 * RECORD_WORDS] >>> 24) & FLAG_GLOW_LAYER, 0);
  const turned = reorderTriangles(packed, [3, 0]);
  assert.equal(turned.surfaces[3] >>> 24, NO_LAYER);
  assert.equal(turned.surfaces[SURFACE_WORDS + 3] >>> 24, 9);
});
