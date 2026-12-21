// The pieces of the set the run moves, as A Name in October moves them
// (games/folio/game/world.gd _ready, build_people and update_ship): the
// steam valve's wheel and gauge, the crew gate, the line caught in the
// boat's falls, the band's folio stands, the steam blowing from the valve
// and the lamps' dips and failing. Pure, so it is checked in node;
// lib/titanic/game.js places the meshes (lib/titanic/ship.js PROPS) and
// hands Obscura the steam and the lamps' level.

const { BAND } = require("./band");

const PLACES = {
  Wheel: [3.77, 1.2, -27.45],
  Manometer: [3.859, 1.824, -27.857],
  Gate: [0.51, 0, -67.7],
  Line: [2.87, 0.01, -47.75],
};

// A stand 0.876 m before the second, third and fourth musicians, turned to
// face them; the second's is moved 0.47 m to starboard and the fourth's is
// lower.
const STANDS = [1, 2, 3].map((seat) => {
  const { position, yaw } = BAND[seat];
  return {
    position: [position[0] - 0.876 * Math.sin(yaw) + (seat === 1 ? 0.47 : 0), position[1], position[2] - 0.876 * Math.cos(yaw)],
    yaw: yaw + Math.PI,
    scaleY: seat === 3 ? 0.732 : 0.843,
  };
});

const lerp = (a, b, t) => a + (b - a) * t;

// The props' rotations (x, y, z) at time t, and whether the line shows.
function poses(t, { pressure = 0, gate = 0, saved = false } = {}) {
  return {
    Wheel: [pressure * 13.2, 0, 0],
    Manometer: [lerp(1.94, -2.13, pressure) + (0.033 * Math.sin(t * 29) + 0.021 * Math.cos(t * 19)) * (1 - pressure), 0, 0],
    Gate: [0, gate * 1.51, 0],
    Line: !saved,
  };
}

// The steam from the valve (world.gd's spray): twenty puffs streaming out
// over the rail from the broken pipe, shorter as the valve closes, seen
// while it blows and the eye is within 33 m. Obscura's lit motes: 8 floats
// each, (x, y, z, radius) and (albedo, opacity), as the Godot mist's
// colour and alpha; a mote's radius is half its billboard's mean size.
const AIR = [3.93, 0.776, -28.27];
const MIST = { albedo: [0.763, 0.894, 1], opacity: 0.18, count: 20 };
function steamMotes(t, pressure, eyeZ) {
  if (pressure >= 0.998 || Math.abs(eyeZ + 28) >= 33) return null;
  const motes = new Float32Array(MIST.count * 8);
  for (let i = 0; i < MIST.count; i += 1) {
    const f = ((t * (1.35 + (i % 3) * 0.129) + i * 0.337) % 1) * (1 - pressure * 0.88);
    motes.set([
      AIR[0] - 5.1 * f,
      AIR[1] + 1.54 * f * f + Math.sin(8 * f + i) * 0.23 * f,
      AIR[2] + 0.5 * Math.sin(9.2 * f + i * 2.18) * f,
      (1.63 + 2.46 * f + 1.81 + 2.29 * f) / 4,
      ...MIST.albedo,
      MIST.opacity,
    ], i * 8);
  }
  return motes;
}

// The deck lamps' level (world.gd's grid and surge): dipping under a blow
// to the ship, fading as the hymn ends, and failing in the blackout.
// Godot's brownout flicker (14 Hz) is left out: a flashing light.
const lampLevel = ({ blackout = 0, shake = 0, ending = 0 } = {}) => (1 - blackout) * (1 - 0.36 * shake) * (1 - ending * 0.61);

module.exports = { AIR, MIST, PLACES, STANDS, lampLevel, poses, steamMotes };
