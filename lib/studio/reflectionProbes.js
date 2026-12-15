// Where each room's reflection probe stands, which room a point belongs to,
// and how a reflected ray is corrected for the room's walls. Pure, so the
// shader in scene/roomProbes.js and these numbers can be checked in node.
//
// Every zone of the floor plan gets one probe. Its reflections are
// box-projected: the reflected ray is traced to the room's walls, floor
// and ceiling (an axis-aligned box), and the cube map is sampled toward
// that hit point from where the probe stood. So the window in the brass
// stays on the window wall as the visitor walks, instead of riding along.
//
// The nave is one open space from the archive glass to the Recording
// Studio's back wall, so its three zones share one box and differ only in
// where the probe stands. The side rooms are boxed by their wall faces.

const { OPENINGS, REST_ZONES, ROOM_PLANS, STUDIO, within } = require("./layout");

const ZONES = [...ROOM_PLANS.map((plan) => ({ ...plan, kind: "channel" })), ...REST_ZONES.map((zone) => ({ ...zone, kind: "rest" }))];

// Half the thickness of the interior walls (layout.WALLS are 0.24 m).
const HALF_WALL = 0.12;
// The nave partitions stand on x = ±3.5.
const NAVE_X = 3.5;

// Probe positions: eye height or a little above, clear of furniture, the
// pendants and the archive instrument, and off the axis of the doors.
const PROBE_AT = {
  writing: [-6.8, 1.6, -2.4],
  instruments: [-6.8, 1.6, 2.4],
  worlds: [7.9, 1.7, 3.6],
  art: [6.8, 1.6, -2.6],
  music: [-1.2, 1.7, 7.9],
  archive: [-2.4, 1.7, -6.4],
  // The original Hall probe, kept where it was.
  hall: [0, 1.75, 1.6],
};

const inNave = (zone) => zone.bounds.x[0] >= -NAVE_X && zone.bounds.x[1] <= NAVE_X;

// The reflection proxy: the wall faces around a zone.
function proxyBox(zone) {
  if (inNave(zone)) {
    return {
      min: [-NAVE_X + HALF_WALL, 0, STUDIO.bounds.z[0]],
      max: [NAVE_X - HALF_WALL, STUDIO.height, STUDIO.bounds.z[1]],
    };
  }
  const [x0, x1] = zone.bounds.x;
  const [z0, z1] = zone.bounds.z;
  // Exterior walls are already the zone's edge; interior ones are half a
  // wall in from it.
  const exteriorX = (x) => x === STUDIO.bounds.x[0] || x === STUDIO.bounds.x[1];
  const exteriorZ = (z) => z === STUDIO.bounds.z[0] || z === STUDIO.bounds.z[1];
  return {
    min: [exteriorX(x0) ? x0 : x0 + HALF_WALL, 0, exteriorZ(z0) ? z0 : z0 + HALF_WALL],
    max: [exteriorX(x1) ? x1 : x1 - HALF_WALL, STUDIO.height, exteriorZ(z1) ? z1 : z1 - HALF_WALL],
  };
}

const PROBES = ZONES.map((zone, index) => ({
  id: zone.id,
  index,
  kind: zone.kind,
  bounds: zone.bounds,
  position: PROBE_AT[zone.id],
  box: proxyBox(zone),
}));

const indexOf = (id) => PROBES.findIndex((probe) => probe.id === id);
const HALL = indexOf("hall");

// Openings between zones, where the two probes cross-fade. A doorway
// fades over a short distance either side; the nave's open seams, with no
// wall at all, fade over a longer one. `axis` names the direction the
// opening runs along, as in layout.OPENINGS: an opening along z sits in a
// wall at x = at.
const DOOR_FADE = 0.6;
const SEAM_FADE = 1.2;
const seam = (at, a, b) => ({ axis: "x", at, span: [-NAVE_X, NAVE_X], joins: [a, b], fade: SEAM_FADE });
const PORTALS = [
  ...OPENINGS.map((opening) => ({ ...opening, fade: DOOR_FADE })),
  seam(REST_ZONES.find((zone) => zone.id === "archive").bounds.z[1], "archive", "hall"),
  seam(ROOM_PLANS.find((zone) => zone.id === "music").bounds.z[0], "hall", "music"),
].map((portal) => ({ ...portal, zones: portal.joins.map(indexOf) }));

const clamp = (value, lo, hi) => Math.min(Math.max(value, lo), hi);

// The zone a point on the floor belongs to: channel rooms first, then the
// rest zones, the way layout.zoneAt reads it, after pulling stray points
// (the terrace, the far side of an exterior wall) back inside the studio.
function probeIndexAt(x, z) {
  const px = clamp(x, STUDIO.bounds.x[0], STUDIO.bounds.x[1]);
  const pz = clamp(z, STUDIO.bounds.z[0], STUDIO.bounds.z[1]);
  const channel = PROBES.findIndex((probe) => probe.kind === "channel" && within(probe.bounds, px, pz));
  if (channel >= 0) return channel;
  const rest = PROBES.findIndex((probe) => within(probe.bounds, px, pz));
  return rest >= 0 ? rest : HALL;
}

const smoothstep = (lo, hi, value) => {
  const t = clamp((value - lo) / (hi - lo), 0, 1);
  return t * t * (3 - 2 * t);
};

// How much of a neighbouring probe to mix in near an opening: one half on
// the opening's plane, none at `fade` metres from it, and nothing beside
// the opening, where a wall separates the two rooms.
function probeBlendAt(x, z) {
  const zone = probeIndexAt(x, z);
  let other = zone;
  let weight = 0;
  for (const portal of PORTALS) {
    const side = portal.zones.indexOf(zone);
    if (side < 0) continue;
    const across = portal.axis === "z" ? x : z;
    const along = portal.axis === "z" ? z : x;
    const outside = Math.max(portal.span[0] - along, along - portal.span[1], 0);
    const w = 0.5 * (1 - Math.min(Math.abs(across - portal.at) / portal.fade, 1)) * (1 - smoothstep(0, 0.35, outside));
    if (w > weight) {
      weight = w;
      other = portal.zones[1 - side];
    }
  }
  return { zone, other, weight };
}

// Trace a ray from a point inside the room to its box and return the
// direction from the probe to the hit: the direction to sample the cube
// in. Mirrors the GLSL in scene/roomProbes.js.
const EDGE = 0.02;
function boxProject(direction, position, probe) {
  const { min, max } = probe.box;
  const p = position.map((value, i) => clamp(value, min[i] + EDGE, max[i] - EDGE));
  let distance = Infinity;
  for (let i = 0; i < 3; i++) {
    const d = direction[i] >= 0 ? Math.max(Math.abs(direction[i]), 1e-5) : -Math.max(Math.abs(direction[i]), 1e-5);
    const far = Math.max((max[i] - p[i]) / d, (min[i] - p[i]) / d);
    distance = Math.min(distance, far);
  }
  return p.map((value, i) => value + direction[i] * distance - probe.position[i]);
}

module.exports = {
  DOOR_FADE,
  HALL,
  PORTALS,
  PROBES,
  SEAM_FADE,
  boxProject,
  probeBlendAt,
  probeIndexAt,
};
