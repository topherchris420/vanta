const assert = require("node:assert/strict");
const test = require("node:test");
const { albedoPyramid, samplePyramid, packTriangles, reorderTriangles, unpackAlbedo, groupByMaterial, setEmissive, RECORD_WORDS } = require("../lib/obscura/triangles");

const close = (actual, expected, tolerance, label) =>
  actual.forEach((value, i) => assert.ok(Math.abs(value - expected[i]) <= tolerance, `${label}[${i}]: ${value} vs ${expected[i]}`));

// A 2 x 2 linear texture: red on the left, blue on the right.
const halves = () => ({
  width: 2,
  height: 2,
  data: new Uint8Array([255, 0, 0, 255, 0, 0, 255, 255, 255, 0, 0, 255, 0, 0, 255, 255]),
});

test("the pyramid halves to one texel, averaging in linear light", () => {
  const pyramid = albedoPyramid(halves(), false);
  assert.equal(pyramid.length, 2);
  close(samplePyramid(pyramid, 0.25, 0.5, 0.01), [1, 0, 0], 1e-6, "fine left");
  close(samplePyramid(pyramid, 0.75, 0.5, 0.01), [0, 0, 1], 1e-6, "fine right");
  close(samplePyramid(pyramid, 0.25, 0.5, 1), [0.5, 0, 0.5], 1e-6, "coarse");
  // sRGB 188 is about 0.5 linear: decoded before it is averaged.
  const grey = albedoPyramid({ width: 1, height: 1, data: new Uint8Array([188, 188, 188, 255]) }, true);
  close(samplePyramid(grey, 0.5, 0.5, 1), [0.5029, 0.5029, 0.5029], 1e-3, "srgb");
});

test("samples wrap like a repeating texture", () => {
  const pyramid = albedoPyramid(halves(), false);
  close(samplePyramid(pyramid, 1.25, -0.5, 0.01), [1, 0, 0], 1e-6, "wrapped");
});

const quad = (material) => ({
  positions: new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]),
  uvs: new Float32Array([0, 0, 0.5, 0, 0.5, 0.5, 0, 0.5]),
  index: new Uint32Array([0, 1, 2, 0, 2, 3]),
  material,
});

test("triangles keep their world positions, in order", () => {
  const packed = packTriangles([quad(0)], [{ color: [1, 1, 1] }]);
  assert.equal(packed.count, 2);
  assert.deepEqual([...packed.positions], [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 0, 0, 1, 1, 0, 0, 1, 0]);
  assert.equal(packed.records.length, 2 * RECORD_WORDS);
});

test("albedo is the colour times the texture over the triangle's footprint", () => {
  const pyramid = albedoPyramid(halves(), false);
  // A footprint of half the texture lands on the 2 x 2 level, on its left half.
  const fine = packTriangles([quad(0)], [{ color: [0.5, 1, 1], pyramid }]);
  close(unpackAlbedo(fine.records[0]), [0.5, 0, 0], 0.01, "fine");
  // The same quad stretched over the whole texture reads the average.
  const wide = quad(0);
  wide.uvs = new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]);
  const coarse = packTriangles([wide], [{ color: [1, 1, 1], pyramid }]);
  close(unpackAlbedo(coarse.records[0]), [0.5, 0, 0.5], 0.01, "coarse");
  // A texture transform (repeat 2 x) is applied before sampling.
  const repeated = packTriangles([wide], [{ color: [1, 1, 1], pyramid, uvTransform: [2, 0, 0, 0, 2, 0] }]);
  close(unpackAlbedo(repeated.records[0]), [0.5, 0, 0.5], 0.01, "repeated");
});

test("emissive nits and the double-sided flag travel in the record", () => {
  const packed = packTriangles([quad(0)], [{ color: [1, 1, 1], emissive: [1200, 900, 300], doubleSided: true }]);
  const floats = new Float32Array(packed.records.buffer);
  assert.deepEqual([...floats.slice(1, 4)], [1200, 900, 300]);
  assert.equal(packed.records[0] >>> 24 & 1, 1);
  const single = packTriangles([quad(0)], [{ color: [1, 1, 1] }]);
  assert.equal(single.records[0] >>> 24 & 1, 0);
});

test("non-indexed meshes and draw ranges are honoured", () => {
  const mesh = {
    positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 5, 5, 5, 6, 5, 5, 5, 6, 5]),
    material: 0,
    start: 3,
    count: 3,
  };
  const packed = packTriangles([mesh], [{ color: [1, 1, 1] }]);
  assert.equal(packed.count, 1);
  assert.deepEqual([...packed.positions], [5, 5, 5, 6, 5, 5, 5, 6, 5]);
});

test("reordering puts the triangles in the BVH's leaf order", () => {
  const packed = packTriangles([quad(0)], [{ color: [1, 1, 1], emissive: [0, 0, 0] }]);
  packed.records[RECORD_WORDS + 1] = 42;
  const reordered = reorderTriangles(packed, new Uint32Array([1, 0]));
  assert.deepEqual([...reordered.positions.slice(0, 9)], [...packed.positions.slice(9, 18)]);
  assert.equal(reordered.records[1], 42);
});

test("a flipped mesh (mirrored, or drawn from its back) reverses its winding", () => {
  const mesh = { ...quad(0), flip: true };
  const packed = packTriangles([mesh], [{ color: [1, 1, 1] }]);
  // Vertices 1 and 2 swap, so the counter-clockwise side is the one drawn.
  assert.deepEqual([...packed.positions.slice(0, 9)], [0, 0, 0, 1, 1, 0, 1, 0, 0]);
});

test("vertex colours tint the albedo by their mean over the triangle", () => {
  const mesh = { ...quad(0), colors: new Float32Array([1, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1]), colorSize: 3 };
  const packed = packTriangles([mesh], [{ color: [1, 1, 1], vertexColors: true }]);
  close(unpackAlbedo(packed.records[0]), [2 / 3, 1 / 3, 0], 0.01, "first");
  // Colours count only where the material asks for them.
  const plain = packTriangles([mesh], [{ color: [1, 1, 1] }]);
  close(unpackAlbedo(plain.records[0]), [1, 1, 1], 0.01, "ignored");
});

test("each triangle keeps its material's index, through the reordering", () => {
  const packed = packTriangles([quad(0), quad(1)], [{ color: [1, 1, 1] }, { color: [1, 1, 1] }]);
  assert.deepEqual([...packed.materialOf], [0, 0, 1, 1]);
  const reordered = reorderTriangles(packed, new Uint32Array([2, 0, 3, 1]));
  assert.deepEqual([...reordered.materialOf], [1, 0, 1, 0]);
  assert.deepEqual(groupByMaterial(reordered.materialOf, 2).map((group) => [...group]), [[1, 3], [0, 2]]);
});

test("a material's glow can change after the build, returning the records to upload", () => {
  const packed = packTriangles([quad(0), quad(1)], [{ color: [1, 1, 1], emissive: [1, 1, 1] }, { color: [0.5, 0.5, 0.5] }]);
  const reordered = reorderTriangles(packed, new Uint32Array([2, 0, 3, 1]));
  const albedo = [...reordered.records].filter((_, i) => i % RECORD_WORDS === 0);
  const groups = groupByMaterial(reordered.materialOf, 2);
  // A lamp shade lights up: its triangles (0 and 2 after the reordering) glow.
  assert.deepEqual(setEmissive(reordered.records, groups[1], [5, 4, 3]), { first: 0, last: 2 });
  const floats = new Float32Array(reordered.records.buffer);
  const glow = (t) => [...floats.slice(t * RECORD_WORDS + 1, t * RECORD_WORDS + 4)];
  assert.deepEqual([0, 1, 2, 3].map(glow), [[5, 4, 3], [1, 1, 1], [5, 4, 3], [1, 1, 1]]);
  assert.deepEqual([...reordered.records].filter((_, i) => i % RECORD_WORDS === 0), albedo, "albedo and flags are untouched");
  assert.equal(setEmissive(reordered.records, new Uint32Array(0), [1, 1, 1]), null, "no triangles, nothing to upload");
});

test("a scene can correct a material's colour for the engine", () => {
  const { albedoOf } = require("../lib/obscura/triangles");
  assert.deepEqual(albedoOf({}), [1, 1, 1]);
  assert.deepEqual(albedoOf({ color: { r: 0.5, g: 0.25, b: 1 } }), [0.5, 0.25, 1]);
  assert.deepEqual(albedoOf({ color: { r: 0.5, g: 0.25, b: 1 }, userData: { albedo: [2, 4, 0.5] } }), [1, 1, 0.5]);
});
