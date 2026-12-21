const test = require("node:test");
const assert = require("node:assert/strict");
const heads = require("../lib/titanic/heads.js");

const near = (actual, expected, tolerance = 1e-6) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} ≈ ${expected}`);

// Four vertices: 0 and 1 on the head, 2 on the eyes, 3 on the chest (joint 1).
const joints = new Uint8Array([4, 0, 0, 0, 4, 1, 0, 0, 5, 0, 0, 0, 1, 4, 0, 0]);
const weights = new Float32Array([1, 0, 0, 0, 0.7, 0.3, 0, 0, 1, 0, 0, 0, 0.8, 0.2, 0, 0]);

test("the body's head triangles are dropped; one with a chest vertex stays", () => {
  const index = new Uint16Array([0, 1, 2, 0, 1, 3]);
  assert.deepEqual([...heads.headTriangles(index, joints, weights, [4, 5])], [0, 1, 3]);
});

test("with no head joints, nothing is dropped", () => {
  const index = new Uint16Array([0, 1, 2]);
  assert.deepEqual([...heads.headTriangles(index, joints, weights, [])], [0, 1, 2]);
});

test("a head is fitted by its eyes and chin onto the rig's", () => {
  const target = { eyes: [0, 1.62, -0.105], chin: 1.516 };
  const source = { eyes: [0.009, 0.342, 0.4], chin: -0.18 };
  const { scale, offset } = heads.fitHead(target, source);
  near(scale, 0.104 / 0.522);
  const place = (p) => p.map((v, i) => v * scale + offset[i]);
  place(source.eyes).forEach((v, i) => near(v, target.eyes[i]));
  near(place([0, source.chin, 0])[1], target.chin);
});

test("cutting below a height keeps only triangles wholly above it, and their vertices", () => {
  const positions = new Float32Array([0, 2, 0, 1, 2, 0, 0, 3, 0, 0, 0, 0, 1, 0.5, 0]);
  const index = new Uint32Array([0, 1, 2, 0, 1, 3, 3, 4, 0]);
  const { index: kept, vertices } = heads.cutBelow(positions, index, 1);
  assert.deepEqual([...vertices], [0, 1, 2]);
  assert.deepEqual([...kept], [0, 1, 2]);
});

test("the band's faces: John, the bandleader and the bassist", () => {
  assert.deepEqual(Object.keys(heads.HEADS).sort(), ["bass", "violin_lead", "violin_scarf"]);
  for (const head of Object.values(heads.HEADS)) assert.match(head.url, /^\/titanic\/cast\/heads\/\w+\.glb$/);
});
