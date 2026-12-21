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

module.exports = { BAND, JOHN, loadBand, playing };
