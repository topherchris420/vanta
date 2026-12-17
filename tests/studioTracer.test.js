const test = require("node:test");
const assert = require("node:assert/strict");
const { buildTracer } = require("../scripts/studioTracer.cjs");

function tracer(faces) {
  const meshes = faces.map((face, i) => ({ vertices: face.length, material: i + 10 }));
  // Deliberately unrelated vertex normals: the transport needs face normals.
  const vertices = new Float32Array(faces.flat().flatMap(p => [...p, 1, 0, 0, -1, -1]));
  return buildTracer({ meshes }, vertices).trace;
}

const triangle = z => [[0, 0, z], [2, 0, z], [0, 2, z]];

test("the light tracer ignores degenerate faces and self hits and honours the light distance", () => {
  assert.equal(tracer([])(0, 0, 0, 0, 0, 1), null);
  const line = [[0, 0, 1], [1, 1, 1], [2, 2, 1]];
  const trace = tracer([triangle(6), triangle(0.0003), line, triangle(3)]);
  const ray = [0.5, 0.5, 0, 0, 0, 1];
  assert.equal(trace(...ray, 3), null);
  assert.equal(trace(...ray, 3.01).material, 13);
  assert.equal(trace(...ray).distance, 3);
  assert.equal(trace(1.1, 1.1, 0, 0, 0, 1), null);
  assert.equal(trace(0, 0, 0, -0, 0, 1).distance, 3);
  assert.equal(trace(0, 0, 1, 1, 0, 0), null);
});

test("either winding yields a unit geometric normal facing the incident ray", () => {
  const face = [[0, 0, 2], [2, 0, 0], [0, 2, 0]];
  for (const vertices of [face, face.slice().reverse()]) {
    const trace = tracer([vertices]);
    for (const sign of [-1, 1]) {
      const hit = trace(0.5, 0.5, 1 + sign, 0, 0, -sign);
      assert.equal(hit.distance, 1);
      for (const n of [hit.nx, hit.ny, hit.nz]) assert.ok(Math.abs(n - sign / Math.sqrt(3)) < 1e-12);
    }
  }
});

test("BVH traversal returns the first face of a closed box from any interior point", () => {
  // Each tiled plane is a separate mesh. The near and far hits are on
  // different branches, and a ray may start on an internal split plane.
  const faces = [];
  for (let axis = 0; axis < 3; axis++) {
    for (const s of [-1, 1]) {
      const vertices = [];
      const point = (u, v) => {
        const p = [u, v];
        p.splice(axis, 0, s);
        return p;
      };
      for (let x = -1; x < 1; x += 0.25) {
        for (let y = -1; y < 1; y += 0.25) {
          const a = point(x, y), b = point(x + 0.25, y);
          const c = point(x + 0.25, y + 0.25), d = point(x, y + 0.25);
          vertices.push(a, b, c, a, c, d);
        }
      }
      faces.push(vertices);
    }
  }
  const trace = tracer(faces);
  for (let i = 0; i < 500; i++) {
    const origin = [Math.sin(i), Math.cos(i), Math.sin(3 * i)].map(n => n * 0.8);
    const direction = [Math.sin(7 * i), Math.cos(11 * i), Math.cos(17 * i)];
    const length = Math.hypot(...direction);
    const unit = direction.map(n => n / length);
    const distances = unit.map((n, k) => n ? (Math.sign(n) - origin[k]) / n : Infinity);
    const expected = Math.min(...distances);
    const axis = distances.indexOf(expected);
    const hit = trace(...origin, ...unit);
    assert.ok(Math.abs(hit.distance - expected) < 1e-10);
    assert.equal(hit.material, 10 + 2 * axis + (unit[axis] > 0 ? 1 : 0));
    assert.equal([hit.nx, hit.ny, hit.nz][axis], -Math.sign(unit[axis]));
  }
});

test("truncated mesh exports are rejected", () => {
  const meshes = [{ vertices: 3, material: 0 }];
  assert.throws(() => buildTracer({ meshes }, new Float32Array(16)), /vertex count/);
});
