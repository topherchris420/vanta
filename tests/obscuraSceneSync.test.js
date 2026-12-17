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

// A device that accepts uploads and keeps nothing: sync's answer is what's checked.
const sink = () => {
  globalThis.GPUBufferUsage ??= { STORAGE: 128, COPY_DST: 8, UNIFORM: 64 };
  const buffer = (size) => ({ size, destroy() {} });
  return { createBuffer: ({ size }) => buffer(size), queue: { writeBuffer() {} } };
};

test("only foreign objects in the camera's view are handed to the foreign layer", () => {
  const { Scene, PerspectiveCamera, Points, BufferGeometry, Float32BufferAttribute, PointsMaterial, Sprite, SpriteMaterial } = require("three");
  const { SceneSync, defaultBridge } = require("../lib/obscura/sceneSync.js");
  const scene = new Scene();
  const cloud = (z) => {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute([-0.1, 0, 0, 0.1, 0, 0, 0, 0.1, 0], 3));
    const points = new Points(geometry, new PointsMaterial());
    points.position.set(0, 0, z);
    scene.add(points);
    return points;
  };
  const ahead = cloud(-5);
  const behind = cloud(5);
  const everywhere = cloud(5);
  everywhere.frustumCulled = false;
  const marker = new Sprite(new SpriteMaterial());
  marker.position.set(0, 0, 6);
  scene.add(marker);
  scene.updateMatrixWorld(true);
  const camera = new PerspectiveCamera(60, 1, 0.1, 100);
  camera.updateMatrixWorld();
  const sync = new SceneSync(sink(), {});
  const { foreign } = sync.sync(scene, camera, defaultBridge);
  assert.deepEqual(new Set(foreign), new Set([ahead, everywhere]));
  assert.ok(!foreign.includes(behind));
  assert.ok(!foreign.includes(marker));
});
