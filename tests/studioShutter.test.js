const assert = require("node:assert/strict");
const test = require("node:test");
const { PerspectiveCamera, Vector3 } = require("three");

test("the shutter returns a surface at any depth to its previous screen position", async () => {
  const { createShutter } = await import("../lib/studio/scene/shutter.js");
  const shutter = createShutter();
  const camera = new PerspectiveCamera(62, 1.8, .05, 160);
  camera.position.set(1, 1.5, 3);
  camera.setViewOffset(1440, 800, 90, 0, 1440, 800);
  camera.updateMatrixWorld();
  const points = [new Vector3(1, 1.5, 2), new Vector3(2, 2.5, -30)];
  const before = points.map(p => p.clone().project(camera));
  assert.equal(shutter.step(camera, 1 / 60, true), 0);

  camera.position.x += .08;
  camera.rotation.y += .03;
  camera.fov = 61;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  assert.equal(shutter.step(camera, 1 / 60, true), .5);
  for (const [i, p] of points.entries()) {
    const now = p.clone().project(camera);
    assert.ok(now.distanceTo(before[i]) > .001);
    assert.ok(now.applyMatrix4(shutter.reprojection).distanceTo(before[i]) < 1e-10);
  }
});

test("a fixed shutter time keeps walking blur consistent at 30, 60 and 120 Hz", async () => {
  const { createShutter } = await import("../lib/studio/scene/shutter.js");
  const camera = new PerspectiveCamera(90, 1, .05, 160);
  const point = new Vector3(0, 0, -2);
  for (const hz of [30, 60, 120, 240]) {
    const shutter = createShutter();
    camera.position.x = 0;
    camera.updateMatrixWorld();
    shutter.step(camera, 1 / hz, true);
    camera.position.x = 2 / hz;
    camera.updateMatrixWorld();
    const share = shutter.step(camera, 1 / hz, true);
    const now = point.clone().project(camera);
    const before = now.clone().applyMatrix4(shutter.reprojection);
    const length = (before.x - now.x) * share;
    assert.ok(Math.abs(length - 1 / Math.max(120, hz)) < 1e-10);
  }
});

test("stills, cuts, stale frames and the first frame after a reset stay sharp", async () => {
  const { createShutter } = await import("../lib/studio/scene/shutter.js");
  const shutter = createShutter();
  const camera = new PerspectiveCamera();
  const step = (x, dt = 1 / 60, enabled = true) => {
    camera.position.x = x;
    camera.updateMatrixWorld();
    return shutter.step(camera, dt, enabled);
  };
  assert.equal(step(0), 0);
  assert.equal(step(0), 0);
  assert.equal(step(.05), .5);
  assert.equal(step(3), 0);
  camera.rotation.y = Math.PI / 2;
  assert.equal(step(3), 0);
  camera.rotation.y += .01;
  assert.equal(step(3), .5);
  assert.equal(step(3.1, .2), 0);
  assert.equal(step(3.2, 0), 0);
  assert.equal(step(3.3, 1 / 60, false), 0);
  assert.equal(step(3.4), 0);
  assert.equal(step(3.5), .5);
  shutter.reset();
  assert.equal(step(3.6), 0);
});
