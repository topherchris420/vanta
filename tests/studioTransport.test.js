const assert = require("node:assert/strict");
const test = require("node:test");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { DataUtils } = require("three");
const { COUNT, GRID, LIGHTS, STRIDE, SOURCES, position, project, prepare, relight } = require("../lib/studio/transport");
const { STUDIO } = require("../lib/studio/layout");
const { integrator } = require("../scripts/bakeStudioTransport.cjs");

const near = (actual, expected, epsilon = 1e-6) =>
  assert.ok(Math.abs(actual - expected) < epsilon, actual + " should be near " + expected);

test("constant radiance integrates to πL, and directional terms follow the receiving normal", () => {
  const sh = new Float64Array(STRIDE);
  const radiance = [1, 0.5, 0.25];
  for (let axis = 0; axis < 3; axis++) {
    for (const sign of [-1, 1]) {
      const dir = [0, 0, 0];
      dir[axis] = sign;
      project(sh, 0, radiance, ...dir, 1/6);
    }
  }
  radiance.forEach((value, c) => {
    near(sh[4*c], Math.PI * value);
    for (let i = 1; i <= 3; i++) near(sh[4*c+i], 0);
  });
  project(sh, 0, [1,0,0], 0, -1, 0, 1);
  near(sh[2], -2*Math.PI);
  near(sh[3], 0);
});

test("a red floor scatters a lamp onto downward-facing receivers, and a black floor absorbs it", () => {
  const scene = {
    studio: STUDIO,
    lights: SOURCES.slice(2).map(name => ({
      name: "Transport/" + name, type: "PointLight", position: [0, 1, 0],
      color: [1,1,1], distance: 5, angle: 0, penumbra: 0,
    })),
    meshes: [{ vertices: 3, material: 0 }],
    materials: [{ albedo: [0.8, 0, 0], metalness: 0, emission: [0,0,0] }],
  };
  const vertices = new Float32Array([-30,0,-30,0,0,0,0,0, 30,0,-30,0,0,0,0,0, 0,0,30,0,0,0,0,0]);
  const [nx,ny,nz] = GRID.counts;
  const index = (nz/2 * ny + 2) * nx + nx/2;
  const read = () => {
    const result = new Float32Array(STRIDE * LIGHTS * COUNT);
    integrator(scene, vertices, 512)(index, result);
    const start = (SOURCES.indexOf("music") * COUNT + index) * STRIDE;
    return result.slice(start, start + STRIDE);
  };
  const red = read();
  assert.ok(red[0] > 0 && red[2] < 0);
  assert.ok(red.slice(4).every(x => x === 0));
  assert.deepEqual(red, read());
  scene.materials[0].albedo[0] = 0;
  assert.ok(read().every(x => x === 0));
});

const buffer = readFileSync(path.join(__dirname, "../public/materials/studio/transport.bin"));
const basis = Float32Array.from(new Uint16Array(buffer.buffer, buffer.byteOffset, buffer.length / 2), DataUtils.fromHalfFloat);
const block = COUNT * STRIDE;
function nearest(x, y, z) {
  let best = Infinity, index;
  for (let i = 0; i < COUNT; i++) {
    const p = position(STUDIO, i);
    const d = Math.hypot(p[0]-x, p[1]-y, p[2]-z);
    if (d < best) { best = d; index = i; }
  }
  return index;
}

test("all nine scene responses are finite, local to the source, and respect the interior partitions", () => {
  assert.equal(basis.length, LIGHTS * block);
  assert.ok(basis.every(Number.isFinite));
  const byGlass = nearest(-9.2,2,-5.7);
  const gallery = nearest(8.7,2,-5.7);
  assert.ok(basis[byGlass * STRIDE] > 3 * basis[gallery * STRIDE]);
  for (const [source, x, z] of [
    ["writing",-6.9,-4.6], ["instruments",-6.6,4.6], ["worlds",5.1,4.5], ["art",6.8,-4.6],
    ["music",0,6.2], ["reading",-9.4,-7.1], ["monitor",0,-0.25],
  ]) {
    const offset = SOURCES.indexOf(source) * block;
    const local = basis[offset + nearest(x, 1.4, z) * STRIDE];
    const distant = basis[offset + nearest(8.6, 1.4, -z) * STRIDE];
    assert.ok(local > 0.0001 && local > 3 * distant, source);
  }
});

test("a change in lamp power adds the same indirect energy on charted and uncharted surfaces", () => {
  const powers = [0,4.16,4.16,2.288,4.16,4.16,0,0.125079,0.4439615,0.2697395];
  const data = new Float32Array(2*block);
  const prepared = prepare(basis);
  const update = () => relight(prepared, powers, data, v => v);
  const index = nearest(-9.3,1.3,-7) * 4;
  update();
  const initial = data[index];
  assert.ok(initial > 0);
  assert.ok(data.subarray(block).every(v => v === 0), "no duplicate bounce at rest");
  powers[6] = 2.3;
  update();
  const difference = data[index] - initial;
  assert.ok(difference > 0.05);
  near(difference, data[block+index]);
  powers[6] = 1.15;
  update();
  near(data[block+index], difference / 2);
  powers[6] = 0;
  powers[7] += 1;
  const desk = nearest(0.3,0.8,-0.3) * 4;
  update();
  assert.ok(data[block+desk] > 0.01);
  assert.equal(data[block+4*COUNT+desk], 0, "a red emitter cannot add green");
});

test("local light visibility respects partitions, penumbra, light range and surface orientation", () => {
  const { visibility } = require("../scripts/bakeStudioVisibility.cjs");
  const bulb = { position: [0,2,0], radius: .12, intensity: 4, distance: 4 };
  const sample = trace => visibility(trace, [bulb], 128);
  const hit = () => true;
  assert.equal(sample(hit)([0,0,0], 1, 1), 0);
  assert.equal(sample(() => false)([0,0,0], 1, 1), 255);
  assert.equal(sample(hit)([0,0,0], 1, -1), 255);
  assert.equal(sample(hit)([0,0,5], 1, 1), 255);
  const edge = sample((x,y,z,dx) => dx > 0)([0,0,0], 1, 1);
  assert.ok(edge > 115 && edge < 140, edge);
});
