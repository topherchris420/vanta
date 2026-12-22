// The band by the first-class entrance, seated as A Name in October seats
// them (games/folio/game/world.gd): Godot's (x, s) along the deck is
// three's (x, 0.014, -s), and each turns by its angle about the vertical.
// John Law Hume, the violinist in the purple scarf, is the one the letter
// is for. Pure, so it is checked in node; lib/titanic/game.js loads the
// models and plays them.

const DEGREE = Math.PI / 180;
const FLOOR = 0.014;

const ROWS = [
  ["violin_scarf", 5.72, 103.54, 144],
  ["violin", 7.25, 103.43, 104],
  ["violin_lead", 4.43, 105.12, 154],
  ["cello", 8.72, 104.34, 103],
  ["cello_young", 6.13, 105.04, 158],
  ["bass", 8.83, 102.22, 128],
];

const BAND = ROWS.map(([role, x, s, angle]) => ({ role, position: [x, FLOOR, -s], yaw: angle * DEGREE }));
const JOHN = BAND[0];

// Each player's tempo (the Godot game's 0.894 to 1.091) and where in the
// tune they are when the deck opens: fixed per seat, so every visit and
// every check sees the same band.
function playing(index) {
  const hash = (n) => {
    const x = Math.sin((index + 1) * 12.9898 + n * 78.233) * 43758.5453;
    return x - Math.floor(x);
  };
  return { speed: 0.894 + hash(1) * (1.091 - 0.894), phase: hash(2) };
}

// Load and seat the band. `load(role)` resolves with a glTF ({ scene,
// animations }); `mixerFor(root, clips)` gives { mixer, actions } keyed by
// clip name. A musician whose model will not load is left out.
async function loadBand({ load, mixerFor }) {
  const results = await Promise.allSettled(BAND.map((seat) => load(seat.role)));
  const musicians = [];
  results.forEach((result, index) => {
    if (result.status !== "fulfilled") return;
    const seat = BAND[index];
    const root = result.value.scene;
    root.position.set(...seat.position);
    root.rotation.set(0, seat.yaw, 0);
    const { mixer, actions } = mixerFor(root, result.value.animations ?? []);
    musicians.push({ role: seat.role, seat: index, root, mixer, actions, ...playing(index) });
  });
  return { musicians };
}

// Giving John the letter, as the Godot game does: within REACH of him, hold
// for GIVE_SECONDS; let go, or step away, and the hold falls back.
const REACH = 2.24;
const GIVE_SECONDS = 0.89;
const FALL_BACK = 1.32;

const inReach = ([x, z]) => Math.hypot(x - JOHN.position[0], z - JOHN.position[2]) <= REACH;

function giveProgress(previous, { held, near, dt }) {
  if (held && near) return Math.min(1, previous + dt / GIVE_SECONDS);
  return Math.max(0, previous - dt * FALL_BACK);
}

// After the letter: a quiet beat on John's face as he reads it (new to this
// edition), then the hymn, a minute long, in the Godot game's shots.
const SCENE = { quiet: 4.0, hymn: 61 };

const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (t) => Math.min(1, Math.max(0, t));

// The way John faces: his model looks down its own -Z.
const FRONT = [-Math.sin(JOHN.yaw), -Math.cos(JOHN.yaw)];
const RIGHT = [-FRONT[1], FRONT[0]];
// Where his face is when the rig cannot be asked: the musicians stand
// about 1.75 m tall.
const FACE = [JOHN.position[0], 1.64, JOHN.position[2]];

// Close on John's face (`face`, from his head bone when there is one), a
// little to one side, easing in as he reads (lib/titanic/reading.js), with
// the top of the letter in the foot of the picture.
function reactionShot(t, { face = FACE } = {}) {
  const u = clamp01(t / SCENE.quiet);
  const ease = u * u * (3 - 2 * u);
  const distance = lerp(1.42, 1.29, ease);
  const side = lerp(0.22, 0.16, ease);
  const [x, y, z] = face;
  return {
    position: [x + FRONT[0] * distance + RIGHT[0] * side, y + 0.02, z + FRONT[1] * distance + RIGHT[1] * side],
    target: [x, y - lerp(0.02, 0.035, ease), z],
    fov: lerp(30, 28, ease),
  };
}

// The hymn's five shots (main.gd hymn_shot). With `still` (reduced motion)
// each shot holds its middle.
const HYMN_SHOTS = [
  { from: 0, to: 10.67, at: (u) => ({ position: [lerp(4.69, 3.11, u), lerp(1.44, 1.69, u), lerp(-102.16, -101.02, u)], target: [5.75, 1.438 - u * 0.196, -103.59], fov: 37 + u * 7.95 }) },
  { from: 10.67, to: 18.17, at: (q) => ({ position: [7.32 - q * 0.861, 1.235 + q * 0.254, -99.38 - q * 0.28], target: [8.48 - q * 0.365, 1.115, -102.8], fov: 41 - q * 5 }) },
  { from: 18.17, to: 27, at: (a) => ({ position: [3.38 - a * 1.39, 1.62 + a * 0.68, -99.64 - a * 0.65], target: [6.46, 1.16, -103.68], fov: 44 + a * 5 }) },
  { from: 27, to: 42, at: (u) => ({ position: [-9 - 16 * u, 3.7 + u * 9.6, -86 - u * 35], target: [6, 2.21, -106], fov: 53 }) },
  { from: 42, to: 60, at: (b) => ({ position: [-65 - b * 81, 23.7 - b * 1.4, -191 + b * 99], target: [12, 1.9, -86], fov: 49 + b * 9 }) },
];

function hymnShot(t, { still = false } = {}) {
  const shot = HYMN_SHOTS.find((candidate) => t < candidate.to) ?? HYMN_SHOTS[HYMN_SHOTS.length - 1];
  const u = still ? 0.5 : clamp01((t - shot.from) / (shot.to - shot.from));
  return shot.at(u);
}

// The band in the hymn (world.gd score_hymn): each comes in at its own
// time, the lead violin rests from 42.1 s and the rest from 58.38 s, and
// a player's bow slows and quickens a little through the verse. By seat.
const HYMN_ENTRANCES = [0, 1.76, 28.77, 1.76, 14.65, 10.61];
function hymnParts(t) {
  return HYMN_ENTRANCES.map((start, i) => {
    const end = i === 2 ? 42.1 : 58.38;
    const active = t >= start && t < end;
    return { clip: active ? "play" : "idle", speed: active ? 0.553 + 0.059 * Math.sin(t * 0.38 + i * 0.18) : 0.84 };
  });
}

// The run's brief (main.gd brief_shot): from over the sea to port, down to
// the boat deck abreast the first funnel, looking forward along the boats.
function briefShot(t) {
  const u = clamp01(t / 12.5);
  const a = u * u * (3 - 2 * u);
  return { position: [-131 + a * 108, 10.2 + a * 1.6, -163 + a * 138], target: [11, 2.3, -76], fov: 47 + a * 10 };
}

module.exports = { BAND, GIVE_SECONDS, JOHN, REACH, SCENE, briefShot, giveProgress, hymnParts, hymnShot, inReach, loadBand, playing, reactionShot };
