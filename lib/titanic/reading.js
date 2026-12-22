// John reading the letter. A Name in October gave the band two clips, "play"
// and "idle", and both keep his violin at his chin. This makes a third from
// his idle clip, so he breathes and shifts as he did: the violin goes down
// under his right arm, the bow hangs from that hand, and he holds the letter
// up in his left with his head bent to it. Pure, so it is checked in node;
// lib/titanic/game.js makes the clip and the sheet.
//
// The model's space is the rig's: John faces -z, his left is -x, metres.

const { SCENE } = require("./band");

const sub = (a, b) => a.map((v, i) => v - b[i]);
const add = (a, b, s = 1) => a.map((v, i) => v + b[i] * s);
const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);
const length = (a) => Math.hypot(...a);
const unit = (a) => a.map((v) => v / length(a));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, t) => {
  const u = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return u * u * (3 - 2 * u);
};

// Quaternions, [x, y, z, w]: join(a, b) turns by b and then a.
const join = ([ax, ay, az, aw], [bx, by, bz, bw]) => [
  aw * bx + ax * bw + ay * bz - az * by,
  aw * by - ax * bz + ay * bw + az * bx,
  aw * bz + ax * by - ay * bx + az * bw,
  aw * bw - ax * bx - ay * by - az * bz,
];
const undo = ([x, y, z, w]) => [-x, -y, -z, w];
function turn(q, v) {
  const t = cross(q, v).map((c) => 2 * c);
  return add(add(v, t, q[3]), cross(q, t));
}
// The shortest turn from one direction to another.
function swing(from, to) {
  const [a, b] = [unit(from), unit(to)];
  const w = 1 + dot(a, b);
  if (w < 1e-6) throw new Error("swing: opposite directions");
  return unit([...cross(a, b), w]);
}
// The turn that takes x, y and z to these axes (orthogonal, right-handed).
function axes(x, y, z) {
  const trace = x[0] + y[1] + z[2];
  if (trace > 0) {
    const s = 2 * Math.sqrt(trace + 1);
    return [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4];
  }
  if (x[0] > y[1] && x[0] > z[2]) {
    const s = 2 * Math.sqrt(1 + x[0] - y[1] - z[2]);
    return [s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s];
  }
  if (y[1] > z[2]) {
    const s = 2 * Math.sqrt(1 + y[1] - x[0] - z[2]);
    return [(y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s];
  }
  const s = 2 * Math.sqrt(1 + z[2] - x[0] - y[1]);
  return [(z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s];
}
// Axes from the one that matters most and a second near its direction.
function facing(y, zNear) {
  const up = unit(y);
  const z = unit(add(zNear, up, -dot(zNear, up)));
  return axes(cross(up, z), up, z);
}
// Half of a turn: what a fold bone does at the elbow.
const halfway = ([x, y, z, w]) => (w < 0 ? unit([-x, -y, -z, 1 - w]) : unit([x, y, z, 1 + w]));

const place = (bone, point) => add(bone.position, turn(bone.quaternion, point));

// Every bone of a rig ({ name: { parent, position, quaternion } }) in the
// model's space.
function worldOf(rig) {
  const world = {};
  const find = (name) => {
    if (world[name]) return world[name];
    const { parent, position, quaternion } = rig[name];
    if (parent === null) world[name] = { position, quaternion };
    else {
      const above = find(parent);
      world[name] = { position: place(above, position), quaternion: unit(join(above.quaternion, quaternion)) };
    }
    return world[name];
  };
  Object.keys(rig).forEach(find);
  return world;
}

// The sheet: width and height, folded in three to go in a pocket.
const LETTER_SIZE = [0.13, 0.19];
const EYES = [0, 0.116, -0.098];

const POSE = {
  // Where the middle of the letter is.
  letter: [-0.02, 1.345, -0.455],
  // How far the sheet is turned in his hand, in radians.
  tilt: 0.1,
  // Where on the sheet he holds it (of its width and height from the
  // middle), and that point between his thumb and fingers.
  held: { at: [-0.24, -0.4], grip: [0.012, 0.088, -0.014] },
  // Which way his fingers point across the sheet: right and up.
  fingers: [0.42, 0.9],
  elbowL: [-0.75, -1, 0.15],
  // His right hand and elbow, and the bow hanging from it.
  handR: [0.29, 0.99, -0.22],
  elbowR: [1, -0.3, 0.75],
  bow: [0.12, -0.9, -0.36],
  // The violin: its end pin under his arm, its scroll ahead, strings out.
  violin: { pin: [0.25, 1.2, 0.02], along: [0.02, -0.2, -1], strings: [1, 0.2, 0] },
  // What he looks to after it: ahead of him, past the camera's shoulder.
  after: [-0.07, 1.49, -0.62],
  // How much of the way to the page his head bends; his eyes do the rest.
  bend: 0.8,
};
// He reads down the page, then looks up from it.
const READ_UNTIL = 2.9;
const LOOK_UP = 3.8;
const HEAD_KEYS = 24;

// His place in the clip: down the page and back for as long as the player has
// the letter open, then once through in the close-up.
function readingTime(phase, time) {
  if (phase === "quiet") return Math.min(time, SCENE.quiet - 0.001);
  const u = time % (2 * READ_UNTIL);
  return u < READ_UNTIL ? u : 2 * READ_UNTIL - u;
}

// An arm to a wrist, with the elbow toward `pole`: the arm keeps the twist it
// had, each bone swinging the shortest way.
function reach(world, side, wrist, pole) {
  const [arm, sleeve, hand] = ["arm", "sleeve", "hand"].map((bone) => world[bone + side]);
  const upper = length(sub(sleeve.position, arm.position));
  const lower = length(sub(hand.position, sleeve.position));
  const line = sub(wrist, arm.position);
  const distance = Math.min(length(line), (upper + lower) * 0.999);
  const ahead = unit(line);
  const out = unit(add(pole, ahead, -dot(pole, ahead)));
  const along = (upper * upper - lower * lower + distance * distance) / (2 * distance);
  const elbow = add(add(arm.position, ahead, along), out, Math.sqrt(Math.max(0, upper * upper - along * along)));
  const armTurn = swing(sub(sleeve.position, arm.position), sub(elbow, arm.position));
  const carried = turn(armTurn, sub(hand.position, sleeve.position));
  const sleeveTurn = join(swing(carried, sub(wrist, elbow)), armTurn);
  return { arm: unit(join(armTurn, arm.quaternion)), sleeve: unit(join(sleeveTurn, sleeve.quaternion)) };
}

// The clip, from his rig and his idle clip ({ duration, tracks: [{ name:
// "bone.property", times, values }] }), and the letter's place in his left
// hand. The sheet's writing faces its own +z.
function readingClip(rig, idle) {
  const start = Object.fromEntries(Object.entries(rig).map(([name, bone]) => [name, { ...bone }]));
  for (const { name, values } of idle.tracks) {
    const [bone, property] = name.split(".");
    if (property === "quaternion") start[bone].quaternion = unit(Array.from(values.slice(0, 4)));
    if (property === "position") start[bone].position = Array.from(values.slice(0, 3));
  }
  const world = worldOf(start);
  const chest = world.chest.quaternion;

  // The letter squarely to his eyes, once his head is bent.
  const look = (point) => {
    const forward = turn(world.head.quaternion, [0, 0, -1]);
    const whole = swing(forward, sub(point, place(world.head, EYES)));
    const part = unit([0, 1, 2, 3].map((i) => lerp(i === 3 ? 1 : 0, whole[i], POSE.bend)));
    return unit(join(part, world.head.quaternion));
  };
  const reader = { position: world.head.position, quaternion: look(POSE.letter) };
  const face = unit(sub(place(reader, EYES), POSE.letter));
  const level = unit(cross([0, 1, 0], face));
  const upright = cross(face, level);
  const [c, s] = [Math.cos(POSE.tilt), Math.sin(POSE.tilt)];
  const up = add(upright.map((v) => v * c), level, s);
  const right = cross(up, face);
  const sheet = { position: POSE.letter, quaternion: axes(right, up, face) };

  // His hand behind the sheet's lower corner, his thumb before it.
  const [fx, fy] = POSE.fingers;
  const fingers = add(right.map((v) => v * fx), up, fy);
  const handL = facing(fingers, face.map((v) => -v));
  const held = place(sheet, [POSE.held.at[0] * LETTER_SIZE[0], POSE.held.at[1] * LETTER_SIZE[1], 0]);
  const wristL = sub(held, turn(handL, POSE.held.grip));
  const left = reach(world, "L", wristL, POSE.elbowL);
  const arm = reach(world, "R", POSE.handR, POSE.elbowR);
  // The right hand keeps its grip on the bow; the bow turns in it.
  const handR = unit(join(join(arm.sleeve, undo(world.sleeveR.quaternion)), world.handR.quaternion));
  const bow = facing(POSE.bow, turn(world.bow.quaternion, [0, 0, 1]));
  const violin = facing(POSE.violin.along, POSE.violin.strings);

  const local = (above, q) => unit(join(undo(above), q));
  const sleeveL = local(left.arm, left.sleeve);
  const sleeveR = local(arm.arm, arm.sleeve);
  const posed = {
    "armL.quaternion": local(chest, left.arm),
    "foldL.quaternion": halfway(sleeveL),
    "sleeveL.quaternion": sleeveL,
    "handL.quaternion": local(left.sleeve, handL),
    "armR.quaternion": local(chest, arm.arm),
    "foldR.quaternion": halfway(sleeveR),
    "sleeveR.quaternion": sleeveR,
    "handR.quaternion": local(arm.sleeve, handR),
    "bow.quaternion": local(handR, bow),
    "body.quaternion": local(chest, violin),
    "body.position": turn(undo(chest), sub(POSE.violin.pin, world.chest.position)),
  };

  // Down the page and then up from it, past the letter.
  const times = Array.from({ length: HEAD_KEYS + 1 }, (_, i) => (idle.duration * i) / HEAD_KEYS);
  const aim = (t) => {
    const line = lerp(0.4, -0.3, smooth(0, READ_UNTIL, t)) * LETTER_SIZE[1];
    const page = place(sheet, [0, line, 0]);
    return add(page, sub(POSE.after, page), smooth(READ_UNTIL, LOOK_UP, t));
  };
  const head = { name: "head.quaternion", times, values: times.flatMap((t) => local(chest, look(aim(t)))) };

  const own = new Set([...Object.keys(posed), head.name]);
  return {
    name: "read",
    duration: idle.duration,
    tracks: [
      ...idle.tracks.filter((track) => !own.has(track.name)),
      ...Object.entries(posed).map(([name, value]) => ({ name, times: [0], values: value })),
      head,
    ],
    letter: { position: turn(undo(handL), sub(sheet.position, wristL)), quaternion: local(handL, sheet.quaternion) },
  };
}

// The sheet of paper: its written face and its back a hair apart, opened from
// two folds that still stand a little, and curling. Its picture (letterInk)
// has the face on the left and the back on the right, the top row first.
const CREASE = 0.16;
const CURL = 0.006;
function letterSheet() {
  const [w, h] = LETTER_SIZE;
  const [columns, rows] = [8, 12];
  const depth = (x, y) => {
    const third = h / 6;
    const fold = CREASE * (Math.abs(y) < third ? y : Math.sign(y) * (2 * third - Math.abs(y)));
    return fold + CURL * ((2 * x) / w) ** 2;
  };
  const positions = [], normals = [], uvs = [], index = [];
  for (const side of [1, -1]) {
    const first = positions.length / 3;
    for (let j = 0; j <= rows; j += 1) {
      for (let i = 0; i <= columns; i += 1) {
        const [x, y] = [(i / columns - 0.5) * w, (0.5 - j / rows) * h];
        const e = 1e-4;
        const normal = unit([-(depth(x + e, y) - depth(x - e, y)) / (2 * e), -(depth(x, y + e) - depth(x, y - e)) / (2 * e), 1]);
        positions.push(x, y, depth(x, y) + side * 1.5e-4);
        normals.push(...normal.map((v) => v * side));
        uvs.push((i / columns + (side > 0 ? 0 : 1)) / 2, j / rows);
        if (i === columns || j === rows) continue;
        const a = first + j * (columns + 1) + i, b = a + columns + 1;
        if (side > 0) index.push(a, b, a + 1, a + 1, b, b + 1);
        else index.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
  }
  return { positions, normals, uvs, index };
}

// The letter's own words as pen strokes (too small to read, but each line
// and word is where it is on the page), and the same showing faintly through
// the back. RGBA, sRGB.
const PAPER = [226, 214, 186];
const INK = [38, 34, 52];
function letterInk(text) {
  const [half, height] = [256, 374];
  const width = half * 2;
  const data = new Uint8Array(width * height * 4);
  const dark = new Float32Array(half * height);
  const lines = text.split("\n");
  const step = (height * 0.86) / Math.max(lines.length, 12);
  const longest = Math.max(30, ...lines.map((line) => line.length));
  const letter = (half * 0.84) / longest;
  const press = (x, y, amount) => {
    const [px, py] = [Math.round(x), Math.round(y)];
    if (px < 0 || py < 0 || px >= half || py >= height) return;
    dark[py * half + px] = Math.max(dark[py * half + px], amount);
  };
  lines.forEach((line, row) => {
    const base = height * 0.08 + step * (row + 0.6);
    [...line].forEach((character, k) => {
      if (character === " ") return;
      const code = character.charCodeAt(0);
      const tall = /[A-Zbdfhklt]/.test(character) ? 2 : /[gjpqy]/.test(character) ? -1.4 : 1;
      for (let s = 0; s <= 12; s += 1) {
        const u = s / 12;
        const y = base - Math.sin(u * Math.PI * (1 + (code % 3))) * step * 0.2 * tall;
        const x = half * 0.08 + (k + u) * letter + (base - y) * 0.3;
        press(x, y, 0.85);
        press(x, y + 1, 0.45);
      }
    });
  });
  for (let y = 0; y < height; y += 1) {
    // The two folds have worn a little.
    const fold = Math.min(Math.abs(y - height / 3), Math.abs(y - (2 * height) / 3)) < 1 ? 0.88 : 1;
    for (let x = 0; x < width; x += 1) {
      const ink = dark[y * half + (x % half)] * (x < half ? 1 : 0.3);
      for (let channel = 0; channel < 3; channel += 1) data[(y * width + x) * 4 + channel] = Math.round(lerp(PAPER[channel] * fold, INK[channel], ink));
      data[(y * width + x) * 4 + 3] = 255;
    }
  }
  return { data, width, height };
}

module.exports = { LETTER_SIZE, join, letterInk, letterSheet, place, readingClip, readingTime, turn, worldOf };
