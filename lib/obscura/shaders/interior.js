// Rooms behind windows, by interior mapping (van Dongen 2008): a pane's
// fragment carries the eye's ray on through the glass into a box behind
// it and shows what the ray meets there, lit by a lamp under the ceiling,
// so each window shows a room in parallax without one being modelled.
//
// A pane carries, as its vertex colour, a seed, its width and height over
// 4 m, and the axis its wall runs along (1 x, 0.5 z, 0 none); its uvs are
// metres from its lower corner (lib/titanic/cabins.js makes both). By the
// seed its room is dark, or lit with the curtains drawn, parted on the
// middle half, or open. Light is in units of the material's emissive.

const INTERIOR = {
  // Metres: the room's floor `sill` below the pane's lower edge.
  room: { width: 2.6, height: 2.4, depth: 3.0, sill: 1.0 },
  shares: { dark: 0.45, drawn: 0.3, parted: 0.17, open: 0.08 },
  // The lamp hangs this far under the ceiling, half way back; its globe's
  // radius, and how bright the globe is. `light` is what it gives the back
  // wall facing it: set so an open window, seen from the deck, gives off
  // about 0.9 of what drawn curtains do (CABIN.levels in
  // lib/titanic/cabins.js, which the traced light assumes); at 1 a lit room
  // gave off 1.56 of it, and clipped to white.
  lamp: { drop: 0.25, radius: 0.07, globe: 30, light: 0.5 },
  // Parted curtains leave this share of the width open either side of the
  // middle: the middle half, so a central mullion does not hide it.
  parted: 0.25,
};

const f = (value) => (Number.isInteger(value) ? `${value}.0` : String(value));
const { room, shares, lamp, parted } = INTERIOR;

const INTERIOR_WGSL = /* wgsl */ `
const ROOM_WIDTH = ${f(room.width)};
const ROOM_HEIGHT = ${f(room.height)};
const ROOM_DEPTH = ${f(room.depth)};
const ROOM_SILL = ${f(room.sill)};
const ROOM_DARK = ${f(shares.dark)};
const ROOM_DRAWN = ${f(shares.dark + shares.drawn)};
const ROOM_PARTED = ${f(shares.dark + shares.drawn + shares.parted)};
const LAMP_DROP = ${f(lamp.drop)};
const LAMP_RADIUS = ${f(lamp.radius)};
const LAMP_GLOBE = ${f(lamp.globe)};
const LAMP_LIGHT = ${f(lamp.light)};
const PARTED = ${f(parted)};

// Light arriving at p, facing normal, from the room's lamp, over what the
// back wall facing it receives.
fn roomLamp(p: vec3f, normal: vec3f, lampAt: vec3f) -> f32 {
  let toLamp = lampAt - p;
  let d2 = max(dot(toLamp, toLamp), 0.01);
  let facing = max(dot(normal, toLamp * inverseSqrt(d2)), 0.0) / d2;
  let reference = 1.0 / ((ROOM_DEPTH - lampAt.z) * (ROOM_DEPTH - lampAt.z));
  return facing / reference;
}

// Painted panelling: a dado rail at 0.9 m, panels every 0.6 m along the
// wall, the lower panels darker.
fn roomWall(along: f32, up: f32) -> vec3f {
  var paint = select(vec3f(0.6, 0.55, 0.48), vec3f(0.78, 0.75, 0.68), up > 0.9);
  if (abs(up - 0.9) < 0.015) {
    paint *= 0.55;
  }
  if (abs(fract(along / 0.6 + 0.5) - 0.5) * 0.6 < 0.008) {
    paint *= 0.7;
  }
  return paint;
}

fn interiorRoom(world: vec3f, n: vec3f, uv: vec2f, pane: vec4f, curtain: f32) -> vec3f {
  let seed = pane.x;
  let width = pane.y * 4.0;
  let across = select(vec3f(0.0, 0.0, 1.0), vec3f(1.0, 0.0, 0.0), pane.w > 0.75);
  let outward = cross(across, vec3f(0.0, 1.0, 0.0));
  // The pane's thin edges are frame, not glass.
  if (abs(dot(n, outward)) < 0.9) {
    return vec3f(0.02);
  }
  let inward = -n;
  let view = normalize(world - frame.cameraPos.xyz);
  let d = vec3f(dot(view, across), view.y, dot(view, inward));
  if (d.z <= 1e-4) {
    return vec3f(0.02);
  }
  let o = vec3f(uv.x - width * 0.5, uv.y, 0.0);
  let halfWidth = max(ROOM_WIDTH, width + 0.6) * 0.5;
  let lo = vec3f(-halfWidth, -ROOM_SILL, 0.0);
  let hi = vec3f(halfWidth, ROOM_HEIGHT - ROOM_SILL, ROOM_DEPTH);
  let lit = seed >= ROOM_DARK;
  let brightness = select(0.0, 0.7 + 0.6 * fract(seed * 13.7), lit);
  let lampAt = vec3f(0.0, hi.y - LAMP_DROP, ROOM_DEPTH * 0.5);

  // Where the ray leaves the room's box.
  let safe = select(d, vec3f(1e-6), abs(d) < vec3f(1e-6));
  let bound = select(lo, hi, safe > vec3f(0.0));
  let exits = (bound - o) / safe;
  var t = exits.z;
  var normal = vec3f(0.0, 0.0, -1.0);
  var albedo = roomWall(o.x + d.x * t, o.y + d.y * t + ROOM_SILL);
  if (exits.x < t) {
    t = exits.x;
    normal = vec3f(-sign(d.x), 0.0, 0.0);
    albedo = roomWall(o.z + d.z * t, o.y + d.y * t + ROOM_SILL);
  }
  if (exits.y < t) {
    t = exits.y;
    if (d.y < 0.0) {
      normal = vec3f(0.0, 1.0, 0.0);
      albedo = vec3f(0.18, 0.05, 0.04);
    } else {
      normal = vec3f(0.0, -1.0, 0.0);
      albedo = vec3f(0.8, 0.78, 0.72);
    }
  }

  // A bed along one side wall, by the seed: linen on top, mahogany sides.
  let left = fract(seed * 7.13) < 0.5;
  let bedLo = vec3f(select(halfWidth - 0.85, -halfWidth, left), -ROOM_SILL, ROOM_DEPTH - 1.95);
  let bedHi = vec3f(select(halfWidth, -halfWidth + 0.85, left), -ROOM_SILL + 0.55, ROOM_DEPTH - 0.05);
  let t0 = (bedLo - o) / safe;
  let t1 = (bedHi - o) / safe;
  let nearT = min(t0, t1);
  let farT = max(t0, t1);
  let enter = max(max(nearT.x, nearT.y), nearT.z);
  let leave = min(min(farT.x, farT.y), farT.z);
  if (enter < leave && enter > 0.0 && enter < t) {
    t = enter;
    if (enter == nearT.y) {
      normal = vec3f(0.0, 1.0, 0.0);
      albedo = vec3f(0.72, 0.7, 0.64);
    } else if (enter == nearT.x) {
      normal = vec3f(-sign(d.x), 0.0, 0.0);
      albedo = vec3f(0.14, 0.08, 0.05);
    } else {
      normal = vec3f(0.0, 0.0, -1.0);
      albedo = vec3f(0.14, 0.08, 0.05);
    }
  }
  let p = o + d * t;
  var shown = albedo * (brightness * LAMP_LIGHT * (roomLamp(p, normal, lampAt) / 0.75 + 0.15) + 0.013);

  // The lamp's globe.
  let toGlobe = lampAt - o;
  let along = dot(toGlobe, d);
  let miss = dot(toGlobe, toGlobe) - along * along;
  if (lit && along > 0.0 && along < t && miss < LAMP_RADIUS * LAMP_RADIUS) {
    shown = vec3f(LAMP_GLOBE * brightness);
  }

  // Curtains just inside the glass: drawn, parted on the middle half, or
  // open; cloth lit from behind by the room, a little of the room through.
  var cover = 0.0;
  if (seed < ROOM_DRAWN) {
    cover = 1.0;
  } else if (seed < ROOM_PARTED) {
    cover = smoothstep(width * PARTED - 0.03, width * PARTED + 0.03, abs(o.x));
  }
  let cloth = vec3f(curtain * select(0.005, 0.85 * brightness, lit));
  return mix(shown, cloth + shown * 0.15, cover);
}
`;

module.exports = { INTERIOR, INTERIOR_WGSL };
