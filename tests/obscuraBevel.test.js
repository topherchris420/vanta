const test = require("node:test");
const assert = require("node:assert/strict");
const { BoxGeometry } = require("three");

const bevel = require("../lib/obscura/bevel");

const { FAR, bevelEdges } = bevel;

// three's unit box: 24 vertices, each face its own four (split normals).
function splitCube() {
  const box = new BoxGeometry(1, 1, 1);
  return {
    position: Float32Array.from(box.attributes.position.array),
    normal: Float32Array.from(box.attributes.normal.array),
    index: Uint32Array.from(box.index.array),
  };
}

const slotsOf = (result, vertex) => Array.from(result.distance.slice(vertex * 4, vertex * 4 + 4));
const bendsOf = (result, vertex) => Array.from(result.bend.slice(vertex * 4, vertex * 4 + 4));
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

function assertCubeSlots(result, vertices) {
  for (const v of vertices) {
    const slots = slotsOf(result, v);
    assert.equal(slots.filter((d) => d < FAR).length, 4, `vertex ${v} uses four slots: ${slots}`);
    assert.equal(slots.filter((d) => near(d, 0)).length, 2, `vertex ${v} is on two edges: ${slots}`);
    assert.equal(slots.filter((d) => near(d, 1)).length, 2, `vertex ${v} is a side's length from two: ${slots}`);
    for (const bend of bendsOf(result, v)) assert.ok(near(bend, Math.PI / 2), `bend ${bend}`);
  }
}

const allFar = (result) => Array.from(result.distance).every((d) => d === FAR) && Array.from(result.bend).every((b) => b === 0);
const identity = (remap, n) => remap.length === n && Array.from(remap).every((v, i) => v === i);

test("split cube: every corner sits on two of its face's edges", () => {
  const cube = splitCube();
  const result = bevelEdges(cube);
  assert.ok(identity(result.remap, 24));
  assertCubeSlots(result, [...Array(24).keys()]);
});

test("face centre is half way to every edge", () => {
  const result = bevelEdges(splitCube());
  // BoxGeometry's first face is vertices 0-3.
  for (let slot = 0; slot < 4; slot += 1) {
    const mean = [0, 1, 2, 3].reduce((sum, v) => sum + result.distance[v * 4 + slot], 0) / 4;
    assert.ok(near(mean, 0.5), `slot ${slot}: ${mean}`);
  }
});

test("open quad gets no bevel", () => {
  const quad = {
    position: Float32Array.from([0, 0, 0, 1, 0, 0, 1, 0, -1, 0, 0, -1]),
    normal: Float32Array.from([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]),
    index: Uint32Array.from([0, 1, 2, 0, 2, 3]),
  };
  const result = bevelEdges(quad);
  assert.ok(allFar(result));
  assert.ok(identity(result.remap, 4));
});

test("smooth cube gets no bevel", () => {
  const p = [];
  for (const x of [-0.5, 0.5]) for (const y of [-0.5, 0.5]) for (const z of [-0.5, 0.5]) p.push(x, y, z);
  const at = (x, y, z) => ((x > 0) << 2) | ((y > 0) << 1) | (z > 0);
  // Outward-facing quads, each as two triangles, sharing the eight corners.
  const quads = [
    [at(1, -1, -1), at(1, 1, -1), at(1, 1, 1), at(1, -1, 1)],
    [at(-1, -1, 1), at(-1, 1, 1), at(-1, 1, -1), at(-1, -1, -1)],
    [at(-1, 1, 1), at(1, 1, 1), at(1, 1, -1), at(-1, 1, -1)],
    [at(-1, -1, -1), at(1, -1, -1), at(1, -1, 1), at(-1, -1, 1)],
    [at(-1, -1, 1), at(1, -1, 1), at(1, 1, 1), at(-1, 1, 1)],
    [at(1, -1, -1), at(-1, -1, -1), at(-1, 1, -1), at(1, 1, -1)],
  ];
  const index = quads.flatMap(([a, b, c, d]) => [a, b, c, a, c, d]);
  const normal = p.map((x) => x * Math.sqrt(4 / 3) * 1);
  const result = bevelEdges({ position: Float32Array.from(p), normal: Float32Array.from(normal), index: Uint32Array.from(index) });
  assert.ok(allFar(result));
  assert.ok(identity(result.remap, 8));
});

test("concave fold gets no bevel", () => {
  // A floor (y = 0, facing up) and a wall rising from its far edge
  // (z = -1, facing +z, towards the floor): a valley, split vertices.
  const position = Float32Array.from([
    0, 0, 0, 1, 0, 0, 1, 0, -1, 0, 0, -1,
    0, 0, -1, 1, 0, -1, 1, 1, -1, 0, 1, -1,
  ]);
  const normal = Float32Array.from([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]);
  const index = Uint32Array.from([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  const result = bevelEdges({ position, normal, index });
  assert.ok(allFar(result));
});

test("degenerate triangles are ignored", () => {
  const cube = splitCube();
  const index = Uint32Array.from([...cube.index, 0, 0, 1]);
  const result = bevelEdges({ ...cube, index });
  assert.ok(Array.from(result.distance).every(Number.isFinite));
  assert.ok(Array.from(result.bend).every(Number.isFinite));
  assertCubeSlots(result, [...Array(24).keys()]);
});

test("a corner shared by three bevelled faces is split", () => {
  const cube = splitCube();
  const corner = [];
  for (let v = 0; v < 24; v += 1) {
    if (cube.position[v * 3] > 0 && cube.position[v * 3 + 1] > 0 && cube.position[v * 3 + 2] > 0) corner.push(v);
  }
  assert.equal(corner.length, 3);
  const merged = corner[0];
  const index = cube.index.map((v) => (corner.includes(v) ? merged : v));
  const result = bevelEdges({ ...cube, index });
  assert.equal(result.remap.length, 26);
  const copies = [...result.remap.keys()].filter((v) => result.remap[v] === merged);
  assert.equal(copies.length, 3);
  const used = new Set(result.index);
  assertCubeSlots(result, [...used]);
  // Each copy carries its own face's distances.
  for (const v of copies) assert.ok(used.has(v));
});
