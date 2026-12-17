const assert = require("node:assert/strict");
const test = require("node:test");
const { PerspectiveCamera, Vector4 } = require("three");
const { halton, jitter, projectionFromCamera } = require("../lib/obscura/camera");

const apply = (m, [x, y, z]) => {
  const out = [0, 0, 0, 0];
  for (let row = 0; row < 4; row += 1) out[row] = m[row] * x + m[4 + row] * y + m[8 + row] * z + m[12 + row];
  return out;
};

test("Halton points are the radical inverses", () => {
  assert.equal(halton(1, 2), 0.5);
  assert.equal(halton(2, 2), 0.25);
  assert.equal(halton(3, 2), 0.75);
  assert.ok(Math.abs(halton(1, 3) - 1 / 3) < 1e-12);
  assert.ok(Math.abs(halton(5, 3) - 7 / 9) < 1e-12);
});

test("jitter stays within one pixel and repeats every 16 frames", () => {
  for (let frame = 0; frame < 32; frame += 1) {
    const [dx, dy] = jitter(frame, 800, 600);
    assert.ok(Math.abs(dx) <= 1 / 800 && Math.abs(dy) <= 1 / 600);
    assert.deepEqual(jitter(frame + 16, 800, 600), [dx, dy]);
  }
});

test("reversed-Z: the near plane is depth one and infinity is depth zero", () => {
  const m = projectionFromCamera({ fov: 62, aspect: 1.6, near: 0.05 });
  const near = apply(m, [0, 0, -0.05]);
  assert.ok(Math.abs(near[2] / near[3] - 1) < 1e-6);
  const far = apply(m, [0, 0, -1e7]);
  assert.ok(far[2] / far[3] < 1e-8 && far[2] / far[3] >= 0);
  const mid = apply(m, [0, 0, -1]);
  assert.ok(Math.abs(mid[2] / mid[3] - 0.05) < 1e-6);
});

test("x and y match three.js, including a view offset for an open panel", () => {
  const camera = new PerspectiveCamera(58, 1.5, 0.05, 160);
  camera.setViewOffset(1200, 800, 140, 60, 1200, 800);
  const m = projectionFromCamera({ fov: camera.fov, aspect: camera.aspect, near: camera.near, zoom: camera.zoom, view: camera.view });
  for (const point of [[0.4, -0.2, -2], [-1, 0.7, -5], [0, 0, -0.3]]) {
    const ours = apply(m, point);
    const theirs = new Vector4(...point, 1).applyMatrix4(camera.projectionMatrix);
    assert.ok(Math.abs(ours[0] / ours[3] - theirs.x / theirs.w) < 1e-6);
    assert.ok(Math.abs(ours[1] / ours[3] - theirs.y / theirs.w) < 1e-6);
  }
});
