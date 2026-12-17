const assert = require("node:assert/strict");
const test = require("node:test");
const { BoxGeometry, Mesh, MeshStandardMaterial } = require("three");
const { drawRanges } = require("../lib/obscura/sceneSync.js");

test("a mesh with one material draws all its groups as one range", () => {
  const material = new MeshStandardMaterial();
  const box = new Mesh(new BoxGeometry(1, 1, 1), material);
  const ranges = drawRanges(box, box.geometry.index.count);
  assert.equal(ranges.length, 1);
  assert.equal(ranges[0].material, material);
  assert.equal(ranges[0].start, 0);
  assert.equal(ranges[0].count, 36);
});

test("a mesh with a material array draws one range per group", () => {
  const materials = [0, 1, 2, 3, 4, 5].map(() => new MeshStandardMaterial());
  const box = new Mesh(new BoxGeometry(1, 1, 1), materials);
  const ranges = drawRanges(box, box.geometry.index.count);
  assert.equal(ranges.length, 6);
  assert.deepEqual(ranges.map((range) => range.material), materials);
  assert.deepEqual(ranges.map((range) => range.count), [6, 6, 6, 6, 6, 6]);
  assert.equal(new Set(ranges.map((range) => range.key)).size, 6);
});

test("the draw range clips every range", () => {
  const box = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial());
  box.geometry.setDrawRange(6, 12);
  const [range] = drawRanges(box, box.geometry.index.count);
  assert.equal(range.start, 6);
  assert.equal(range.count, 12);
});
