const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const lamp = require("../lib/studio/scene/atelierLamp.json");

test("the lamp profiles turn into finite upright surfaces in metres", () => {
  assert.equal(new Set(lamp.map(part => part.name)).size, lamp.length);
  assert.ok(lamp.some(part => part.material === "opal" && part.flutes > 0));
  for (const { material, points, flutes, depth } of lamp) {
    assert.ok(["opal", "iron", "brass"].includes(material));
    assert.ok(Number.isInteger(flutes) && flutes >= 0 && depth >= 0);
    assert.ok(points.length >= 2);
    let last = 0;
    for (const [radius, height] of points) {
      assert.ok(radius >= 0 && radius + depth <= .2);
      assert.ok(height >= last && height <= 1.4);
      last = height;
    }
  }
});

test("Chrisw's four surfaces share a valid rig with exact packed skin weights", () => {
  const file = readFileSync(path.join(__dirname, "../public/models/studio/chrisw.glb"));
  assert.equal(file.toString("ascii", 0, 4), "glTF");
  assert.equal(file.readUInt32LE(8), file.length);
  const end = 20 + file.readUInt32LE(12);
  const model = JSON.parse(file.toString("utf8", 20, end));
  const bones = model.skins[0].joints.map(i => model.nodes[i].name);
  assert.equal(bones.length, 32);
  for (const name of ["Head", "L_Hand", "R_Hand", "L_Foot", "R_Foot"]) assert.ok(bones.includes(name));
  const stream = index => {
    const attr = model.accessors[index];
    const view = model.bufferViews[attr.bufferView];
    const offset = file.byteOffset + end + 8 + (view.byteOffset || 0) + (attr.byteOffset || 0);
    const width = { VEC3: 3, VEC4: 4, SCALAR: 1 }[attr.type];
    const Type = { 5121: Uint8Array, 5123: Uint16Array, 5126: Float32Array }[attr.componentType];
    assert.equal(view.byteLength, attr.count * width * Type.BYTES_PER_ELEMENT);
    return new Type(file.buffer, offset, attr.count * width);
  };
  const primitives = model.meshes[0].primitives;
  assert.equal(primitives.length, 4);
  const attrs = primitives[0].attributes;
  const positions = stream(attrs.POSITION);
  const count = positions.length / 3;
  assert.ok(positions.every(Number.isFinite));
  for (const primitive of primitives) {
    assert.deepEqual(primitive.attributes, attrs);
    const indices = stream(primitive.indices);
    assert.equal(indices.length % 3, 0);
    assert.ok(indices.every(i => i < count));
  }
  const weights = stream(attrs.WEIGHTS_0);
  assert.ok(weights instanceof Uint16Array && model.accessors[attrs.WEIGHTS_0].normalized);
  assert.equal(weights.length, count * 4);
  const joints = stream(attrs.JOINTS_0);
  assert.equal(joints.length, weights.length);
  assert.ok(joints.every(i => i < bones.length));
  const normals = stream(attrs.NORMAL);
  assert.equal(normals.length, positions.length);
  for (let i = 0; i < count; i++) {
    const w = i * 4, n = i * 3;
    assert.equal(weights[w] + weights[w+1] + weights[w+2] + weights[w+3], 65535);
    assert.ok(Math.abs(Math.hypot(normals[n], normals[n+1], normals[n+2]) - 1) < .001);
  }
});
