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

/* ------------------------------------------------------- the G-buffer side */

const fromHalf = (bits) => {
  const sign = bits & 0x8000 ? -1 : 1;
  const exponent = (bits >> 10) & 0x1f;
  const mantissa = bits & 0x3ff;
  if (exponent === 0) return sign * mantissa * 2 ** -24;
  if (exponent === 31) return mantissa ? NaN : sign * Infinity;
  return sign * (1 + mantissa / 1024) * 2 ** (exponent - 15);
};

test("halfFloat round-trips", () => {
  for (const x of [0, 1, 0.0042, 1000, -0.25]) {
    const back = fromHalf(bevel.halfFloat(x));
    assert.ok(Math.abs(back - x) <= Math.abs(x) * 2 ** -11, `${x} -> ${back}`);
  }
});

test("packVertices lays out bevels at 36 and bends at 44", () => {
  const { BufferAttribute } = require("three");
  const { VERTEX_LAYOUT, VERTEX_STRIDE, packVertices } = require("../lib/obscura/resources.js");
  assert.equal(VERTEX_STRIDE, 48);
  assert.equal(VERTEX_LAYOUT.arrayStride, 48);
  assert.deepEqual(VERTEX_LAYOUT.attributes.slice(4), [
    { shaderLocation: 6, offset: 36, format: "float16x4" },
    { shaderLocation: 7, offset: 44, format: "unorm8x4" },
  ]);
  const position = new BufferAttribute(new Float32Array(9), 3);
  const normal = new BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]), 3);
  const bevelled = new BufferAttribute(new Float32Array([0, 0.5, 1, FAR, 0.25, 0, 2, FAR, 3, 4, 0, FAR]), 4);
  const bend = new BufferAttribute(new Float32Array([Math.PI / 2, Math.PI / 2, Math.PI, 0, 0, 0, 0, 0, Math.PI / 4, 0, 0, 0]), 4);
  const bytes = packVertices({ position, normal, bevel: bevelled, bend }, 3);
  assert.equal(bytes.byteLength, 3 * 48);
  const halves = new Uint16Array(bytes);
  const u8 = new Uint8Array(bytes);
  const at = (v, k) => fromHalf(halves[(v * 48 + 36) / 2 + k]);
  assert.equal(at(0, 1), 0.5);
  assert.equal(at(1, 0), 0.25);
  assert.equal(at(2, 3), FAR);
  assert.equal(u8[44], Math.round(255 / 2));
  assert.equal(u8[46], 255);
  assert.equal(u8[2 * 48 + 44], Math.round(255 / 4));
  // Without bevels: far, and no bend.
  const plain = packVertices({ position, normal }, 3);
  const plainHalves = new Uint16Array(plain);
  const plainU8 = new Uint8Array(plain);
  for (let v = 0; v < 3; v += 1) {
    for (let k = 0; k < 4; k += 1) {
      assert.equal(fromHalf(plainHalves[(v * 48 + 36) / 2 + k]), FAR);
      assert.equal(plainU8[v * 48 + 44 + k], 0);
    }
  }
});

test("bevelledNormal turns toward the edge across the fillet", () => {
  const n = [0, 1, 0], outward = [1, 0, 0], theta = Math.PI / 2, radius = 0.004;
  const w = radius * Math.tan(theta / 2);
  const angle = (v) => Math.acos(Math.max(-1, Math.min(1, v[1] / Math.hypot(...v))));
  assert.ok(near(angle(bevel.bevelledNormal(n, outward, 0, theta, radius, 0)), Math.PI / 4));
  assert.ok(near(angle(bevel.bevelledNormal(n, outward, w, theta, radius, 0)), 0));
  assert.ok(near(angle(bevel.bevelledNormal(n, outward, w / 2, theta, radius, 0)), Math.PI / 8));
  // Under a pixel: widened to the pixel and turned less, the same light
  // spread over the pixel.
  assert.ok(near(angle(bevel.bevelledNormal(n, outward, 0, theta, radius, 10 * w)), Math.PI / 4 / 10));
  // Turned toward the outward side.
  assert.ok(bevel.bevelledNormal(n, outward, 0, theta, radius, 0)[0] > 0);
});

test("Material struct ends with surface and is 176 bytes", () => {
  const { MATERIAL_BYTES, MESH_STRUCTS } = require("../lib/obscura/shaders/common");
  assert.equal(MATERIAL_BYTES, 176);
  assert.match(MESH_STRUCTS, /flags: vec4u,\s*surface: vec4f,\s*\}/);
});

test("G-buffer bevels and wears", () => {
  const { code } = require("../lib/obscura/shaders/gbuffer");
  const { MESH_VERTEX } = require("../lib/obscura/shaders/common");
  assert.match(MESH_VERTEX, /@location\(6\) bevel: vec4f/);
  assert.match(MESH_VERTEX, /@location\(7\) bend: vec4f/);
  assert.match(code, /bevelNormal\(/);
  assert.match(code, /m\.surface\.x/);
  assert.match(code, /m\.surface\.y/);
  const fs = require("node:fs");
  const resources = fs.readFileSync(require.resolve("../lib/obscura/resources.js"), "utf8");
  assert.match(resources, /data\[o \+ 40\] = material\.userData\?\.bevel \?\? 0/);
  assert.match(resources, /data\[o \+ 41\] = material\.userData\?\.wear \?\? 0/);
});

test("bevelGeometry keeps uvs and adds bevels", () => {
  const box = new BoxGeometry(1, 1, 1);
  const { BufferAttribute } = require("three");
  const bevelled = bevel.bevelGeometry(box.clone(), BufferAttribute);
  const count = bevelled.attributes.position.count;
  assert.equal(count, 24);
  assert.equal(bevelled.attributes.uv.count, count);
  assert.equal(bevelled.attributes.normal.count, count);
  assert.equal(bevelled.attributes.bevel.itemSize, 4);
  assert.equal(bevelled.attributes.bend.itemSize, 4);
  for (let v = 0; v < count; v += 1) {
    const slots = [0, 1, 2, 3].map((k) => bevelled.attributes.bevel.array[v * 4 + k]);
    assert.equal(slots.filter((d) => near(d, 0)).length, 2, `corner ${v}: ${slots}`);
  }
  assert.equal(bevelled.index.count, box.index.count);
  // A merged corner is split, and its copies keep their uvs.
  const merged = box.clone();
  const corner = [];
  for (let v = 0; v < 24; v += 1) {
    const p = merged.attributes.position;
    if (p.getX(v) > 0 && p.getY(v) > 0 && p.getZ(v) > 0) corner.push(v);
  }
  merged.setIndex(Array.from(merged.index.array, (v) => (corner.includes(v) ? corner[0] : v)));
  const split = bevel.bevelGeometry(merged.clone(), BufferAttribute);
  assert.equal(split.attributes.position.count, 26);
  assert.equal(split.attributes.uv.getX(24), merged.attributes.uv.getX(corner[0]));
});
