const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { BAND } = require("../lib/titanic/band.js");
const { ROLES } = require("../lib/titanic/crowd.js");

const CAST = path.join(__dirname, "..", "public/titanic/cast");
const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const TYPE = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array, 5121: Uint8Array };

function read(role) {
  const file = fs.readFileSync(path.join(CAST, `${role}.glb`));
  const length = file.readUInt32LE(12);
  const json = JSON.parse(file.subarray(20, 20 + length).toString());
  const bin = file.subarray(28 + length);
  const accessor = (i) => {
    const a = json.accessors[i];
    const v = json.bufferViews[a.bufferView];
    const start = bin.byteOffset + (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const Type = TYPE[a.componentType];
    return new Type(bin.buffer.slice(start, start + a.count * SIZE[a.type] * Type.BYTES_PER_ELEMENT));
  };
  const skin = json.skins[0];
  return { json, accessor, bytes: file.length, joints: skin.joints.map((j) => json.nodes[j].name), primitives: json.meshes[0].primitives };
}

const materialOf = (model, name) => model.json.materials.findIndex((m) => m.name === name);

for (const role of ROLES) {
  test(`${role}: dressed in a textured body on the crowd's skeleton`, () => {
    const model = read(role);
    // Cloth and face, each with its own colour map.
    for (const name of ["Cloth", "Skin"]) {
      const m = materialOf(model, name);
      assert.ok(m >= 0, `no ${name} material`);
      assert.ok(model.json.materials[m].pbrMetallicRoughness.baseColorTexture, `${name} has no colour map`);
      assert.ok(model.primitives.some((p) => p.material === m), `nothing wears ${name}`);
    }
    assert.equal(model.json.materials[materialOf(model, "Skin")].extras.skin, true);
    assert.equal(model.json.materials[materialOf(model, "Cloth")].extras.weave > 0.5, true);
    // The clips the run plays, on the bones it plays them on.
    assert.deepEqual(model.json.animations.map((a) => a.name).sort(), ["fear", "run"]);
    for (const bone of ["hips", "chest", "head", "arm.L", "hand.R", "foot.L"]) assert.ok(model.joints.includes(bone), bone);
    const triangles = model.primitives.reduce((n, p) => n + model.json.accessors[p.indices].count / 3, 0);
    assert.ok(triangles >= 12000 && triangles <= 26000, `${triangles} triangles`);
    assert.ok(model.bytes < 2_000_000, `${model.bytes} bytes`);
  });

  test(`${role}: stands on the deck at a person's height, every vertex held by the bones`, () => {
    const model = read(role);
    let low = Infinity;
    let high = -Infinity;
    for (const p of model.primitives) {
      const positions = model.accessor(p.attributes.POSITION);
      const weights = model.accessor(p.attributes.WEIGHTS_0);
      const joints = model.accessor(p.attributes.JOINTS_0);
      const one = weights instanceof Uint8Array ? 255 : 1;
      for (let v = 0; v < positions.length / 3; v += 1) {
        low = Math.min(low, positions[v * 3 + 1]);
        high = Math.max(high, positions[v * 3 + 1]);
        const sum = (weights[v * 4] + weights[v * 4 + 1] + weights[v * 4 + 2] + weights[v * 4 + 3]) / one;
        assert.ok(Math.abs(sum - 1) < 1e-3, `vertex ${v} weighs ${sum}`);
        for (let k = 0; k < 4; k += 1) assert.ok(joints[v * 4 + k] < model.joints.length);
      }
    }
    assert.ok(Math.abs(low) < 0.012, `soles at ${low}`);
    // To the crown of the hat: the lady's stands 11 cm above her hair.
    assert.ok(high > 1.68 && high < 1.86, `${high} m tall`);
  });
}

// The band: the same tailoring at the instruments, in the hands that hold
// them, playing the clips their rigs play.
for (const { role } of BAND) {
  test(`${role}: dressed, with the instrument in the hands that play it`, () => {
    const model = read(role);
    for (const name of ["Cloth", "Skin", "Hands", "Instrument"]) assert.ok(materialOf(model, name) >= 0, name);
    assert.ok(model.json.materials[materialOf(model, "Hands")].extras.skin);
    assert.deepEqual(model.json.animations.map((a) => a.name).sort(), ["idle", "play"]);
    const heldBy = (name) => {
      const p = model.primitives.find((q) => q.material === materialOf(model, name));
      const joints = model.accessor(p.attributes.JOINTS_0);
      const weights = model.accessor(p.attributes.WEIGHTS_0);
      const bones = new Set();
      for (let v = 0; v < joints.length / 4; v += 1) for (let k = 0; k < 4; k += 1) if (weights[v * 4 + k] > 127) bones.add(model.joints[joints[v * 4 + k]]);
      return [...bones].sort();
    };
    assert.deepEqual(heldBy("Hands"), ["hand.L", "hand.R"]);
    assert.ok(heldBy("Instrument").includes("body") && heldBy("Instrument").includes("bow"));
    // One pair of hands: none of the tailoring's own are left.
    for (const p of model.primitives.filter((q) => q.material === materialOf(model, "Cloth"))) {
      const joints = model.accessor(p.attributes.JOINTS_0);
      const weights = model.accessor(p.attributes.WEIGHTS_0);
      const index = model.accessor(p.indices);
      const onHand = (v) => [0, 1, 2, 3].some((k) => weights[v * 4 + k] > 127 && model.joints[joints[v * 4 + k]].startsWith("hand"));
      for (let t = 0; t < index.length; t += 3) assert.ok(!(onHand(index[t]) && onHand(index[t + 1]) && onHand(index[t + 2])));
    }
    assert.ok(model.bytes < 2_200_000, `${model.bytes} bytes`);
  });
}
