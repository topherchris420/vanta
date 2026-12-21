// The people on the boat deck in the run, as A Name in October places them
// (games/folio/game/world.gd build_people, build_debris and update_ship):
// passengers and crew frozen in fear along the port side, others running
// aft, the man caught in a boat's falls, the seaman at the gate, the two
// musicians carrying their folios, and five trunks that slide when the
// ship lurches. Godot's (x, s) along the deck is three's (x, -s). Pure, so
// it is checked in node; lib/titanic/game.js loads the models and draws.

const { BAND } = require("./band");

const DEG = Math.PI / 180;
const FLOOR = 0.014;

const ROLES = ["traveller", "steward", "lady_pearl", "passenger", "lady", "seaman", "lady_alt", "passenger_alt", "player", "concert"];

// A fixed pseudo-random number per row and use, in [0, 1): every visit sees
// the same crowd (the Godot game draws these at random).
function hash(index, n) {
  const x = Math.sin((index + 1) * 12.9898 + n * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

const place = (role, x, s, angle, scale = 1, pose = "fear") => ({ role, position: [x, FLOOR, -s], yaw: angle * DEG, scale, pose });

const PEOPLE = [
  ["steward", 1.92, 7, -32], ["lady", 5.1, 10.8, 72], ["traveller", 1.47, 12, 164],
  ["lady_alt", 4.36, 16.5, 85], ["passenger_alt", 4.28, 18.74, 143], ["lady_pearl", 0.86, 23.76, 37], ["seaman", 1.13, 26, -148],
  ["lady", 2.073, 31, 175], ["passenger", 6.1, 35.17, 22], ["steward", 1.46, 40, 81],
  ["passenger_alt", 7.02, 46, 95], ["lady_alt", 4.1, 48.14, 125], ["lady", 0.65, 50, 13],
  ["traveller", 1.04, 56, 94], ["seaman", 4.18, 55.1, -41], ["lady_alt", 0.81, 60.32, 198],
  ["lady_pearl", 4.44, 64.47, 119], ["lady_alt", 4.4, 71.5, 66], ["passenger_alt", 1.07, 76.2, 115],
  ["steward", 0.8, 80, 75], ["passenger", 4.18, 86.8, 159], ["lady_pearl", 0.8, 84.8, 81], ["traveller", 1.14, 93, 64],
  ["lady_alt", 0.93, 94.22, 29], ["seaman", 4.87, 98.6, 166], ["lady", 0.92, 99, 63],
  ["passenger_alt", 1.21, 107, -70], ["lady", 3.73, 110.3, 203], ["lady_pearl", 3.87, 108.83, 119],
  ["seaman", 2.25, 118.97, 215], ["passenger", 1.92, 117.64, -24], ["passenger_alt", 2.7, 119.4, 56],
  ["steward", 2.82, 125, 197], ["lady", 1.65, 125, 186], ["passenger", 2.57, 126.4, 182],
  ["passenger_alt", 3.39, 127, 196], ["passenger_alt", 1.7, 132, -60], ["seaman", 3.37, 138.2, 26],
].map(([role, x, s, angle], i) => place(role, x, s, angle, 0.916 + hash(i, 3) * (1.047 - 0.916)));

// The man whose foot is caught in the falls, and the seaman at the gate.
const TRAPPED = place("passenger", 2.87, 47.75, 157);
const GATE_MAN = place("seaman", 1.12, 68.9, 209);
// Two more musicians carry their folios. There was no deck piano.
const GUESTS = [place("player", 9.23, 101.36, 38, 0.976), place("concert", 7.66, 105.04, 132, 1.023)];

// Running aft from s0 to limit, at speed m/s, looping; `progress` is where
// in the loop each starts.
const RUNNERS = [
  ["lady_pearl", 2.73, 19, 1, 1.95], ["passenger", 3.21, 13, 2, 2.29], ["passenger_alt", 3.18, 27, 1, 2.1],
  ["lady", 3.17, 46, 30, 1.86], ["seaman", 3.67, 52, 36, 2.38], ["lady_alt", 3.69, 63, 48, 1.92],
  ["steward", 2.81, 66, 47, 2.26], ["passenger_alt", 2.98, 88, 69, 2.041], ["lady_pearl", 2.57, 80, 69, 1.77],
  ["lady", 3.07, 99, 77, 2.02], ["seaman", 2.47, 102.2, 91, 2.35], ["traveller", 2.62, 122, 101.5, 2.21],
].map(([role, x, s0, limit, speed], i) => ({ role, x, s0, limit, speed, progress: hash(i, 7), pose: "run", yaw: Math.PI }));

// Resting along the deck, and how far each slides forward to the rail.
const TRUNKS = [12.94, 33.94, 49.25, 71.91, 89.73].map((rest, i) => ({
  i,
  rest,
  x0: [4.25, 4.57, 5.39, 4.45, 4.42][i],
  clearance: [2.58, 5.47, 3.26, 4.97, 3.47][i],
}));

const FALLS_S = 47.75;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const lerp = (a, b, t) => a + (b - a) * t;

// A runner at time t: swaying a little about its line, stepping round the
// trapped man until he is freed. Out of range for the five metres it takes
// to come round again, and near the band once the run is nearly over
// (`progress` past 0.86).
function runnerAt(runner, t, { saved = false, progress = 0 } = {}) {
  const length = runner.s0 - runner.limit;
  const q = (t * runner.speed + length * runner.progress) % (length + 5);
  const s = runner.s0 - q;
  let x = runner.x + 0.147 * Math.sin(t * 1.81 + runner.limit);
  const fromFalls = Math.abs(s - FALLS_S);
  if (fromFalls < 2.35 && !saved) x += 1.86 * (1 - smoothstep(0.72, 2.35, fromFalls));
  return { x, z: -s, inRange: q < length && !(s > 96 && progress > 0.86) };
}

// A trunk starts to slide when the camera is 1 to 4 m short of it.
const trunkTrigger = (trunk, cameraZ) => {
  const d = trunk.rest + cameraZ;
  return d > 1 && d < 4;
};

// Where a trunk is `life` seconds after it starts to slide (0: at rest):
// across to the rail in 2.65 s, tipping as it goes, and a rebound.
function trunkPose(trunk, life) {
  const phase = clamp(life / 2.65, 0, 1);
  const f = phase * phase * (1.795 - 0.795 * phase);
  const tilt = Math.sin(phase * Math.PI);
  const yaw = lerp(0.04 * trunk.i - 0.09, 1.545 + 0.061 * Math.sin(trunk.i), f);
  const edge = Math.max(0, life - 2.65);
  const rebound = Math.sin(Math.min(edge * 8.2, Math.PI)) * 0.145;
  return {
    x: lerp(trunk.x0, 0.546, f) + rebound,
    y: 0.018 + tilt * Math.abs(Math.sin(life * 4.1)) * 0.092,
    z: -trunk.rest - f * trunk.clearance,
    pitch: 0.04 * Math.sin(life * 7) * tilt,
    yaw,
    roll: 0.073 * Math.cos(life * 5.7) * tilt + rebound * 0.61,
  };
}

// The freed man, `freedFor` seconds after the line is cut: running aft.
function trappedAt(freedFor) {
  const [x0, , z0] = TRAPPED.position;
  const step = 1.61 * freedFor;
  const x = Math.abs(3.84 - x0) <= step ? 3.84 : x0 + Math.sign(3.84 - x0) * step;
  const z = z0 + 2.15 * freedFor;
  return { x, z, inRange: z < -34 };
}

// The crowd's own clock (world.gd's ship_time), when each trunk started to
// slide (-1: at rest) and when the man in the falls was freed (-1: not).
// With no eye (eyeZ null) no trunk starts.
const createCrowd = () => ({ t: 0, trunks: TRUNKS.map(() => -1), freedAt: -1 });

function advanceCrowd(crowd, dt, { eyeZ, saved = false }) {
  crowd.t += dt;
  TRUNKS.forEach((trunk, i) => {
    if (crowd.trunks[i] < 0 && eyeZ !== null && trunkTrigger(trunk, eyeZ)) crowd.trunks[i] = crowd.t;
  });
  if (saved && crowd.freedAt < 0) crowd.freedAt = crowd.t;
  return crowd;
}

// Where the moving people and things are now: the runners, the trunks
// (with their life, -1 at rest, as lib/titanic/run.js reads them) and the
// man in the falls.
function crowdWorld(crowd, { saved = false, progress = 0 } = {}) {
  const runners = RUNNERS.map((runner, i) => ({ i, ...runnerAt(runner, crowd.t, { saved, progress }) }));
  const trunks = TRUNKS.map((trunk, i) => {
    const life = crowd.trunks[i] < 0 ? -1 : crowd.t - crowd.trunks[i];
    return { i, life, ...trunkPose(trunk, Math.max(0, life)) };
  });
  const [x0, , z0] = TRAPPED.position;
  const trapped = crowd.freedAt < 0 ? { x: x0, z: z0, inRange: true } : trappedAt(crowd.t - crowd.freedAt);
  return { runners, trunks, trapped };
}

// Everyone on deck the player is kept off (world.gd move_player): the
// people where they stand and the runners and the freed man while in
// range, 0.412 m; the band, 0.595 m.
function bodies(world) {
  const at = (row, gap) => ({ x: row.position[0], z: row.position[2], gap });
  return [
    ...PEOPLE.map((row) => at(row, 0.412)),
    ...world.runners.filter((r) => r.inRange).map((r) => ({ x: r.x, z: r.z, gap: 0.412 })),
    ...(world.trapped.inRange ? [{ x: world.trapped.x, z: world.trapped.z, gap: 0.412 }] : []),
    at(GATE_MAN, 0.412),
    ...GUESTS.map((row) => at(row, 0.412)),
    ...BAND.map((seat) => at(seat, 0.595)),
  ];
}

// Keep the player out of people (world.gd move_player): `people` is
// [{ x, z, gap }], gap 0.412 m, or 0.595 for the band.
function shove([x, z], people) {
  let px = x, pz = z;
  for (const person of people) {
    const qx = px - person.x;
    const qz = pz - person.z;
    const d2 = qx * qx + qz * qz;
    if (d2 < person.gap * person.gap && d2 > 1e-4) {
      const d = Math.sqrt(d2);
      px += (qx / d) * (person.gap - d);
      pz += (qz / d) * (person.gap - d);
    }
  }
  return [px, pz];
}

// The people nearest the eye as capsules for the traced lamp shadows
// (Obscura's bridge.capsules): 8 floats each, foot and head and radius.
function capsules(people, [ex, ez], max = 64) {
  if (!people.length) return null;
  const nearest = people
    .map((p) => ({ p, d: (p.x - ex) ** 2 + (p.z - ez) ** 2 }))
    .sort((a, b) => a.d - b.d)
    .slice(0, max);
  const data = new Float32Array(nearest.length * 8);
  nearest.forEach(({ p }, i) => {
    data.set([p.x, 0.15, p.z, 0.2, p.x, 1.55 * (p.scale ?? 1), p.z, 0], i * 8);
  });
  return data;
}

// Drawn within 45 m of the eye (79 m while the band plays the hymn).
const drawn = ([x, z], [ex, ez], { hymn = false } = {}) => (x - ex) ** 2 + (z - ez) ** 2 < (hymn ? 6200 : 2040);

// Load the crowd: each role's model once (`load(role)` resolves with a
// glTF), each person a `clone` of it with `mixerFor(root, clips)` giving
// { mixer, actions }. A role that will not load is left out.
async function loadCrowd({ load, clone, mixerFor }) {
  const results = await Promise.allSettled(ROLES.map((role) => load(role)));
  const models = new Map();
  results.forEach((result, i) => {
    if (result.status === "fulfilled") models.set(ROLES[i], result.value);
  });
  const rows = [
    ...PEOPLE.map((row) => ({ kind: "still", row })),
    ...RUNNERS.map((row) => ({ kind: "runner", row })),
    { kind: "trapped", row: TRAPPED },
    { kind: "gateMan", row: GATE_MAN },
    ...GUESTS.map((row) => ({ kind: "guest", row })),
  ];
  const people = [];
  rows.forEach(({ kind, row }, index) => {
    const model = models.get(row.role);
    if (!model) return;
    const root = clone(model.scene);
    const position = row.position ?? [row.x, FLOOR, -row.s0];
    root.position.set(...position);
    root.rotation.set(0, row.yaw, 0);
    root.scale.setScalar(row.scale ?? 1);
    const { mixer, actions } = mixerFor(root, model.animations ?? []);
    people.push({
      kind,
      row,
      role: row.role,
      root,
      mixer,
      actions,
      pose: row.pose,
      speed: 0.894 + hash(index, 11) * (1.091 - 0.894),
      phase: hash(index, 13),
    });
  });
  return { people };
}

module.exports = { GATE_MAN, GUESTS, PEOPLE, ROLES, RUNNERS, TRAPPED, TRUNKS, advanceCrowd, bodies, capsules, createCrowd, crowdWorld, drawn, loadCrowd, runnerAt, shove, trappedAt, trunkPose, trunkTrigger };
