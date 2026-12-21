#!/usr/bin/env node
// Fit a generated head (a Meshy image-to-3D bust, Y up, facing +Z) to one
// of the band's rigs and write it, in the rig's head-bone space, to
// public/titanic/cast/heads/<role>.glb.
//
//   node scripts/trimHead.js <bust.glb> <role> <landmarks.json>
//
// landmarks.json, read off an orthographic front render of the bust, in its
// own units: { "eyes": [[x, y], [x, y]], "chin": y }.
//
// The bust turns to face -Z like the rigs, is scaled and moved so its eyes
// meet the rig's eyes and its chin the rig's chin, and is cut 4.5 cm below
// the chin, inside the collar. Its textures are re-encoded (ImageMagick) to
// 1024 px JPEG. The material is marked as skin (extras.skin, which three.js
// reads as material.userData.skin) and the eye points ride along in the
// node's extras for the corneas.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { cutBelow, fitHead } = require("../lib/titanic/heads.js");

const CUT_BELOW_CHIN = 0.045;
const TEXTURE = { baseColor: 1024, normal: 1024, metallicRoughness: 512 };

function readGlb(file) {
  const buf = fs.readFileSync(file);
  const jsonLength = buf.readUInt32LE(12);
  const json = JSON.parse(buf.subarray(20, 20 + jsonLength).toString());
  const bin = buf.subarray(20 + jsonLength + 8);
  const view = (i) => {
    const v = json.bufferViews[i];
    return bin.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength);
  };
  const accessor = (i) => {
    const a = json.accessors[i];
    const size = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[a.type];
    const Type = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array, 5121: Uint8Array }[a.componentType];
    const v = json.bufferViews[a.bufferView];
    const stride = v.byteStride || size * Type.BYTES_PER_ELEMENT;
    const out = new Type(a.count * size);
    const base = (v.byteOffset || 0) + (a.byteOffset || 0);
    for (let i = 0; i < a.count; i += 1) {
      const at = bin.byteOffset + base + i * stride;
      out.set(new Type(bin.buffer.slice(at, at + size * Type.BYTES_PER_ELEMENT)), i * size);
    }
    return out;
  };
  return { json, view, accessor };
}

// The rig's eyes (the mean of its eye-weighted vertices), its chin (the
// lowest head-weighted vertex) and its head joint's inverse bind matrix.
function rigLandmarks(file) {
  const { json, accessor } = readGlb(file);
  const primitive = json.meshes[0].primitives[0];
  const positions = accessor(primitive.attributes.POSITION);
  const joints = accessor(primitive.attributes.JOINTS_0);
  const weights = accessor(primitive.attributes.WEIGHTS_0);
  const skin = json.skins[0];
  const names = skin.joints.map((j) => json.nodes[j].name);
  const headJoint = names.indexOf("head");
  const eyesJoint = names.indexOf("eyes");
  const eyes = [0, 0, 0];
  let eyeCount = 0;
  let chin = Infinity;
  for (let v = 0; v < positions.length / 3; v += 1) {
    let best = 0;
    for (let k = 1; k < 4; k += 1) if (weights[v * 4 + k] > weights[v * 4 + best]) best = k;
    const joint = joints[v * 4 + best];
    if (joint === eyesJoint) {
      for (let k = 0; k < 3; k += 1) eyes[k] += positions[v * 3 + k];
      eyeCount += 1;
    }
    if (joint === headJoint) chin = Math.min(chin, positions[v * 3 + 1]);
  }
  const inverseBind = accessor(skin.inverseBindMatrices).slice(headJoint * 16, headJoint * 16 + 16);
  return { eyes: eyes.map((v) => v / eyeCount), chin, inverseBind };
}

// The front-most point of the mesh straight behind (x, y), looking along -Z.
function frontAt(positions, index, x, y) {
  let best = -Infinity;
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [index[t], index[t + 1], index[t + 2]].map((v) => [positions[v * 3], positions[v * 3 + 1], positions[v * 3 + 2]]);
    const d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
    if (Math.abs(d) < 1e-12) continue;
    const u = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / d;
    const w = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / d;
    if (u < 0 || w < 0 || u + w > 1) continue;
    best = Math.max(best, a[2] + u * (b[2] - a[2]) + w * (c[2] - a[2]));
  }
  if (!Number.isFinite(best)) throw new Error(`no surface at ${x}, ${y}`);
  return best;
}

const applyMatrix = (m, [x, y, z], w = 1) => [0, 1, 2].map((r) => m[r] * x + m[4 + r] * y + m[8 + r] * z + m[12 + r] * w);

function reencode(bytes, mime, size, out) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "head-"));
  const input = path.join(dir, mime === "image/png" ? "in.png" : "in.jpg");
  fs.writeFileSync(input, bytes);
  const output = path.join(dir, "out.jpg");
  execFileSync("convert", [input, "-resize", `${size}x${size}`, "-quality", out === "normal" ? "94" : "88", "-strip", output]);
  return fs.readFileSync(output);
}

function writeGlb(file, { positions, normals, uvs, index, images, eyes }) {
  const chunks = [];
  const bufferViews = [];
  let length = 0;
  const add = (bytes, target) => {
    // Typed arrays and Buffers alike, by their bytes.
    const raw = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const padded = Buffer.alloc(Math.ceil(raw.length / 4) * 4);
    raw.copy(padded);
    bufferViews.push({ buffer: 0, byteOffset: length, byteLength: raw.length, ...(target ? { target } : {}) });
    chunks.push(padded);
    length += padded.length;
    return bufferViews.length - 1;
  };
  const count = positions.length / 3;
  const min = [0, 1, 2].map((k) => Math.min(...positions.filter((_, i) => i % 3 === k)));
  const max = [0, 1, 2].map((k) => Math.max(...positions.filter((_, i) => i % 3 === k)));
  const indices = count < 65536 ? Uint16Array.from(index) : index;
  const accessors = [
    { bufferView: add(positions, 34962), componentType: 5126, count, type: "VEC3", min, max },
    { bufferView: add(normals, 34962), componentType: 5126, count, type: "VEC3" },
    { bufferView: add(uvs, 34962), componentType: 5126, count, type: "VEC2" },
    { bufferView: add(indices, 34963), componentType: indices instanceof Uint16Array ? 5123 : 5125, count: indices.length, type: "SCALAR" },
  ];
  const imageViews = ["baseColor", "normal", "metallicRoughness"].map((key) => add(images[key]));
  const json = {
    asset: { version: "2.0", generator: "vanta scripts/trimHead.js" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: "head", extras: { eyes } }],
    meshes: [{ name: "head", primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 }, indices: 3, material: 0 }] }],
    materials: [{
      name: "Skin",
      extras: { skin: true },
      pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicRoughnessTexture: { index: 2 }, metallicFactor: 0, roughnessFactor: 1 },
      normalTexture: { index: 1 },
    }],
    samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }],
    textures: [0, 1, 2].map((source) => ({ sampler: 0, source })),
    images: imageViews.map((bufferView) => ({ bufferView, mimeType: "image/jpeg" })),
    accessors,
    bufferViews,
    buffers: [{ byteLength: length }],
  };
  const jsonBytes = Buffer.from(JSON.stringify(json));
  const jsonPadded = Buffer.concat([jsonBytes, Buffer.alloc((4 - (jsonBytes.length % 4)) % 4, 0x20)]);
  const bin = Buffer.concat(chunks);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + jsonPadded.length + 8 + bin.length, 8);
  const chunk = (bytes, type) => {
    const h = Buffer.alloc(8);
    h.writeUInt32LE(bytes.length, 0);
    h.writeUInt32LE(type, 4);
    return Buffer.concat([h, bytes]);
  };
  fs.writeFileSync(file, Buffer.concat([header, chunk(jsonPadded, 0x4e4f534a), chunk(bin, 0x004e4942)]));
}

function main() {
  const [bustFile, role, landmarksFile] = process.argv.slice(2);
  if (!bustFile || !role || !landmarksFile) {
    console.error("usage: node scripts/trimHead.js <bust.glb> <role> <landmarks.json>");
    process.exit(2);
  }
  const root = path.join(__dirname, "..");
  const landmarks = JSON.parse(fs.readFileSync(landmarksFile, "utf8"));
  const rig = rigLandmarks(path.join(root, "games/folio/game/geo", `${role}.glb`));
  const bust = readGlb(bustFile);
  const primitive = bust.json.meshes[0].primitives[0];
  const positions = bust.accessor(primitive.attributes.POSITION);
  const normals = bust.accessor(primitive.attributes.NORMAL);
  const uvs = bust.accessor(primitive.attributes.TEXCOORD_0);
  const index = bust.accessor(primitive.indices);

  // The pupils on the front of the bust, then everything turned to face -Z.
  const turn = ([x, y, z]) => [-x, y, -z];
  const eyes = landmarks.eyes.map(([x, y]) => turn([x, y, frontAt(positions, index, x, y)]));
  const middle = [0, 1, 2].map((k) => (eyes[0][k] + eyes[1][k]) / 2);
  const { scale, offset } = fitHead({ eyes: rig.eyes, chin: rig.chin }, { eyes: middle, chin: landmarks.chin });
  const place = (p) => turn(p).map((v, k) => v * scale + offset[k]);

  const placed = new Float32Array(positions.length);
  for (let v = 0; v < positions.length / 3; v += 1) placed.set(place([positions[v * 3], positions[v * 3 + 1], positions[v * 3 + 2]]), v * 3);
  const cut = cutBelow(placed, index, rig.chin - CUT_BELOW_CHIN);

  // Into the head bone's space.
  const m = rig.inverseBind;
  const outPositions = new Float32Array(cut.vertices.length * 3);
  const outNormals = new Float32Array(cut.vertices.length * 3);
  const outUvs = new Float32Array(cut.vertices.length * 2);
  cut.vertices.forEach((v, i) => {
    outPositions.set(applyMatrix(m, [placed[v * 3], placed[v * 3 + 1], placed[v * 3 + 2]]), i * 3);
    const n = applyMatrix(m, turn([normals[v * 3], normals[v * 3 + 1], normals[v * 3 + 2]]), 0);
    const length = Math.hypot(...n) || 1;
    outNormals.set(n.map((c) => c / length), i * 3);
    outUvs.set([uvs[v * 2], uvs[v * 2 + 1]], i * 2);
  });
  const eyesInHead = eyes.map((e) => applyMatrix(m, e.map((c, k) => c * scale + offset[k])).map((c) => Number(c.toFixed(5))));

  const material = bust.json.materials[primitive.material];
  const image = (texture) => {
    const source = bust.json.textures[texture.index].source;
    const img = bust.json.images[source];
    return { bytes: bust.view(img.bufferView), mime: img.mimeType };
  };
  const pbr = material.pbrMetallicRoughness;
  const images = {
    baseColor: reencode(image(pbr.baseColorTexture).bytes, image(pbr.baseColorTexture).mime, TEXTURE.baseColor, "baseColor"),
    normal: reencode(image(material.normalTexture).bytes, image(material.normalTexture).mime, TEXTURE.normal, "normal"),
    metallicRoughness: reencode(image(pbr.metallicRoughnessTexture).bytes, image(pbr.metallicRoughnessTexture).mime, TEXTURE.metallicRoughness, "metallicRoughness"),
  };
  const out = path.join(root, "public/titanic/cast/heads", `${role}.glb`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  writeGlb(out, { positions: outPositions, normals: outNormals, uvs: outUvs, index: cut.index, images, eyes: eyesInHead });
  console.log(JSON.stringify({ role, scale: Number(scale.toFixed(4)), triangles: cut.index.length / 3, vertices: cut.vertices.length, eyes: eyesInHead, bytes: fs.statSync(out).size }));
}

main();
