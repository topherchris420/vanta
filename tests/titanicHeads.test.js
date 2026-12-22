const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const heads = require("../lib/titanic/heads.js");

const near = (actual, expected, tolerance = 1e-6) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} ≈ ${expected}`);

// Four vertices: 0 and 1 on the head, 2 on the eyes, 3 on the chest (joint 1).
const joints = new Uint8Array([4, 0, 0, 0, 4, 1, 0, 0, 5, 0, 0, 0, 1, 4, 0, 0]);
const weights = new Float32Array([1, 0, 0, 0, 0.7, 0.3, 0, 0, 1, 0, 0, 0, 0.8, 0.2, 0, 0]);

test("the body's head triangles are dropped; one with a chest vertex stays", () => {
  const index = new Uint16Array([0, 1, 2, 0, 1, 3]);
  assert.deepEqual([...heads.headTriangles(index, joints, weights, [4, 5])], [0, 1, 3]);
});

test("with no head joints, nothing is dropped", () => {
  const index = new Uint16Array([0, 1, 2]);
  assert.deepEqual([...heads.headTriangles(index, joints, weights, [])], [0, 1, 2]);
});

test("a head is fitted by its eyes and chin onto the rig's", () => {
  const target = { eyes: [0, 1.62, -0.105], chin: 1.516 };
  const source = { eyes: [0.009, 0.342, 0.4], chin: -0.18 };
  const { scale, offset } = heads.fitHead(target, source);
  near(scale, 0.104 / 0.522);
  const place = (p) => p.map((v, i) => v * scale + offset[i]);
  place(source.eyes).forEach((v, i) => near(v, target.eyes[i]));
  near(place([0, source.chin, 0])[1], target.chin);
});

test("cutting below a height keeps only triangles wholly above it, and their vertices", () => {
  const positions = new Float32Array([0, 2, 0, 1, 2, 0, 0, 3, 0, 0, 0, 0, 1, 0.5, 0]);
  const index = new Uint32Array([0, 1, 2, 0, 1, 3, 3, 4, 0]);
  const { index: kept, vertices } = heads.cutBelow(positions, index, 1);
  assert.deepEqual([...vertices], [0, 1, 2]);
  assert.deepEqual([...kept], [0, 1, 2]);
});

test("the band's faces: John, the bandleader and the bassist", () => {
  assert.deepEqual(Object.keys(heads.HEADS).sort(), ["bass", "violin_lead", "violin_scarf"]);
  for (const head of Object.values(heads.HEADS)) assert.match(head.url, /^\/titanic\/cast\/heads\/\w+\.glb$/);
});

test("corneas: a cap at each eye, facing out of the face, 11.5 mm across with an 8 mm radius of curvature", () => {
  const eyes = [[0.028, 0.116, -0.087], [-0.029, 0.116, -0.088]];
  const caps = heads.corneas(eyes);
  assert.equal(caps.length, 2);
  caps.forEach((cap, i) => {
    assert.equal(cap.radius, 0.008);
    near(2 * cap.radius * Math.sin(cap.aperture), 0.0115, 1e-9);
    // Out of the face: the rig faces -Z.
    assert.ok(cap.normal[2] < -0.95, `cap ${i} faces ${cap.normal}`);
    // The apex stands just in front of the painted pupil.
    const apex = cap.centre.map((c, k) => c + cap.normal[k] * cap.radius);
    const ahead = (apex[0] - eyes[i][0]) * cap.normal[0] + (apex[1] - eyes[i][1]) * cap.normal[1] + (apex[2] - eyes[i][2]) * cap.normal[2];
    assert.ok(ahead > 0 && ahead < 0.003, `apex ${ahead} m ahead of the pupil`);
    const lateral = Math.hypot(...apex.map((c, k) => c - (eyes[i][k] + cap.normal[k] * ahead)));
    near(lateral, 0, 1e-9);
  });
});

test("corneas are clear and smooth, as the band's eyes are wet", () => {
  assert.ok(heads.CORNEA.opacity < 0.1);
  assert.ok(heads.CORNEA.roughness <= 0.05);
});

test("a transparent surface reflects lamps in full, whatever it lets through", () => {
  const transparent = require("../lib/obscura/shaders/transparent");
  assert.doesNotMatch(transparent.code, /scattered \* alpha/);
  assert.match(transparent.code, /diffuse \* alpha \+ specular/);
});

test("a new head replaces the old one in every part of a dressed body", () => {
  const part = (index) => ({ isSkinnedMesh: true, geometry: { index: { array: new Uint16Array(index) }, attributes: { skinIndex: { array: joints }, skinWeight: { array: weights } } } });
  const cloth = part([0, 1, 2, 0, 1, 3]);
  const face = part([0, 1, 2]);
  const kept = heads.beheaded([cloth, face], [4, 5]);
  assert.deepEqual([...kept.get(cloth)], [0, 1, 3]);
  assert.equal(kept.get(face).length, 0);
});

test("a new head's neck goes down inside the collar: the shoulders cast with it are drawn in, not cut out", () => {
  // The face, the throat, and out over the shoulder.
  const positions = new Float32Array([0, 0.1, -0.1, 0.04, 0.04, 0.006, 0.12, -0.04, 0.006]);
  const normals = new Float32Array([0, 0, -1, 1, 0, 0, 0, 1, 0]);
  const neck = heads.collared(positions, normals);
  assert.deepEqual([...neck.positions.slice(0, 6)], [...positions.slice(0, 6)]);
  assert.deepEqual([...neck.normals.slice(0, 6)], [...normals.slice(0, 6)]);
  const [x, y, z] = neck.positions.slice(6);
  // No wider than a neck, 5 cm back, where the band's collars are.
  const out = Math.hypot(x, z - 0.054);
  assert.ok(out > 0.045 && out < 0.055, `${out}`);
  // Further down than it was cast, for when he bends his head.
  assert.ok(y < -0.05, `${y}`);
  // Shaded as the side of a neck, not the top of a shoulder.
  assert.ok(neck.normals[6] > 0.99);
  // The chin stays where it is, though the throat behind it leans back.
  const chin = heads.collared(new Float32Array([0, 0.008, -0.09, 0, 0.008, -0.045]), new Float32Array(6)).positions;
  near(chin[2], -0.09);
  assert.ok(chin[5] > -0.03, `${chin[5]}`);
  // The model's own arrays are left as they were.
  near(positions[6], 0.12);
});

test("heads are fitted to the Godot rigs, which still have the eyes and chin to fit to", () => {
  const script = fs.readFileSync(path.join(__dirname, "../scripts/trimHead.js"), "utf8");
  assert.match(script, /rigLandmarks\(path\.join\(root, "games\/folio\/game\/geo"/);
});
