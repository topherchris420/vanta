// The ship survey (survey.gd): twelve stations around the liner, each an
// orbit around a point of the exterior, browsed from the logbook. Godot's
// Vector3 positions are three's unchanged. Pure: the game reads pose().

const stop = (name, a, b, target, radius, angle, elevation, fov) => ({ name, lines: [a, b], target, radius, angle, elevation, fov });

const STOPS = [
  stop("The liner", "About 269 metres from stern to bow. The four funnels lean aft.", "Here the ship sits level, so you can follow the line of the decks.", [14, -1, -75], 193, 0.123, 0.231, 51),
  stop("The counter stern", "The liner was registered at Liverpool. Look at the two lines of yellow paint.", "The letters stood 18 inches high for the ship’s name and 12 for the port.", [14, -6.88, 58.86], 12.3, 1.49, 0.079, 46),
  stop("Docking bridge", "Look above the stern for a narrow raised platform.", "Telegraphs let the officers here communicate with the main bridge.", [14, -4.28, 47], 34, 1.035, 0.472, 48),
  stop("Boat station 16", "The even-numbered boats were on the port side. Number 16 was aft.", "The curved davits swung the boats out. The ropes were called falls.", [0.76, 1.27, -10.6], 12.6, -0.48, 0.367, 52),
  stop("Second class", "The aft entrance led to the second-class stairway.", "From here the letter travels forward, with the sea to your left.", [13.9, 1.38, -8.4], 21, 1.06, 0.507, 55),
  stop("The four funnels", "The forward three carried boiler exhaust. The fourth helped ventilate the ship.", "Steel stays transferred the loads to the decks below.", [14, 10.3, -79.6], 101, 0.615, 0.394, 53),
  stop("Standard compass", "A raised platform between the middle funnels carried the standard compass.", "Two parallel stairs linked it to the deck over the lounge.", [14, 4.32, -77.4], 14.3, 0.68, 0.407, 46),
  stop("First-class entrance", "Some accounts place the musicians near this entrance. Their exact positions", "are uncertain. The game stages the meeting outside, beneath the lamps.", [6, 1.97, -108.7], 14.1, 0.61, 0.327, 48),
  stop("The officers’ quarters", "Two collapsible lifeboats were stowed up on the roof. The bridge", "extended across the ship just ahead of these quarters.", [14, 1.98, -138], 37, -0.79, 0.555, 48),
  stop("The wireless aerial", "Wires ran high between the two masts. The wireless operators sent", "distress calls from a room close to the first funnel.", [14, 19, -128], 97, -0.94, 0.287, 49),
  stop("The forecastle", "Anchor gear and heavy chain occupied the raised forward deck.", "It was about 125 feet long. From here, look back along the ship.", [14, -5.27, -191], 35, -1.24, 0.584, 51),
  stop("The port bow", "Above the stockless anchor, the name follows the rise of the hull.", "The letters and the narrow stripe along the side were the same yellow.", [10.61, -9.09, -202.74], 15.25, -0.321, 0.104, 49),
];

// What the survey's panel says (paint()).
const UI = {
  brand: "VERS3DYNAMICS    /    SHIP SURVEY",
  prior: "Previous",
  next: "Next",
  reset: "Reset view",
  done: "Back to logbook",
  controls: {
    keys: "Drag to orbit    /    Wheel to zoom    /    Left and right to browse    /    Esc to return",
    touch: "Drag to orbit    /    Tap Next to change stations",
  },
};

// The camera turns down a little below the station (rotate_object_local).
const TILT = -0.055;
const FADE = 0.21;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const wrap = (i) => ((i % STOPS.length) + STOPS.length) % STOPS.length;

function change(sv, i, { calm = false } = {}) {
  sv.index = wrap(i);
  const q = STOPS[sv.index];
  sv.angle = q.angle;
  sv.elevation = q.elevation;
  sv.radius = q.radius;
  sv.fade = calm ? 0 : FADE;
  return sv;
}

function createSurvey({ calm = false } = {}) {
  return change({ index: 0, angle: 0, elevation: 0, radius: 0, fade: 0 }, 0, { calm });
}

const step = (sv, n, options) => change(sv, sv.index + n, options);

// Dragging: pixels of pointer movement.
function orbit(sv, dx, dy) {
  sv.angle -= dx * 0.005;
  sv.elevation = clamp(sv.elevation + dy * 0.004, 0.014, 1.413);
}

function zoom(sv, amount) {
  const r = STOPS[sv.index].radius;
  sv.radius = clamp(sv.radius * amount, r * 0.61, r * 1.36);
}

// Held keys: D/A turn, W/S lift, Up/Down zoom (survey.gd tick).
function tick(sv, dt, { left = false, right = false, up = false, down = false, closer = false, farther = false } = {}) {
  sv.angle += (Number(right) - Number(left)) * dt * 1.1;
  sv.elevation = clamp(sv.elevation + (Number(up) - Number(down)) * dt * 0.74, 0.014, 1.41);
  if (closer || farther) zoom(sv, 1 + dt * (Number(farther) - Number(closer)) * 0.73);
  sv.fade = Math.max(0, sv.fade - dt);
}

function pose(sv) {
  const q = STOPS[sv.index];
  const [x, y, z] = q.target;
  const c = Math.cos(sv.elevation);
  return {
    position: [x - sv.radius * Math.cos(sv.angle) * c, y + sv.radius * Math.sin(sv.elevation), z + sv.radius * Math.sin(sv.angle) * c],
    target: q.target,
    fov: q.fov,
    tilt: TILT,
  };
}

const pad = (n) => String(n).padStart(2, "0");
const label = (sv) => `EXTERIOR MODEL     /     ${pad(sv.index + 1)}     OF     ${pad(STOPS.length)}`;

module.exports = { FADE, STOPS, UI, change, createSurvey, label, orbit, pose, step, tick, zoom };
