const assert = require("node:assert/strict");
const test = require("node:test");
const { PerspectiveCamera, Scene, DirectionalLight, Mesh, Vector3 } = require("three");

const planar = import("../lib/studio/scene/planar.js");

function viewer() {
  const eye = new PerspectiveCamera(62, 1.6, .05, 160);
  eye.position.set(.7, 1.6, 2);
  eye.lookAt(-.5, .9, -5);
  eye.setViewOffset(1280, 800, 110, 75, 1280, 800);
  eye.updateMatrixWorld();
  return eye;
}

test("the reflected eye keeps an off-centre view aligned and clips under the oak", async () => {
  const { floorCamera } = await planar;
  const eye = viewer(), mirror = floorCamera();
  assert.equal(mirror.align(eye), true);
  const light = new Vector3(1, 3.5, -8);
  const virtual = light.clone();
  virtual.y *= -1;
  const reflected = light.clone().project(mirror.camera);
  const direct = virtual.project(eye);
  assert.ok(Math.abs(direct.x - reflected.x) < 1e-10);
  assert.ok(Math.abs(direct.y + reflected.y) < 1e-10);
  const depth = y => new Vector3(0, y, -4).project(mirror.camera).z;
  assert.ok(depth(-.02) < -1 && depth(.02) > -1);
  assert.ok(Math.abs(depth(0) + 1) < 1e-10);
  eye.lookAt(1, 10, 2);
  eye.updateMatrixWorld();
  assert.equal(mirror.align(eye), false);
});

test("the floor, glass and helpers stay out of their own reflection pass", async () => {
  const { floorCamera, includeInReflection } = await planar;
  const layers = floorCamera().camera.layers;
  const scene = new Scene();
  const wall = new Mesh(), floor = new Mesh(), pane = new Mesh(), sky = new Mesh();
  for (const object of [wall, floor, pane]) object.userData.studioStatic = true;
  floor.material.userData.oakSheen = true;
  pane.material.transparent = true;
  sky.userData.studioSky = true;
  const sun = new DirectionalLight(), marker = new Mesh(), canopy = new Mesh();
  canopy.material.userData.foliage = true;
  scene.add(wall, floor, pane, sky, sun, marker, canopy);
  includeInReflection(scene);
  for (const object of [wall, sky, sun, canopy]) assert.ok(layers.test(object.layers));
  for (const object of [floor, pane, marker]) assert.ok(!layers.test(object.layers));
  scene.children.forEach(object => assert.ok(object.layers.isEnabled(0)));
});

test("a cached reflection refreshes on cuts and stills, and restores renderer state on errors", async () => {
  const { createFloorReflection } = await planar;
  const pass = createFloorReflection();
  const eye = viewer();
  let target = "main", draws = 0, released = 0;
  const renderer = {
    shadowMap: { autoUpdate: true },
    getRenderTarget: () => target,
    setRenderTarget: value => { target = value; },
    render(scene, camera) {
      assert.equal(camera.userData.studioReflection, true);
      assert.equal(this.shadowMap.autoUpdate, false);
      assert.deepEqual([target.width, target.height], [256, 160]);
      if (!draws++) target.addEventListener("dispose", () => released++);
    },
  };
  const draw = (t, force = false) => pass.update(renderer, null, eye, t, force);
  draw(0);
  draw(.02);
  assert.equal(draws, 1);
  eye.position.x += 1;
  eye.updateMatrixWorld();
  draw(.03);
  draw(.03, true);
  assert.equal(draws, 3);
  assert.equal(pass.uniforms.uReflectionReady.value, 1);
  renderer.render = () => { throw new Error("interrupted"); };
  assert.throws(() => draw(1), /interrupted/);
  assert.equal(renderer.shadowMap.autoUpdate, true);
  assert.equal(target, "main");
  pass.dispose();
  pass.dispose();
  assert.equal(released, 1);
  assert.equal(pass.uniforms.uReflectionReady.value, 0);
  assert.equal(pass.uniforms.uReflection.value, null);
});
