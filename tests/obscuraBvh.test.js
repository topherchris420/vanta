const assert = require("node:assert/strict");
const test = require("node:test");
const { buildBvh, intersectBvh, intersectBrute, sahCost } = require("../lib/obscura/bvh");

// A seeded generator, so a failure can be replayed.
const random = (seed) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};

// Small triangles scattered through a box, with a few long thin ones, which
// are what make a careless splitter build a poor tree.
const soup = (count, seed) => {
  const next = random(seed);
  const positions = new Float32Array(count * 9);
  for (let t = 0; t < count; t += 1) {
    const cx = next() * 20 - 10, cy = next() * 4, cz = next() * 18 - 9;
    const size = t % 37 === 0 ? 6 : 0.05 + next() * 0.4;
    for (let v = 0; v < 3; v += 1) {
      positions[t * 9 + v * 3] = cx + (next() - 0.5) * size;
      positions[t * 9 + v * 3 + 1] = cy + (next() - 0.5) * size;
      positions[t * 9 + v * 3 + 2] = cz + (next() - 0.5) * size;
    }
  }
  return positions;
};

const randomRay = (next) => {
  const origin = [next() * 22 - 11, next() * 5 - 0.5, next() * 20 - 10];
  let dir = [next() - 0.5, next() - 0.5, next() - 0.5];
  const length = Math.hypot(...dir);
  dir = dir.map((value) => value / length);
  return { origin, dir };
};

test("every ray finds the same nearest triangle as brute force", () => {
  const positions = soup(3000, 7);
  const bvh = buildBvh(positions);
  const next = random(99);
  let hits = 0;
  for (let r = 0; r < 200; r += 1) {
    const { origin, dir } = randomRay(next);
    const expected = intersectBrute(positions, origin, dir, 1e9);
    const actual = intersectBvh(bvh, positions, origin, dir, 1e9);
    if (!expected) {
      assert.equal(actual, null);
      continue;
    }
    hits += 1;
    assert.ok(actual, "the BVH missed a triangle brute force hit");
    assert.ok(Math.abs(actual.t - expected.t) < 1e-5, `t ${actual.t} vs ${expected.t}`);
    assert.equal(actual.triangle, expected.triangle);
    assert.equal(actual.front, expected.front);
  }
  assert.ok(hits > 50, "too few rays hit anything to mean much");
});

test("a ray stops at tMax", () => {
  const positions = new Float32Array([-1, -1, 5, 1, -1, 5, 0, 1, 5]);
  const bvh = buildBvh(positions);
  assert.equal(intersectBvh(bvh, positions, [0, 0, 0], [0, 0, 1], 4.9), null);
  const hit = intersectBvh(bvh, positions, [0, 0, 0], [0, 0, 1], 5.1);
  assert.ok(Math.abs(hit.t - 5) < 1e-6);
});

test("a ray meeting the counter-clockwise side hits the front face", () => {
  // Counter-clockwise seen from -z, so its normal faces -z.
  const positions = new Float32Array([-1, -1, 5, 0, 1, 5, 1, -1, 5]);
  const bvh = buildBvh(positions);
  assert.equal(intersectBvh(bvh, positions, [0, 0, 0], [0, 0, 1], 10).front, true);
  assert.equal(intersectBvh(bvh, positions, [0, 0, 10], [0, 0, -1], 10).front, false);
});

test("the SAH tree is no worse than a median split of the same soup", () => {
  const positions = soup(4000, 3);
  const sah = sahCost(buildBvh(positions));
  const median = sahCost(buildBvh(positions, { split: "median" }));
  assert.ok(sah <= median, `SAH ${sah} vs median ${median}`);
});

test("leaves hold at most leafSize triangles unless their centroids coincide", () => {
  const positions = soup(1000, 11);
  const bvh = buildBvh(positions, { leafSize: 4 });
  const words = new Uint32Array(bvh.nodes);
  let triangles = 0;
  for (let n = 0; n < bvh.nodeCount; n += 1) {
    const count = words[n * 8 + 7];
    if (count) {
      assert.ok(count <= 4);
      triangles += count;
    }
  }
  assert.equal(triangles, 1000);
  assert.deepEqual([...bvh.order].sort((a, b) => a - b), [...Array(1000).keys()]);
});

test("triangles at one point still build a valid tree", () => {
  const positions = new Float32Array(9 * 40).fill(1);
  const bvh = buildBvh(positions);
  assert.equal(bvh.order.length, 40);
  assert.ok(bvh.nodeCount >= 1);
});
