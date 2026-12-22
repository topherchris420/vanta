const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { BAND } = require("../lib/titanic/band.js");
const { ROLES } = require("../lib/titanic/crowd.js");
const { HEADS, beheaded } = require("../lib/titanic/heads.js");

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

// Where the head joint is, in the pose the model is written in.
function headJoint(model) {
  const inverse = model.accessor(model.json.skins[0].inverseBindMatrices);
  const head = model.joints.indexOf("head");
  return [12, 13, 14].map((k) => -inverse[head * 16 + k]);
}

const wornBy = (model) => model.primitives.filter((p) => ["Cloth", "Skin"].includes(model.json.materials[p.material].name)).map((p) => ({
  geometry: { index: { array: model.accessor(p.indices) }, attributes: { skinIndex: { array: model.accessor(p.attributes.JOINTS_0) }, skinWeight: { array: model.accessor(p.attributes.WEIGHTS_0) } } },
  positions: model.accessor(p.attributes.POSITION),
}));

for (const role of Object.keys(HEADS)) {
  test(`${role}: when the new head goes on, his collar is left whole and stays on his chest`, () => {
    const model = read(role);
    const parts = wornBy(model);
    const joint = headJoint(model);
    const head = model.joints.indexOf("head");
    const kept = beheaded(parts, ["head", "eyes"].map((name) => model.joints.indexOf(name)).filter((i) => i >= 0));
    let top = -Infinity;
    for (const part of parts) {
      const { skinIndex, skinWeight } = part.geometry.attributes;
      const one = skinWeight.array instanceof Uint8Array ? 255 : 1;
      for (const v of new Set(kept.get(part))) {
        const [x, y, z] = [0, 1, 2].map((k) => part.positions[v * 3 + k] - joint[k]);
        // Round the neck: the bassist's sleeve is as high.
        if (Math.hypot(x, z - 0.054) < 0.085) top = Math.max(top, y);
        // Any of it that still turned with the old head would tear away.
        for (let k = 0; k < 4; k += 1) if (skinIndex.array[v * 4 + k] === head) assert.ok(skinWeight.array[v * 4 + k] / one < 0.02, `vertex ${v} is ${skinWeight.array[v * 4 + k] / one} head`);
      }
    }
    // Up to the back of a collar, or the scarf round it, and no old neck above.
    assert.ok(top > 0.03 && top < 0.09, `${top} m above the joint`);
  });
}

// The band, whom the letter and the hymn show close to.
for (const { role } of BAND) {
  test(`${role}: the cloth at the throat is fine enough to run as sewn`, () => {
    const model = read(role);
    const [x0, y0, z0] = headJoint(model);
    const lengths = [];
    for (const { positions, geometry } of wornBy(model)) {
      const index = geometry.index.array;
      const at = (v) => [0, 1, 2].map((k) => positions[v * 3 + k]);
      // The front of the collar, between the leaves of a lapel.
      const near = ([x, y, z]) => Math.hypot(x - x0, z - (z0 + 0.054)) < 0.085 && z < z0 + 0.03 && y > y0 - 0.06 && y < y0 + 0.01;
      for (let t = 0; t < index.length; t += 3) {
        const corners = [at(index[t]), at(index[t + 1]), at(index[t + 2])];
        if (corners.every(near)) corners.forEach((a, i) => lengths.push(Math.hypot(...a.map((v, k) => v - corners[(i + 1) % 3][k]))));
      }
    }
    const mean = lengths.reduce((sum, v) => sum + v, 0) / lengths.length;
    assert.ok(mean < 0.0085, `${(mean * 1000).toFixed(1)} mm between points`);
  });
}

for (const role of [...ROLES, ...BAND.map((seat) => seat.role)]) {
  test(`${role}: no part of the face runs off its picture`, () => {
    const model = read(role);
    // Past the bottom the picture starts again from the top: hair, on a throat.
    for (const p of model.primitives.filter((p) => model.json.materials[p.material].name === "Skin")) {
      const uvs = model.accessor(p.attributes.TEXCOORD_0);
      for (const v of new Set(model.accessor(p.indices))) for (const k of [0, 1]) assert.ok(uvs[v * 2 + k] >= 0 && uvs[v * 2 + k] <= 1, `${uvs[v * 2 + k]}`);
    }
  });
}
