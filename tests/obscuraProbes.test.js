const assert = require("node:assert/strict");
const test = require("node:test");
const probes = require("../lib/obscura/probes");

const { createProbeGrid, probeIndex, probeCoord, probePosition, octEncode, octDecode, sphericalFibonacci, probeAtlas } = probes;

test("the studio grid spans its bounds at about half a metre", () => {
  const grid = createProbeGrid({ min: [-10, 0, -9], max: [10, 4, 9], spacing: [0.5, 0.5, 0.5] });
  assert.deepEqual(grid.counts, [41, 9, 37]);
  assert.equal(grid.total, 41 * 9 * 37);
  assert.deepEqual(probePosition(grid, [0, 0, 0]), [-10, 0, -9]);
  assert.deepEqual(probePosition(grid, [40, 8, 36]), [10, 4, 9]);
});

test("probe indices and coordinates round-trip", () => {
  const grid = createProbeGrid({ min: [0, 0, 0], max: [3, 2, 5], spacing: [1, 1, 1] });
  for (let index = 0; index < grid.total; index += 1) {
    assert.equal(probeIndex(grid, probeCoord(grid, index)), index);
  }
});

test("octahedral encoding round-trips every direction", () => {
  let worst = 0;
  for (let i = 0; i < 1000; i += 1) {
    const d = sphericalFibonacci(i, 1000);
    const back = octDecode(octEncode(d));
    worst = Math.max(worst, Math.hypot(back[0] - d[0], back[1] - d[1], back[2] - d[2]));
    const [u, v] = octEncode(d);
    assert.ok(Math.abs(u) <= 1 && Math.abs(v) <= 1);
  }
  assert.ok(worst < 1e-4, `worst ${worst}`);
});

test("spherical Fibonacci directions are unit length and evenly spread", () => {
  const n = 96;
  const points = Array.from({ length: n }, (_, i) => sphericalFibonacci(i, n));
  points.forEach((p) => assert.ok(Math.abs(Math.hypot(...p) - 1) < 1e-9));
  // Each point owns 4π/n steradians: neighbours sit about sqrt(4π/n) apart.
  const expected = Math.sqrt((4 * Math.PI) / n);
  let closest = Infinity;
  for (let a = 0; a < n; a += 1) {
    for (let b = a + 1; b < n; b += 1) {
      closest = Math.min(closest, Math.hypot(points[a][0] - points[b][0], points[a][1] - points[b][1], points[a][2] - points[b][2]));
    }
  }
  assert.ok(closest > 0.5 * expected, `closest ${closest} vs ${expected}`);
  // And the set is balanced: no hemisphere holds much more than half.
  const mean = points.reduce((sum, p) => [sum[0] + p[0], sum[1] + p[1], sum[2] + p[2]], [0, 0, 0]);
  assert.ok(Math.hypot(...mean) / n < 0.02);
});

test("each probe has its own bordered tile in an atlas no wider than 8192", () => {
  const grid = createProbeGrid({ min: [-10, 0, -9], max: [10, 4, 9], spacing: [0.5, 0.5, 0.5] });
  for (const interior of [8, 16]) {
    const atlas = probeAtlas(grid, interior);
    const tile = interior + 2;
    assert.ok(atlas.width <= 8192 && atlas.height <= 8192);
    assert.deepEqual(atlas.origin(0), [0, 0]);
    const last = atlas.origin(grid.total - 1);
    assert.ok(last[0] + tile <= atlas.width && last[1] + tile <= atlas.height);
    const second = atlas.origin(1);
    assert.deepEqual(second, [tile, 0]);
    assert.deepEqual(atlas.origin(atlas.tilesPerRow), [0, tile]);
  }
});
