const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const { JOHN, SCENE, reactionShot } = require("../lib/titanic/band");
const reading = require("../lib/titanic/reading");

// John's own bones and idle clip, read from the model the game loads.
function john() {
  const data = fs.readFileSync(path.join(__dirname, "../public/titanic/cast/violin_scarf.glb"));
  const length = data.readUInt32LE(12);
  const gltf = JSON.parse(data.subarray(20, 20 + length));
  const bin = data.subarray(28 + length);
  const floats = (index) => {
    const accessor = gltf.accessors[index];
    const size = { SCALAR: 1, VEC3: 3, VEC4: 4 }[accessor.type];
    const at = (gltf.bufferViews[accessor.bufferView].byteOffset ?? 0) + (accessor.byteOffset ?? 0);
    return Array.from({ length: accessor.count * size }, (_, i) => bin.readFloatLE(at + i * 4));
  };
  const name = (node) => gltf.nodes[node].name.replace(".", "");
  const rig = {};
  gltf.nodes.forEach((node, index) => {
    if (node.mesh !== undefined) return;
    const parent = gltf.nodes.findIndex((other) => other.children?.includes(index));
    rig[name(index)] = { parent: parent < 0 ? null : name(parent), position: node.translation ?? [0, 0, 0], quaternion: node.rotation ?? [0, 0, 0, 1] };
  });
  const clip = gltf.animations.find((animation) => animation.name === "idle");
  const kinds = { translation: "position", rotation: "quaternion", scale: "scale" };
  const tracks = clip.channels.map(({ sampler, target }) => ({
    name: `${name(target.node)}.${kinds[target.path]}`,
    times: floats(clip.samplers[sampler].input),
    values: floats(clip.samplers[sampler].output),
  }));
  return { rig, idle: { tracks, duration: Math.max(...tracks.map((track) => track.times.at(-1))) } };
}

const sub = (a, b) => a.map((v, i) => v - b[i]);
const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);
const unit = (a) => a.map((v) => v / Math.hypot(...a));
const { rig, idle } = john();
const clip = reading.readingClip(rig, idle);

// The clip as it stands at time t: every bone in the model's space.
function stand(t) {
  const posed = structuredClone(rig);
  for (const { name, times, values } of clip.tracks) {
    const [bone, property] = name.split(".");
    if (property === "scale") continue;
    const size = values.length / times.length;
    let k = 0;
    while (k < times.length - 1 && times[k + 1] <= t) k += 1;
    posed[bone][property] = values.slice(k * size, k * size + size);
  }
  return reading.worldOf(posed);
}
const letterAt = (world) => ({
  centre: reading.place(world.handL, clip.letter.position),
  // The sheet stands along its own y and its writing faces its own +z.
  up: reading.turn(reading.join(world.handL.quaternion, clip.letter.quaternion), [0, 1, 0]),
  facing: reading.turn(reading.join(world.handL.quaternion, clip.letter.quaternion), [0, 0, 1]),
});
const EYES = [0, 0.116, -0.098];

test("the reading lasts as long as the quiet beat and moves only John's own bones", () => {
  assert.equal(clip.name, "read");
  assert.ok(Math.abs(clip.duration - SCENE.quiet) < 0.01, `${clip.duration} s`);
  for (const { name, times, values } of clip.tracks) {
    assert.ok(rig[name.split(".")[0]], name);
    assert.ok(times.length > 0 && values.every(Number.isFinite), name);
  }
  assert.equal(new Set(clip.tracks.map((track) => track.name)).size, clip.tracks.length, "one track for each thing that moves");
});

test("he holds the letter at reading distance, its writing to his eyes", () => {
  for (const t of [0, 1, 2, 3]) {
    const world = stand(t);
    const { centre, facing } = letterAt(world);
    const eyes = reading.place(world.head, EYES);
    const distance = Math.hypot(...sub(eyes, centre));
    assert.ok(distance > 0.3 && distance < 0.5, `${distance} m from his eyes`);
    assert.ok(dot(facing, unit(sub(eyes, centre))) > 0.9, "the writing faces him");
  }
});

test("his head is bent to the letter", () => {
  for (const t of [0, 1, 2]) {
    const world = stand(t);
    const gaze = reading.turn(world.head.quaternion, [0, 0, -1]);
    const off = Math.acos(dot(gaze, unit(sub(letterAt(world).centre, reading.place(world.head, EYES))))) * (180 / Math.PI);
    assert.ok(off < 18, `he looks ${off.toFixed(0)} degrees off the letter at ${t} s`);
    const down = Math.asin(-gaze[1]) * (180 / Math.PI);
    assert.ok(down > 18 && down < 40, `his head is bent ${down.toFixed(0)} degrees`);
  }
});

test("the violin is down under his right arm and the bow hangs from his hand", () => {
  const world = stand(1);
  // End pin to scroll, 0.593 m along the violin's own y.
  for (const y of [0, 0.3, 0.593]) {
    const [x, height] = reading.place(world.body, [0, y, 0]);
    assert.ok(height < 1.35, `the violin is at ${height.toFixed(2)} m`);
    assert.ok(x > 0.12, "on his right");
  }
  const tip = reading.place(world.bow, [0, 0.669, 0]);
  assert.ok(tip[1] < world.handR.position[1] - 0.4, "the bow points down");
  assert.ok(tip[1] > 0.05, "and is clear of the deck");
});

test("his arms keep their length and bend no further than an elbow does", () => {
  const world = stand(1);
  for (const side of ["L", "R"]) {
    const [shoulder, elbow, wrist] = ["arm", "sleeve", "hand"].map((bone) => world[bone + side].position);
    assert.ok(Math.abs(Math.hypot(...sub(elbow, shoulder)) - 0.323) < 0.002);
    assert.ok(Math.abs(Math.hypot(...sub(wrist, elbow)) - 0.277) < 0.002);
    const bend = Math.acos(dot(unit(sub(elbow, shoulder)), unit(sub(wrist, elbow)))) * (180 / Math.PI);
    assert.ok(bend > 5 && bend < 145, `${side} elbow bent ${bend.toFixed(0)} degrees`);
  }
});

test("the close-up holds his face, with the letter below it and never over it", () => {
  const cos = Math.cos(JOHN.yaw);
  const sin = Math.sin(JOHN.yaw);
  const onDeck = ([x, y, z]) => [JOHN.position[0] + x * cos + z * sin, JOHN.position[1] + y, JOHN.position[2] - x * sin + z * cos];
  for (const t of [0, 1, 2, 3, SCENE.quiet - 0.01]) {
    const world = stand(t);
    const shot = reactionShot(t, { face: onDeck(world.head.position) });
    const ahead = unit(sub(shot.target, shot.position));
    const right = unit([-ahead[2], 0, ahead[0]]);
    const up = [right[1] * ahead[2] - right[2] * ahead[1], right[2] * ahead[0] - right[0] * ahead[2], right[0] * ahead[1] - right[1] * ahead[0]];
    // -1 to 1 up and down the picture, inside its 2.39:1 bars.
    const half = (Math.tan((shot.fov * Math.PI) / 360) * (16 / 9)) / 2.39;
    const screen = (point) => {
      const d = sub(onDeck(point), shot.position);
      return [dot(d, right) / dot(d, ahead) / (half * 2.39), dot(d, up) / dot(d, ahead) / half];
    };
    const eyes = screen(reading.place(world.head, EYES));
    const chin = screen(reading.place(world.head, [0, 0.02, -0.09]));
    assert.ok(eyes[1] > 0 && eyes[1] < 0.85 && Math.abs(eyes[0]) < 0.5, `his eyes are at ${eyes}`);
    assert.ok(chin[1] > -0.8, `his chin is at ${chin}`);
    const letter = letterAt(world);
    const top = screen(letter.centre.map((v, i) => v + letter.up[i] * (reading.LETTER_SIZE[1] / 2)));
    assert.ok(top[1] > -0.95 && Math.abs(top[0]) < 0.9, `the letter shows, its top at ${top}`);
    assert.ok(top[1] < chin[1], `and stays below his chin (${top[1]} against ${chin[1]})`);
  }
});

test("near the end he looks up from the page", () => {
  const down = (t) => -reading.turn(stand(t).head.quaternion, [0, 0, -1])[1];
  assert.ok(down(1.5) > down(0) , "down the page as he reads");
  assert.ok(down(SCENE.quiet - 0.01) < down(2) - 0.1, "then up");
});

test("his place in the clip follows the scene: up and down the page behind the letter, once through the close-up", () => {
  assert.equal(reading.readingTime("quiet", 0), 0);
  assert.equal(reading.readingTime("quiet", 2.5), 2.5);
  // Past its end he stays looking up; the clip does not start again.
  assert.ok(reading.readingTime("quiet", 60) < clip.duration && reading.readingTime("quiet", 60) > clip.duration - 0.01);
  let last = reading.readingTime("letter", 0);
  for (let t = 0.05; t < 30; t += 0.05) {
    const next = reading.readingTime("letter", t);
    assert.ok(next >= 0 && next <= 2.9, `${next}`);
    assert.ok(Math.abs(next - last) < 0.051, "without a jump");
    last = next;
  }
});

test("the letter is a creased sheet with writing on the side he reads", () => {
  const sheet = reading.letterSheet();
  assert.equal(sheet.positions.length / 3, sheet.uvs.length / 2);
  assert.equal(sheet.positions.length, sheet.normals.length);
  assert.ok(Math.max(...sheet.index) < sheet.positions.length / 3);
  const [w, h] = reading.LETTER_SIZE;
  for (let i = 0; i < sheet.positions.length; i += 3) {
    assert.ok(Math.abs(sheet.positions[i]) <= w / 2 + 1e-6 && Math.abs(sheet.positions[i + 1]) <= h / 2 + 1e-6);
  }
  const ink = reading.letterInk("John,\n\n" + "On the eighth of October, Mary will have\n".repeat(10));
  assert.equal(ink.data.length, ink.width * ink.height * 4);
  const half = ink.width / 2;
  const mean = (from) => {
    let sum = 0;
    for (let y = 0; y < ink.height; y += 1) for (let x = from; x < from + half; x += 1) sum += ink.data[(y * ink.width + x) * 4];
    return sum / (half * ink.height);
  };
  // The left half is the written side, the right half its back.
  assert.ok(mean(0) < mean(half) - 2, "the ink is on one side and only shows faintly through the other");
});
