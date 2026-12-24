// The light, in WGSL.
//
// Light adds. Twice as much from a lamp is twice as much everywhere it
// reaches, however many times it has bounced, and two lamps together are the
// sum of each alone. So the engine never solves for "the lighting": it solves
// seven problems that hardly change, one for each lamp, one for the sky in the
// windows and one for what burns in the room, each with that light alone at one
// unit. Every bounce is in the answer. A frame then mixes the seven by how
// bright the lights are at that instant, and a lamp that flares when its bell is struck is already in every
// reflection and on every wall, with nothing to wait for.
//
// The answers live on the surfaces themselves, as irradiance on patches of
// each bell (outside and inside the glass) and of the room. A patch moves with
// its bell, so what it has learned stays true while the bell swings.

const optics = require("./optics");
const { WALL } = require("./profiles");

const BELLS = 5;
const ROWS = 26;
const COLS = 24;
const FACE = 28;
const BASES = BELLS + 2;
const SIDE = ROWS * COLS;
const PATCHES = BELLS * 2 * SIDE + 6 * FACE * FACE;

const common = /* wgsl */ `
const PI = 3.14159265359;
const BELLS = ${BELLS}u;
const ROWS = ${ROWS}u;
const COLS = ${COLS}u;
const FACE = ${FACE}u;
const BASES = ${BASES}u;
const SKY = BELLS;
const HEARTH = BELLS + 1u;
const SIDE = ${SIDE}u;
const PATCHES = ${PATCHES}u;
const ROOM = ${BELLS * 2 * SIDE}u;

struct Bell {
  x: vec4f, y: vec4f, z: vec4f,        // its axes in the room; w: where its crown is
  lx: vec4f, ly: vec4f, lz: vec4f,     // the same, a frame ago
  hinge: vec4f, tongue: vec4f,         // tongue: which way it hangs, and how far
  lhinge: vec4f, ltongue: vec4f,
  cord: vec4f,                         // where it is tied, and the cord's radius
  absorb: vec4f,                       // by its coloured skin, per metre; w: what the opal inside gives back
  reflect: vec4f,                      // of a whole wall; w: pleats
  transmit: vec4f,                     // w: lobes it rings in
  body: vec4f,                         // floor, top and bottom of the glass, bulb
  lamp: vec4f,                         // the bulb's colour at one unit; w: its radius
  glow: vec4f,                         // what the air sees of it; w: how hard it rings
}
struct Frame {
  eye: vec4f, corner: vec4f, right: vec4f, down: vec4f,
  leye: vec4f, l0: vec4f, l1: vec4f, l2: vec4f,
  size: vec4f,                         // pixels, and one over them
  time: vec4f,                         // jitter in pixels, frame number, seconds
  look: vec4f,                         // exposure, brightest the screen goes, room, haze
  learn: vec4f,                        // furnace, share a bell's patch keeps, and a wall's, history kept
  room: vec4f,                         // half width, floor, ceiling, back wall
  more: vec4f,                         // front wall, sand radius, turn of the sand, pixel cone
  light: array<vec4f, ${BASES}>,
  sand: array<vec4f, ${BELLS}>,        // level, harmonic
  bells: array<Bell, ${BELLS}>,
}

@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var<storage, read> outline: array<vec4f>;
@group(0) @binding(2) var shape: texture_2d_array<f32>;
@group(0) @binding(3) var skin: texture_2d_array<f32>;
@group(0) @binding(4) var smooth_: sampler;

const DOMAIN_R = DOMAIN_RADIUS;
const DOMAIN_TOP = DOMAIN_TOP_Y;
const DOMAIN_TALL = DOMAIN_HEIGHT;

// Chance ------------------------------------------------------------------

fn hash(seed: u32) -> u32 {
  let state = seed * 747796405u + 2891336453u;
  let word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
  return (word >> 22u) ^ word;
}
fn chance_(bits: u32) -> f32 { return f32(bits >> 8u) / 16777216.0; }
// Two numbers that fill the square evenly as i counts up (Roberts' R2), from a
// start of their own for each seed.
fn even(seed: u32, i: u32) -> vec2f {
  let start = vec2f(chance_(hash(seed)), chance_(hash(seed ^ 0x9e3779b9u)));
  return fract(start + vec2f(0.7548776662, 0.5698402910) * f32(i % 65536u));
}
fn noise(p: vec3f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  let at = vec3u(vec3i(i) + vec3i(32768));
  var sum = 0.0;
  for (var c = 0u; c < 8u; c++) {
    let o = vec3u(c & 1u, (c >> 1u) & 1u, c >> 2u);
    let w = mix(1.0 - u, u, vec3f(o));
    sum += w.x * w.y * w.z * chance_(hash(at.x + o.x + hash(at.y + o.y + hash(at.z + o.z))));
  }
  return sum;
}

fn frameOf(n: vec3f) -> mat3x3f {
  let s = select(-1.0, 1.0, n.z >= 0.0);
  let a = -1.0 / (s + n.z);
  let b = n.x * n.y * a;
  return mat3x3f(vec3f(1.0 + s * n.x * n.x * a, s * b, -s * n.x), vec3f(b, s + n.y * n.y * a, -n.y), n);
}
fn cosineWay(n: vec3f, u: vec2f) -> vec3f {
  let r = sqrt(u.x);
  let a = 2.0 * PI * u.y;
  return frameOf(n) * vec3f(r * cos(a), r * sin(a), sqrt(max(0.0, 1.0 - u.x)));
}

// Shapes ------------------------------------------------------------------

struct Hit {
  t: f32,
  kind: u32,
  bell: u32,
  p: vec3f,       // in the bell's own frame, or the room's
  n: vec3f,       // in the room
  ring: f32,      // where in a pleat, -1 to 1
}
const NOTHING = 0u;
const GLASS = 1u;
const LINING = 2u;
const BRASS = 3u;
const LACQUER = 4u;
const TONGUE = 5u;
const WALLS = 6u;

fn intoBell(b: u32, v: vec3f) -> vec3f {
  return vec3f(dot(v, F.bells[b].x.xyz), dot(v, F.bells[b].y.xyz), dot(v, F.bells[b].z.xyz));
}
fn outOfBell(b: u32, v: vec3f) -> vec3f {
  return v.x * F.bells[b].x.xyz + v.y * F.bells[b].y.xyz + v.z * F.bells[b].z.xyz;
}
fn crown(b: u32) -> vec3f { return vec3f(F.bells[b].x.w, F.bells[b].y.w, F.bells[b].z.w); }
fn heart(b: u32) -> vec3f { return crown(b) + F.bells[b].y.xyz * F.bells[b].body.x * 0.5; }

fn domain(r: f32, y: f32) -> vec2f { return vec2f(r / DOMAIN_R, (DOMAIN_TOP - y) / DOMAIN_TALL); }

// Distance to the glass and to the metal of a bell. Away from the surface the
// spun outline is enough; close to it the pleats bend the outline in and out.
fn distances(b: u32, p: vec3f) -> vec2f {
  let r = length(p.xz);
  let plain = textureSampleLevel(shape, smooth_, domain(r, p.y), b, 0.0);
  let nearest = min(plain.x, plain.y);
  let depth = max(plain.z, plain.w);
  if (depth < 1e-5 || nearest > depth * 2.0 + 0.004) { return plain.xy - depth; }
  let ring = cos(F.bells[b].reflect.w * atan2(p.z, p.x));
  let glass = textureSampleLevel(shape, smooth_, domain(r - plain.z * ring, p.y), b, 0.0).x;
  let metal = textureSampleLevel(shape, smooth_, domain(r - plain.w * ring, p.y), b, 0.0).y;
  return vec2f(glass, metal) * 0.78;
}

const CLOSE = 0.00016;

// Walk a ray through the can the bell fits in. Returns how far, or -1.
fn walk(b: u32, ro: vec3f, rd: vec3f, limit: f32) -> f32 {
  let radius = DOMAIN_R * 0.985;
  let a = dot(rd.xz, rd.xz);
  let h = dot(ro.xz, rd.xz);
  let c = dot(ro.xz, ro.xz) - radius * radius;
  var near = 0.0;
  var far = limit;
  if (a > 1e-9) {
    let d = h * h - a * c;
    if (d < 0.0) { return -1.0; }
    let s = sqrt(d);
    near = max(near, (-h - s) / a);
    far = min(far, (-h + s) / a);
  } else if (c > 0.0) { return -1.0; }
  let inverse = 1.0 / select(rd.y, 1e-7, abs(rd.y) < 1e-7);
  let t0 = (F.bells[b].body.x - 0.001 - ro.y) * inverse;
  let t1 = (0.004 - ro.y) * inverse;
  near = max(near, min(t0, t1));
  far = min(far, max(t0, t1));
  var t = near;
  for (var i = 0; i < 72; i++) {
    if (t > far) { return -1.0; }
    let both = distances(b, ro + rd * t);
    let d = min(both.x, both.y);
    if (d < CLOSE) { return t; }
    t += d;
  }
  // Grazing: a ray that is still this close after so many steps is touching.
  return select(-1.0, t, min(distances(b, ro + rd * t).x, distances(b, ro + rd * t).y) < 0.0012);
}

fn misses(centre: vec3f, radius: f32, ro: vec3f, rd: vec3f, limit: f32) -> bool {
  let to = centre - ro;
  let along = dot(to, rd);
  let off = dot(to, to) - along * along;
  return off > radius * radius || along + radius < 0.0 || along - radius > limit;
}

const DROP = vec2f(0.015, 0.0215);
const ROD = 0.0017;

// The tongue is a rod with an egg on it, so it is solved rather than walked.
fn tongueAt(b: u32, ro: vec3f, rd: vec3f, limit: f32) -> f32 {
  let axis = F.bells[b].tongue.xyz;
  let middle = F.bells[b].hinge.xyz + axis * F.bells[b].tongue.w;
  if (misses(F.bells[b].hinge.xyz + axis * 0.04, 0.045, ro, rd, limit)) { return -1.0; }
  var best = -1.0;
  let q = ro - middle;
  let qa = dot(q, axis);
  let da = dot(rd, axis);
  let qs = vec4f((q - axis * qa) / DROP.x, qa / DROP.y);
  let ds = vec4f((rd - axis * da) / DROP.x, da / DROP.y);
  let a = dot(ds, ds);
  let h = dot(qs, ds);
  let d = h * h - a * (dot(qs, qs) - 1.0);
  if (d > 0.0) {
    let t = (-h - sqrt(d)) / a;
    if (t > 0.0 && t < limit) { best = t; }
  }
  let w = ro - F.bells[b].hinge.xyz;
  let wa = dot(w, axis);
  let wp = w - axis * wa;
  let dp = rd - axis * da;
  let ra = dot(dp, dp);
  let rh = dot(wp, dp);
  let rr = rh * rh - ra * (dot(wp, wp) - ROD * ROD);
  if (rr > 0.0 && ra > 1e-9) {
    let t = (-rh - sqrt(rr)) / ra;
    let along = wa + da * t;
    if (t > 0.0 && t < limit && along > 0.0 && along < F.bells[b].tongue.w && (best < 0.0 || t < best)) { best = t; }
  }
  return best;
}

struct Wall { t: f32, face: u32, uv: vec2f, n: vec3f }
fn wallAt(ro: vec3f, rd: vec3f) -> Wall {
  let low = vec3f(-F.room.x, F.room.y, F.room.w);
  let high = vec3f(F.room.x, F.room.z, F.more.x);
  let safe = select(rd, vec3f(1e-7), abs(rd) < vec3f(1e-7));
  let t = (select(low, high, safe > vec3f(0.0)) - ro) / safe;
  var wall: Wall;
  wall.t = min(t.x, min(t.y, t.z));
  let uvw = saturate((ro + rd * wall.t - low) / (high - low));
  if (t.x <= t.y && t.x <= t.z) {
    wall.face = select(0u, 1u, safe.x > 0.0); wall.uv = uvw.zy; wall.n = vec3f(-sign(safe.x), 0.0, 0.0);
  } else if (t.y <= t.z) {
    wall.face = select(2u, 3u, safe.y > 0.0); wall.uv = uvw.xz; wall.n = vec3f(0.0, -sign(safe.y), 0.0);
  } else {
    wall.face = select(4u, 5u, safe.z > 0.0); wall.uv = uvw.xy; wall.n = vec3f(0.0, 0.0, -sign(safe.z));
  }
  return wall;
}

fn describe(b: u32, ro: vec3f, rd: vec3f, t: f32) -> Hit {
  var hit: Hit;
  hit.t = t;
  hit.bell = b;
  let p = ro + rd * t;
  hit.p = p;
  let both = distances(b, p);
  let glass = both.x <= both.y;
  let r = max(length(p.xz), 1e-5);
  let out = p.xz / r;
  let depths = textureSampleLevel(shape, smooth_, domain(r, p.y), b, 0.0).zw;
  let depth = select(depths.y, depths.x, glass);
  let pleats = F.bells[b].reflect.w;
  let angle = pleats * atan2(p.z, p.x);
  hit.ring = cos(angle);
  let s = textureSampleLevel(skin, smooth_, domain(r - depth * hit.ring, p.y), b + select(BELLS, 0u, glass), 0.0);
  let around = depth * pleats * sin(angle) / r;
  let n = normalize(vec3f(s.y * (out.x - out.y * around), s.z, s.y * (out.y + out.x * around)));
  hit.n = outOfBell(b, n);
  if (glass) { hit.kind = select(LINING, GLASS, s.x > 0.0); }
  else { hit.kind = select(BRASS, LACQUER, s.x > 0.5); }
  return hit;
}

fn trace(ro: vec3f, rd: vec3f) -> Hit {
  let wall = wallAt(ro, rd);
  var best = wall.t;
  var bell = BELLS;
  var tongue = false;
  for (var b = 0u; b < BELLS; b++) {
    if (!misses(heart(b), 0.236, ro, rd, best)) {
      let t = walk(b, intoBell(b, ro - crown(b)), intoBell(b, rd), best);
      if (t >= 0.0 && t < best) { best = t; bell = b; tongue = false; }
    }
    let t = tongueAt(b, ro, rd, best);
    if (t >= 0.0) { best = t; bell = b; tongue = true; }
  }
  var hit: Hit;
  if (bell == BELLS) {
    hit.t = wall.t;
    hit.kind = WALLS;
    hit.bell = wall.face;
    hit.p = vec3f(wall.uv, 0.0);
    hit.n = wall.n;
    return hit;
  }
  if (tongue) {
    let p = ro + rd * best;
    let axis = F.bells[bell].tongue.xyz;
    let q = p - F.bells[bell].hinge.xyz;
    let along = dot(q, axis);
    let egg = q - axis * F.bells[bell].tongue.w;
    let ea = dot(egg, axis);
    hit.t = best;
    hit.kind = TONGUE;
    hit.bell = bell;
    hit.p = p;
    if (abs(ea) < DROP.y * 1.01) { hit.n = normalize((egg - axis * ea) / (DROP.x * DROP.x) + axis * ea / (DROP.y * DROP.y)); }
    else { hit.n = normalize(q - axis * along); }
    return hit;
  }
  return describe(bell, intoBell(bell, ro - crown(bell)), intoBell(bell, rd), best);
}

fn blocked(ro: vec3f, rd: vec3f, limit: f32) -> bool {
  for (var b = 0u; b < BELLS; b++) {
    if (!misses(heart(b), 0.236, ro, rd, limit) && walk(b, intoBell(b, ro - crown(b)), intoBell(b, rd), limit) >= 0.0) { return true; }
  }
  return false;
}

// The other lights --------------------------------------------------------
// Dusk through a tall window on your left, two slits of the same sky that run
// up the wall behind you and on across the ceiling, and a lamp standing behind a paper screen on your right. They are small
// and bright, which is what puts a hard glint on glass without washing the
// colour out of it, and one is cool and one is warm, which is what makes a
// round thing look round.

const SLIT = vec4f(1.3, 0.26, 0.3, 0.55);    // out from the middle, half width, sill, and where it ends overhead
const WIDE = vec4f(0.7, 0.7, 1.4, 2.8);     // middle of it, half width, sill, head
const PAPER = vec4f(0.3, 0.75, 0.3, 2.2);    // middle of it, half width, foot, head

fn sky(high: f32) -> vec3f {
  return mix(vec3f(7.4, 6.0, 4.5), vec3f(4.5, 5.2, 6.4), smoothstep(-0.1, 0.8, high));
}
// How much of a band, this far either side of its middle, a view this wide
// takes in: all of it when sharp, its fair share when blurred.
fn span(off: f32, half_: f32, blur: f32) -> f32 {
  return saturate((min(off + blur, half_) - max(off - blur, -half_)) / (2.0 * blur));
}
fn bars(gap: f32, width: f32, every: f32, blur: f32) -> f32 {
  return mix(smoothstep(width * 0.8, width * 1.2, gap), 1.0 - 2.0 * width / every, saturate(blur / every * 2.5 - 0.1));
}
// The blur is half the width of the cone a rough surface sees through, so a
// highlight is worked out rather than waited for.
// Along the slit, from its sill to the top of the wall and then towards you.
fn slitAt(p: vec3f, blur: f32, over: bool) -> vec3f {
  let wall = F.room.z - F.room.y - SLIT.z;
  let roof = F.more.x - SLIT.w;
  let long_ = select(wall, roof, over);
  let y = select(p.y - F.room.y - SLIT.z, F.more.x - p.z, over);
  let seen = span(abs(p.x) - SLIT.x, SLIT.y, blur) * span(y - long_ * 0.5, long_ * 0.5, blur);
  if (seen <= 0.0) { return vec3f(0.0); }
  let every = long_ / 4.0;
  let cross_ = abs(fract(y / every) - 0.5) * every;
  return sky(select(y / long_ * 0.8, 0.9, over)) * 2.2 * seen * bars(every * 0.5 - cross_, 0.014, every, blur);
}
fn wideAt(p: vec3f, blur: f32) -> vec3f {
  let tall = WIDE.w - WIDE.z;
  let x = p.z - WIDE.x;
  let y = p.y - F.room.y - WIDE.z;
  let seen = span(x, WIDE.y, blur) * span(y - tall * 0.5, tall * 0.5, blur);
  if (seen <= 0.0) { return vec3f(0.0); }
  let across_ = abs(x);
  let up = abs(fract(y / tall * 3.0 + 0.5) - 0.5) * tall / 3.0;
  return sky(y / tall) * 2.6 * seen * bars(across_, 0.02, WIDE.y * 2.0, blur) * bars(up, 0.016, tall / 3.0, blur);
}
fn paperAt(p: vec3f, blur: f32) -> vec3f {
  let tall = PAPER.w - PAPER.z;
  let x = p.z - PAPER.x;
  let y = p.y - F.room.y - PAPER.z;
  let seen = span(x, PAPER.y, blur) * span(y - tall * 0.5, tall * 0.5, blur);
  if (seen <= 0.0) { return vec3f(0.0); }
  // A lattice four across and six up, with a lamp standing behind the paper.
  let wide = PAPER.y * 0.5;
  let high = tall / 6.0;
  let across_ = abs(fract(x / wide + 0.5) - 0.5) * wide;
  let up = abs(fract(y / high + 0.5) - 0.5) * high;
  let from_ = vec2f(x / PAPER.y * 0.9, (y / tall - 0.42) * 1.5);
  return vec3f(7.0, 3.7, 1.45) * (0.32 + 1.0 * exp(-dot(from_, from_) * 2.6)) * seen
    * bars(across_, 0.009, wide, blur) * bars(up, 0.009, high, blur);
}
// The plate on the page glows, so it does here, from under the sand.
const EMBER = vec3f(0.9, 0.66, 0.42);
// It lies a little towards you from the row, where you can see it.
const PLATE = vec2f(0.0, 0.75);
// What a wall gives off by itself.
fn shining(face: u32, p: vec3f, blur: f32) -> vec3f {
  if (face == 5u || face == 3u) { return slitAt(p, blur, face == 3u); }
  if (face == 0u) { return wideAt(p, blur); }
  if (face == 1u) { return paperAt(p, blur); }
  return vec3f(0.0);
}
fn burning(face: u32) -> vec3f { return F.light[select(SKY, HEARTH, face == 1u)].rgb; }
struct Lamp { at: vec3f, n: vec3f, area: f32, face: u32 }
// A place on one of the four: the slits, upright and overhead, then the sides.
fn lampAt(i: u32, u: vec2f) -> Lamp {
  if (i < 2u) {
    let side = select(-1.0, 1.0, u.x > 0.5);
    let x = side * SLIT.x + (fract(u.x * 2.0) * 2.0 - 1.0) * SLIT.y;
    if (i == 0u) {
      return Lamp(vec3f(x, mix(F.room.y + SLIT.z, F.room.z, u.y), F.more.x), vec3f(0.0, 0.0, -1.0), 4.0 * SLIT.y * (F.room.z - F.room.y - SLIT.z), 5u);
    }
    return Lamp(vec3f(x, F.room.z, mix(SLIT.w, F.more.x, u.y)), vec3f(0.0, -1.0, 0.0), 4.0 * SLIT.y * (F.more.x - SLIT.w), 3u);
  }
  let side = f32(i % 2u) * 2.0 - 1.0;
  let it = select(PAPER, WIDE, i == 2u);
  return Lamp(vec3f(side * F.room.x, F.room.y + mix(it.z, it.w, u.y), it.x + (u.x * 2.0 - 1.0) * it.y),
    vec3f(-side, 0.0, 0.0), 2.0 * it.y * (it.w - it.z), i - 2u);
}

// Patches -----------------------------------------------------------------

struct Tap { i: vec4u, w: vec4f }

fn tapSide(b: u32, inside: bool, row: f32, turn: f32) -> Tap {
  let y = clamp(row, 0.0, f32(ROWS) - 1.0);
  let x = fract(turn / (2.0 * PI) + 1.0) * f32(COLS) - 0.5;
  let y0 = u32(y);
  let y1 = min(y0 + 1u, ROWS - 1u);
  let x0 = u32((i32(floor(x)) + i32(COLS)) % i32(COLS));
  let x1 = (x0 + 1u) % COLS;
  let f = vec2f(fract(x + 1.0), y - f32(y0));
  let start = (b * 2u + select(0u, 1u, inside)) * SIDE;
  return Tap(vec4u(start + y0 * COLS + x0, start + y0 * COLS + x1, start + y1 * COLS + x0, start + y1 * COLS + x1),
    vec4f((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y));
}
fn tapFace(face: u32, uv: vec2f) -> Tap {
  let at = clamp(uv * f32(FACE) - 0.5, vec2f(0.0), vec2f(f32(FACE) - 1.001));
  let i = vec2u(at);
  let f = fract(at);
  let start = ROOM + face * FACE * FACE + i.y * FACE + i.x;
  return Tap(vec4u(start, start + 1u, start + FACE, start + FACE + 1u),
    vec4f((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y));
}
// What falls on something round depends on which way it faces, so a pleat
// looks its light up by where its normal points.
fn outerTap(b: u32, p: vec3f, n: vec3f) -> Tap {
  let way = normalize(p.xz + vec2f(1e-6, 0.0)) * 0.12 + n.xz;
  return tapSide(b, false, p.y / F.bells[b].body.x * f32(ROWS) - 0.5, atan2(way.y, way.x));
}
fn innerTap(b: u32, p: vec3f) -> Tap {
  let body = F.bells[b].body;
  return tapSide(b, true, (p.y - body.y) / (body.z - body.y) * f32(ROWS) - 0.5, atan2(p.z, p.x));
}

const N = vec3f(0.166, 0.43, 1.5);
const K = vec3f(3.15, 2.455, 1.88);
// Fresnel's equations for a metal, whole.
fn metal(c: f32) -> vec3f {
  let c2 = c * c;
  let s2 = 1.0 - c2;
  let t0 = N * N - K * K - s2;
  let both = sqrt(t0 * t0 + 4.0 * N * N * K * K);
  let t1 = both + c2;
  let a = sqrt(max(vec3f(0.0), 0.5 * (both + t0)));
  let t2 = 2.0 * a * c;
  let rs = (t1 - t2) / (t1 + t2);
  let t3 = c2 * both + s2 * s2;
  let t4 = t2 * s2;
  return 0.5 * (rs + rs * (t3 - t4) / (t3 + t4));
}
// And for glass, or lacquer.
fn clear(c: f32, index: f32) -> f32 {
  let g = sqrt(index * index - 1.0 + c * c);
  let a = (g - c) / (g + c);
  let b = (c * (g + c) - 1.0) / (c * (g - c) + 1.0);
  return 0.5 * a * a * (1.0 + b * b);
}
const CASING = DOMAIN_CASING;
const OPAL_THROUGH = DOMAIN_OPAL;
const GILT_FACING = vec3f(0.941, 0.787, 0.387);

fn onPlate(uv: vec2f) -> bool {
  return distance(mix(vec2f(-F.room.x, F.room.w), vec2f(F.room.x, F.more.x), uv), PLATE) < F.more.y;
}
fn faceColour(face: u32, uv: vec2f) -> vec3f {
  if (face == 2u) { return select(vec3f(0.07, 0.056, 0.045), vec3f(0.2, 0.17, 0.12), onPlate(uv)); }
  if (face == 3u) { return vec3f(0.16, 0.125, 0.1); }
  if (face == 4u) { return vec3f(0.56, 0.49, 0.41); }
  return vec3f(0.25, 0.195, 0.16);
}
`;

const build = /* wgsl */ `
struct Loop { start: u32, count: u32, tag: u32, fluted: u32 }
struct Turned { size: vec4f, bell: vec4u }
@group(0) @binding(0) var<uniform> T: Turned;
@group(0) @binding(1) var<storage, read> points: array<vec4f>;
@group(0) @binding(2) var<storage, read> loops: array<Loop>;
@group(0) @binding(3) var<storage, read> pleats: array<vec4f>;
@group(0) @binding(4) var shapeOut: texture_storage_2d_array<rgba16float, write>;
@group(0) @binding(5) var skinOut: texture_storage_2d_array<rgba16float, write>;

// For every place beside the axis: how far to the nearest outline, whether it
// is inside one, and which way that outline faces there.
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(shapeOut);
  if (id.x >= size.x || id.y >= size.y) { return; }
  let uv = (vec2f(id.xy) + 0.5) / vec2f(size);
  let q = vec2f(uv.x * T.size.x, T.size.y - uv.y * T.size.z);
  var glass = 1.0;
  var metal = 1.0;
  var glassSkin = vec4f(1.0, 1.0, 0.0, 0.0);
  var metalSkin = vec4f(0.0, 1.0, 0.0, 0.0);
  for (var l = T.bell.y; l < T.bell.y + T.bell.z; l++) {
    let loop_ = loops[l];
    var best = 1e9;
    var inside = false;
    var normal = vec2f(1.0, 0.0);
    var outer = true;
    for (var i = 0u; i < loop_.count; i++) {
      let a = points[loop_.start + i];
      let b = points[loop_.start + (i + 1u) % loop_.count];
      let ab = b.xy - a.xy;
      let t = saturate(dot(q - a.xy, ab) / max(dot(ab, ab), 1e-14));
      let d = distance(q, a.xy + ab * t);
      if (d < best) { best = d; normal = mix(a.zw, b.zw, t); outer = i * 2u < loop_.count; }
      if ((a.y > q.y) != (b.y > q.y) && q.x < a.x + (q.y - a.y) / (b.y - a.y) * ab.x) { inside = !inside; }
    }
    let signed_ = select(best, -best, inside);
    let n = normalize(normal + vec2f(1e-7, 0.0));
    if (loop_.tag == 2u) {
      if (signed_ < glass) { glass = signed_; glassSkin = vec4f(select(-1.0, 1.0, outer), n, 0.0); }
    } else if (signed_ < metal) { metal = signed_; metalSkin = vec4f(f32(loop_.tag), n, f32(loop_.fluted)); }
  }
  let at = uv.y * T.size.w - 0.5;
  let low = u32(clamp(at, 0.0, T.size.w - 2.0));
  let depth = mix(pleats[T.bell.w + low], pleats[T.bell.w + low + 1u], saturate(at - f32(low))).xy;
  textureStore(shapeOut, id.xy, T.bell.x, vec4f(glass, metal, depth));
  textureStore(skinOut, id.xy, T.bell.x, glassSkin);
  textureStore(skinOut, id.xy, T.bell.x + ${BELLS}u, metalSkin);
}
`;

const gather = /* wgsl */ `
@group(1) @binding(0) var<storage, read_write> learned: array<vec4f>;
struct Pass { stride: u32, phase: u32, rays: u32, step: u32 }
@group(1) @binding(1) var<uniform> P: Pass;

fn known(tap: Tap, base: u32) -> vec3f {
  return learned[tap.i.x * BASES + base].rgb * tap.w.x + learned[tap.i.y * BASES + base].rgb * tap.w.y
    + learned[tap.i.z * BASES + base].rgb * tap.w.z + learned[tap.i.w * BASES + base].rgb * tap.w.w;
}

var<private> sum: array<vec3f, ${BASES}>;

// Add what leaves a surface towards the patch, for all seven lights at once.
fn take(hit: Hit, inside: bool, weight: f32) {
  if (F.learn.x > 0.5) {
    // The furnace: everything glows at a half and gives back a half.
    var tap: Tap;
    if (hit.kind == WALLS) { tap = tapFace(hit.bell, hit.p.xy); }
    else if (inside) { tap = innerTap(hit.bell, hit.p); }
    else if (hit.kind == TONGUE) { tap = tapSide(hit.bell, false, f32(ROWS) - 1.0, atan2(hit.n.z, hit.n.x)); }
    else { tap = outerTap(hit.bell, hit.p, intoBell(hit.bell, hit.n)); }
    sum[0] += weight * (0.5 + 0.5 * known(tap, 0u) / PI);
    return;
  }
  if (hit.kind == WALLS) {
    let tap = tapFace(hit.bell, hit.p.xy);
    let colour = faceColour(hit.bell, hit.p.xy) * weight / PI;
    for (var k = 0u; k < BASES; k++) { sum[k] += colour * known(tap, k); }
    if (hit.bell == 2u && onPlate(hit.p.xy)) { sum[HEARTH] += EMBER * weight; }
    return;
  }
  let b = hit.bell;
  if (inside) {
    let lit = innerTap(b, hit.p);
    if (hit.kind == LINING) {
      let behind = outerTap(b, hit.p, -intoBell(b, hit.n));
      let back = F.bells[b].absorb.w * weight / PI;
      let through = F.bells[b].transmit.rgb * weight / PI;
      for (var k = 0u; k < BASES; k++) { sum[k] += back * known(lit, k) + through * known(behind, k); }
    } else {
      let colour = GILT_FACING * weight * 0.6 / PI;
      for (var k = 0u; k < BASES; k++) { sum[k] += colour * known(lit, k); }
    }
    return;
  }
  if (hit.kind == TONGUE) {
    let tap = tapSide(b, false, f32(ROWS) - 1.0, atan2(hit.n.z, hit.n.x));
    for (var k = 0u; k < BASES; k++) { sum[k] += GILT_FACING * weight / PI * known(tap, k); }
    return;
  }
  let tap = outerTap(b, hit.p, intoBell(b, hit.n));
  if (hit.kind == GLASS || hit.kind == LINING) {
    let behind = innerTap(b, hit.p);
    let back = F.bells[b].reflect.rgb * weight / PI;
    let through = F.bells[b].transmit.rgb * weight / PI;
    for (var k = 0u; k < BASES; k++) { sum[k] += back * known(tap, k) + through * known(behind, k); }
  } else {
    let colour = select(GILT_FACING, vec3f(0.03), hit.kind == LACQUER) * weight / PI;
    for (var k = 0u; k < BASES; k++) { sum[k] += colour * known(tap, k); }
  }
}

@compute @workgroup_size(32) fn main(@builtin(global_invocation_id) id: vec3u) {
  let patch_ = id.x * P.stride + P.phase;
  if (patch_ >= PATCHES) { return; }
  let turn = P.step;
  let chance = even(hash(patch_ * 7u + 3u), turn);
  let furnace = F.learn.x > 0.5;
  for (var k = 0u; k < BASES; k++) { sum[k] = vec3f(0.0); }

  // Where the patch is, and which way it faces.
  var p: vec3f;
  var n: vec3f;
  var own = BELLS;
  var inside = false;
  if (patch_ < ROOM) {
    own = patch_ / (2u * SIDE);
    inside = (patch_ / SIDE) % 2u == 1u;
    let row = (patch_ % SIDE) / COLS;
    let angle = (f32(patch_ % COLS) + 0.5 + (chance.x - 0.5) * 0.9) / f32(COLS) * 2.0 * PI;
    let at = outline[(own * 2u + select(0u, 1u, inside)) * ROWS + row];
    let local = vec3f(at.x * cos(angle), at.y, at.x * sin(angle));
    let facing = normalize(vec3f(at.z * cos(angle), at.w, at.z * sin(angle)));
    p = crown(own) + outOfBell(own, local + facing * select(0.0042, 0.0032, inside));
    n = outOfBell(own, facing);
    if (inside && !furnace) {
      // The bulb is a glowing ball in full view of the lining, so its light is
      // a solid angle and needs no luck.
      let to = vec3f(0.0, F.bells[own].body.w, 0.0) - local;
      let far = dot(to, to);
      let radius = F.bells[own].lamp.w;
      sum[own] += PI * F.bells[own].lamp.rgb * radius * radius / far * max(0.0, dot(facing, to) / sqrt(far));
    }
  } else {
    let i = patch_ - ROOM;
    let face = i / (FACE * FACE);
    let uv = (vec2f(f32(i % FACE), f32((i / FACE) % FACE)) + 0.5 + (chance - 0.5) * 0.9) / f32(FACE);
    let low = vec3f(-F.room.x, F.room.y, F.room.w);
    let high = vec3f(F.room.x, F.room.z, F.more.x);
    let end = f32(face % 2u);
    if (face < 2u) { p = mix(low, high, vec3f(end, uv.y, uv.x)); n = vec3f(1.0 - 2.0 * end, 0.0, 0.0); }
    else if (face < 4u) { p = mix(low, high, vec3f(uv.x, end, uv.y)); n = vec3f(0.0, 1.0 - 2.0 * end, 0.0); }
    else { p = mix(low, high, vec3f(uv, end)); n = vec3f(0.0, 0.0, 1.0 - 2.0 * end); }
    p += n * 0.002;
  }

  // Rays in every direction it can see, thickest where they count most.
  let share = PI / f32(P.rays);
  for (var r = 0u; r < P.rays; r++) {
    let way = cosineWay(n, even(hash(patch_ * 31u + 11u), turn * P.rays + r));
    let hit = trace(p, way);
    // Other bells are looked for by name below.
    if (hit.kind != WALLS && hit.bell != own) { continue; }
    take(hit, inside, share);
  }

  if (!inside) {
    // A bell across the room is easy to miss, so aim a ray at each: anywhere
    // within the cone it fills, weighed by how wide that cone is.
    for (var b = 0u; b < BELLS; b++) {
      if (b == own) { continue; }
      let to = heart(b) - p;
      let far = length(to);
      let rim = 0.236 / far;
      if (dot(to, n) < -0.236) { continue; }
      let edge = select(sqrt(1.0 - rim * rim), -1.0, rim >= 1.0);
      let u = even(hash(patch_ * 131u + b * 17u + 5u), turn);
      let c = 1.0 - u.x * (1.0 - edge);
      let s = sqrt(max(0.0, 1.0 - c * c));
      let way = frameOf(to / far) * vec3f(s * cos(2.0 * PI * u.y), s * sin(2.0 * PI * u.y), c);
      let facing = dot(way, n);
      if (facing <= 0.0) { continue; }
      let hit = trace(p, way);
      if (hit.kind == WALLS || hit.bell != b) { continue; }
      take(hit, false, facing * 2.0 * PI * (1.0 - edge));
    }
    if (!furnace) {
      for (var w = 0u; w < 4u; w++) {
        let lamp = lampAt(w, even(hash(patch_ * 57u + w * 91u + 7u), turn));
        let to = lamp.at + lamp.n * 0.001 - p;
        let far = dot(to, to);
        let way = to / sqrt(far);
        let here = dot(way, n);
        let there = -dot(way, lamp.n);
        if (here <= 0.0 || there <= 0.0 || blocked(p, way, sqrt(far))) { continue; }
        sum[select(SKY, HEARTH, lamp.face == 1u)] += shining(lamp.face, lamp.at, 0.004) * here * there * lamp.area / max(far, 0.04);
      }
    }
  }
  for (var k = 0u; k < BASES; k++) {
    let at = patch_ * BASES + k;
    learned[at] = vec4f(mix(sum[k], learned[at].rgb, select(F.learn.y, F.learn.z, patch_ >= ROOM)), 1.0);
  }
}
`;

const settle = /* wgsl */ `
@group(1) @binding(0) var<storage, read_write> learned: array<vec4f>;
@group(1) @binding(2) var<storage, read_write> lit: array<vec4f>;
fn mixed(i: u32) -> vec3f {
  var all = vec3f(0.0);
  for (var k = 0u; k < BASES; k++) { all += learned[i * BASES + k].rgb * F.light[k].rgb; }
  return all;
}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= PATCHES) { return; }
  if (id.x < ROOM) { lit[id.x] = vec4f(mixed(id.x), 1.0); return; }
  // Light on a flat wall is smooth, so neighbours can share what they know.
  let i = id.x - ROOM;
  let face = i / (FACE * FACE);
  let here = vec2i(i32(i % FACE), i32((i / FACE) % FACE));
  var all = vec3f(0.0);
  var share = 0.0;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let at = here + vec2i(x, y);
      if (any(at < vec2i(0)) || any(at >= vec2i(i32(FACE)))) { continue; }
      let w = f32((2 - abs(x)) * (2 - abs(y)));
      all += mixed(ROOM + face * FACE * FACE + u32(at.y) * FACE + u32(at.x)) * w;
      share += w;
    }
  }
  lit[id.x] = vec4f(all / share, 1.0);
}
`;

const screen = /* wgsl */ `
struct Corner { @builtin(position) at: vec4f, @location(0) uv: vec2f }
@vertex fn cover(@builtin(vertex_index) i: u32) -> Corner {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return Corner(vec4f(p * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0), 0.0, 1.0), p);
}
`;

const draw = /* wgsl */ `
@group(1) @binding(0) var<storage, read> lit: array<vec4f>;
@group(1) @binding(1) var<storage, read> figure: array<f32>;

struct Out { @location(0) colour: vec4f, @location(1) moved: vec4f }

fn falling(tap: Tap) -> vec3f {
  return lit[tap.i.x].rgb * tap.w.x + lit[tap.i.y].rgb * tap.w.y + lit[tap.i.z].rgb * tap.w.z + lit[tap.i.w].rgb * tap.w.w;
}

// A facet a polished surface would show this eye (Dupuy and Benyoub 2023).
fn facet(n: vec3f, to: vec3f, rough: f32, u: vec2f) -> vec3f {
  let m = frameOf(n);
  let view = normalize((to * m) * vec3f(rough, rough, 1.0));
  let turn = 2.0 * PI * u.x;
  let z = (1.0 - u.y) * (1.0 + view.z) - view.z;
  let s = sqrt(saturate(1.0 - z * z));
  let h = vec3f(s * cos(turn), s * sin(turn), z) + view;
  return m * normalize(vec3f(h.xy * rough, max(1e-6, h.z)));
}
fn shadowing(c: f32, rough: f32) -> f32 {
  let a = rough * rough;
  return 2.0 * c / (c + sqrt(a + (1.0 - a) * c * c));
}

// The sand lies where the plate is still.
fn sandAt(p: vec2f) -> f32 {
  let r = length(p) / F.more.y;
  if (r > 0.985) { return 0.0; }
  let angle = atan2(p.y, p.x) + F.more.z;
  let x = r * 255.0;
  let i = u32(x);
  var wave = 0.0;
  for (var b = 0u; b < BELLS; b++) {
    let value = mix(figure[b * 256u + i], figure[b * 256u + min(i + 1u, 255u)], fract(x));
    wave += F.sand[b].x * value * cos(F.sand[b].y * angle);
  }
  return exp(-wave * wave * 90.0) * smoothstep(0.985, 0.95, r);
}

struct Surface { glow: vec3f, mirror: vec3f, rough: f32, n: vec3f }

// Limewash: cloudy from across the room and gritty up close.
fn plaster(p: vec3f) -> f32 {
  return noise(p * 1.9) * 0.3 + noise(p * 5.3) * 0.24 + noise(p * 15.0) * 0.18 + noise(p * 47.0) * 0.14 + noise(p * 210.0) * 0.14;
}

fn wallLook(hit: Hit, p: vec3f, to: vec3f, reach: f32, blur: f32) -> Surface {
  var s: Surface;
  s.n = hit.n;
  s.rough = 1.0;
  let light = falling(tapFace(hit.bell, hit.p.xy)) / PI;
  let ember = EMBER * F.light[HEARTH].rgb;
  s.glow = shining(hit.bell, p, blur) * burning(hit.bell);
  if (hit.bell == 2u) {
    let on = distance(p.xz, PLATE) < F.more.y;
    if (on) {
      // Black lacquer, with sand on it.
      let near = exp(-reach * 0.35);
      let heap = sandAt(p.xz - PLATE);
      let grain = noise(vec3f(p.xz * 900.0, 1.0));
      let cover = mix(heap, smoothstep(0.98 - heap, 1.02 - heap * 0.7, grain), near) * smoothstep(0.02, 0.2, heap);
      s.glow = vec3f(0.72, 0.6, 0.44) * (0.7 + 0.6 * grain) * cover * light + ember * cover * 2.6;
      s.glow = mix(s.glow, ember + vec3f(0.2, 0.17, 0.12) * light, saturate(blur * 3.0));
      s.mirror = vec3f(clear(max(dot(hit.n, to), 0.02), 1.55)) * (1.0 - cover);
      s.rough = 0.004;
    } else {
      let board = p.x * 5.0;
      let wood = noise(vec3f(p.x * 60.0, p.z * 2.2, floor(board))) * 0.6 + noise(vec3f(p.x * 220.0, p.z * 5.0, 3.0)) * 0.4;
      let gap = smoothstep(0.0, 0.02, abs(fract(board) - 0.5) * -1.0 + 0.5);
      s.glow = vec3f(0.062, 0.045, 0.033) * (0.45 + wood) * gap * light;
      s.n = normalize(hit.n + vec3f((wood - 0.5) * 0.02, 0.0, (noise(p * 14.0) - 0.5) * 0.012));
      s.mirror = vec3f(clear(max(dot(hit.n, to), 0.02), 1.5)) * (0.55 + 0.45 * wood) * gap;
      s.rough = 0.05;
    }
    return s;
  }
  s.glow += faceColour(hit.bell, hit.p.xy) * (0.7 + 0.6 * plaster(p)) * light;
  return s;
}

fn look(hit: Hit, p: vec3f, to: vec3f, u: vec2f, close: f32) -> Surface {
  var s: Surface;
  let b = hit.bell;
  if (hit.kind == TONGUE) {
    s.n = hit.n;
    s.rough = 0.045;
    s.mirror = metal(saturate(dot(hit.n, to)));
    return s;
  }
  let own = intoBell(b, hit.n);
  // Nothing made by hand is quite true.
  let q = hit.p * 38.0 + vec3f(f32(b) * 17.0);
  let wander = vec3f(noise(q), noise(q + 31.7), noise(q + 77.1)) - 0.5;
  let round = atan2(hit.p.z, hit.p.x);
  // A ringing bell moves far too fast to see. What shows is its reflections
  // smearing where the metal and glass travel most, and holding still along
  // the lines between.
  let ringing = F.bells[b].glow.w * abs(cos(F.bells[b].transmit.w * round));
  // How open the place is: is there anything within a finger's width?
  let open = saturate(min(distances(b, hit.p + own * 0.009).x, distances(b, hit.p + own * 0.009).y) / 0.0072);
  let light = falling(outerTap(b, hit.p, own)) * (0.25 + 0.75 * open);
  if (hit.kind == GLASS || hit.kind == LINING) {
    // A clear coloured skin over white opal, pooled a little in the pleats.
    // Light off the opal has been through it twice, the lamp's only once.
    let opal = F.bells[b].absorb.w;
    let once = exp(-F.bells[b].absorb.rgb * CASING * (1.0 - 0.2 * hit.ring));
    let within = falling(innerTap(b, hit.p));
    s.n = normalize(hit.n + outOfBell(b, wander) * 0.05);
    s.rough = 0.0025 + ringing * 0.12;
    let f = clear(saturate(dot(s.n, to)), 1.52);
    s.glow = (opal * once * once * light + OPAL_THROUGH * once * within) / PI * (1.0 - f);
    s.mirror = vec3f(f * mix(0.55, 1.0, open));
    return s;
  }
  if (hit.kind == LACQUER) {
    s.n = normalize(hit.n + outOfBell(b, wander) * 0.012);
    s.rough = 0.006 + ringing * 0.05;
    let f = clear(saturate(dot(s.n, to)), 1.6);
    s.glow = vec3f(0.012, 0.012, 0.014) * light / PI;
    s.mirror = vec3f(f);
    return s;
  }
  // Brass off the lathe: polished along the cut, so light spreads across it.
  let along = normalize(cross(cross(vec3f(0.0, 1.0, 0.0), own) + vec3f(1e-5, 0.0, 0.0), own));
  let cut = (u.x + u.y - 1.0) * 0.07 + (noise(vec3f(hit.p.y * 2600.0, length(hit.p.xz) * 2600.0, 1.0)) - 0.5) * 0.05 * close;
  s.n = normalize(hit.n + outOfBell(b, along * cut + wander * 0.03));
  s.rough = 0.06 + 0.05 * noise(q * 0.7) + ringing * 0.1;
  let old = mix(0.62, 1.0, smoothstep(0.15, 0.75, open + (noise(q * 2.0) - 0.5) * 0.4));
  s.mirror = metal(saturate(dot(s.n, to))) * mix(vec3f(0.86, 0.7, 0.5), vec3f(1.0), old);
  return s;
}

fn placeOf(hit: Hit, ro: vec3f, rd: vec3f) -> vec3f { return ro + rd * hit.t; }

// Everything one ray brings back: what each surface gives off, then what is
// reflected in it, up to four deep.
fn follow(first: Hit, from_: vec3f, way: vec3f, seed: u32) -> vec3f {
  var hit = first;
  var ro = from_;
  var rd = way;
  var through = vec3f(1.0);
  var sum = vec3f(0.0);
  var reach = first.t;
  // Half the angle the path has spread through, as a slope.
  var cone = F.more.w * 0.5;
  let close = exp(-first.t * 1.4);
  for (var bounce = 0u; bounce < 4u; bounce++) {
    let p = placeOf(hit, ro, rd);
    let to = -rd;
    let u = even(hash(seed + bounce * 7919u), u32(F.time.z));
    var s: Surface;
    if (hit.kind == WALLS) { s = wallLook(hit, p, to, reach, max(cone * reach, 0.002)); } else { s = look(hit, p, to, u.yx, close); }
    sum += through * s.glow;
    through *= s.mirror;
    if (max(through.r, max(through.g, through.b)) < 0.004) { return sum; }
    // Part of a rough surface's spread is followed by luck, and the rest is
    // carried by the cone.
    let m = facet(s.n, to, max(s.rough * 0.45, 0.0004), u);
    cone += s.rough * 1.6;
    rd = reflect(rd, m);
    let c = dot(rd, hit.n);
    if (c <= 0.0) { rd = normalize(rd - hit.n * (c * 2.0 - 0.01)); }
    through *= shadowing(max(0.05, dot(rd, hit.n)), s.rough);
    ro = p + hit.n * 0.0016;
    hit = trace(ro, rd);
    reach = select(reach, 0.0, bounce == 0u) + hit.t;
  }
  // Whatever is left arrives as if from a dull surface.
  if (hit.kind == WALLS) { return sum + through * faceColour(hit.bell, hit.p.xy) * falling(tapFace(hit.bell, hit.p.xy)) / PI; }
  if (hit.kind == TONGUE) { return sum; }
  return sum + through * falling(outerTap(hit.bell, hit.p, intoBell(hit.bell, hit.n))) * 0.5 / PI;
}

// How much of a pixel a thin line covers: distance along the ray, and share.
fn line(a: vec3f, b: vec3f, radius: f32, ro: vec3f, rd: vec3f) -> vec3f {
  let ab = b - a;
  let w = ro - a;
  let bb = dot(ab, ab);
  let bd = dot(ab, rd);
  let wb = dot(w, ab);
  let wd = dot(w, rd);
  let under = bb - bd * bd;
  let s = saturate(select((wb - bd * wd) / under, 0.0, under < 1e-9));
  let t = max(0.0, s * bd - wd);
  let gap = distance(ro + rd * t, a + ab * s);
  let half_ = max(t * F.more.w * 0.5, 1e-6);
  return vec3f(t, saturate((radius + half_ - gap) / (2.0 * half_)) * min(1.0, radius / half_), s);
}

// Light caught by the air between here and there. For a small source in thin
// haze the integral has an answer: the angle the ray sweeps, over how close
// it comes.
fn air(ro: vec3f, rd: vec3f, reach: f32) -> vec3f {
  var sum = vec3f(0.0);
  for (var b = 0u; b < BELLS; b++) {
    let to = heart(b) - ro;
    let along = dot(to, rd);
    let h = sqrt(max(0.0, dot(to, to) - along * along) + 0.012);
    sum += F.bells[b].glow.rgb * F.light[b].x * (atan((reach - along) / h) + atan(along / h)) / h;
  }
  return sum * F.look.w;
}

fn wasAt(p: vec3f) -> vec2f {
  let q = p - F.leye.xyz;
  let w = dot(F.l2.xyz, q);
  return vec2f(dot(F.l0.xyz, q), dot(F.l1.xyz, q)) / max(w, 1e-5);
}

@fragment fn main(@builtin(position) at: vec4f) -> Out {
  let uv = (at.xy + F.time.xy) * F.size.zw;
  let ro = F.eye.xyz;
  let rd = normalize(F.corner.xyz + F.right.xyz * uv.x + F.down.xyz * uv.y - ro);
  let pixel = vec2u(at.xy);
  let hit = trace(ro, rd);
  var colour = vec4f(0.0);
  let room = F.look.z;
  let p = ro + rd * hit.t;
  if (hit.kind != WALLS || room > 0.0) {
    let seen = select(1.0, room, hit.kind == WALLS);
    colour = vec4f(min(follow(hit, ro, rd, hash(pixel.x + pixel.y * 8192u)), vec3f(400.0)), 1.0) * seen;
  }

  // The cords, and the rail they are tied to.
  var before = p;
  if (hit.kind != WALLS) {
    if (hit.kind == TONGUE) {
      let bell = F.bells[hit.bell];
      let q = p - bell.hinge.xyz;
      let along = dot(q, bell.tongue.xyz);
      before = bell.lhinge.xyz + bell.ltongue.xyz * along + (q - bell.tongue.xyz * along);
    } else {
      let bell = F.bells[hit.bell];
      before = vec3f(bell.lx.w, bell.ly.w, bell.lz.w) + bell.lx.xyz * hit.p.x + bell.ly.xyz * hit.p.y + bell.lz.xyz * hit.p.z;
    }
  }
  var reach = hit.t;
  for (var b = 0u; b < BELLS; b++) {
    let l = line(F.bells[b].cord.xyz, crown(b), F.bells[b].cord.w, ro, rd);
    if (l.y > 0.0 && l.x < hit.t) {
      let above = F.bells[b].cord.xyz + (crown(b) - F.bells[b].cord.xyz) * l.z;
      // Gold thread, twisted: it catches the bell below and the windows.
      let twist = 0.7 + 0.5 * sin((above.y + dot(ro + rd * l.x - above, F.right.xyz) * 3.0) * 1900.0) * exp(-l.x * 0.9);
      let lamp = F.bells[b].glow.rgb * F.light[b].x * 0.02 / (0.03 + dot(above - crown(b), above - crown(b)));
      let shine = vec3f(0.95, 0.62, 0.27) * (lamp * 0.4 + falling(tapSide(b, false, 0.0, 1.57)) * 0.42) * twist;
      colour = mix(colour, vec4f(shine, 1.0), l.y);
      if (l.y > 0.5) { before = above; reach = l.x; }
    }
  }
  if (room > 0.0) {
    let l = line(vec3f(-F.room.x, 0.0, 0.0), vec3f(F.room.x, 0.0, 0.0), 0.011, ro, rd);
    if (l.y > 0.0 && l.x < reach) {
      let place = ro + rd * l.x;
      let n = normalize(vec3f(0.0, place.y, place.z) + vec3f(0.0, 0.0, 1e-6));
      let bounced = reflect(rd, n);
      let wall = wallAt(place + n * 0.002, bounced);
      var seen = shining(wall.face, place + bounced * wall.t, 0.12) * burning(wall.face);
      seen += faceColour(wall.face, wall.uv) * falling(tapFace(wall.face, wall.uv)) / PI;
      colour = mix(colour, vec4f(seen * metal(saturate(-dot(rd, n))) * 0.7, 1.0), l.y * room);
      reach = l.x;
      before = place;
    }
  }
  colour = vec4f(colour.rgb + air(ro, rd, min(reach, hit.t)), colour.a);
  let last = wasAt(before);
  return Out(colour, vec4f(uv - last, min(reach, 60.0), f32(hit.kind != WALLS)));
}
`;

// Averages frames while everything moves. Each pixel finds where it was, and
// only believes the past as far as its neighbours do.
const hold = /* wgsl */ `
@group(1) @binding(0) var now: texture_2d<f32>;
@group(1) @binding(1) var moved: texture_2d<f32>;
@group(1) @binding(2) var past: texture_2d<f32>;

fn squash(c: vec4f) -> vec4f { return vec4f(c.rgb / (1.0 + max(c.r, max(c.g, c.b)) * F.look.x), c.a); }
fn unsquash(c: vec4f) -> vec4f { return vec4f(c.rgb / max(1e-3, 1.0 - max(c.r, max(c.g, c.b)) * F.look.x), c.a); }

@fragment fn main(@builtin(position) at: vec4f, @location(0) uv: vec2f) -> @location(0) vec4f {
  let here = vec2i(at.xy);
  let edge = vec2i(F.size.xy) - 1;
  var mean = vec4f(0.0);
  var square = vec4f(0.0);
  var nearest = 1e9;
  var shift = vec2f(0.0);
  var centre = vec4f(0.0);
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let to = clamp(here + vec2i(x, y), vec2i(0), edge);
      let c = squash(textureLoad(now, to, 0));
      if (x == 0 && y == 0) { centre = c; }
      mean += c;
      square += c * c;
      let m = textureLoad(moved, to, 0);
      if (m.z < nearest) { nearest = m.z; shift = m.xy; }
    }
  }
  mean /= 9.0;
  let spread = sqrt(max(vec4f(0.0), square / 9.0 - mean * mean));
  let from_ = uv - shift;
  if (F.learn.w <= 0.0 || any(from_ < vec2f(0.0)) || any(from_ > vec2f(1.0))) { return unsquash(centre); }
  var old = squash(textureSampleLevel(past, smooth_, from_, 0.0));
  if (F.learn.w < 1.0) {
    // Moving: hold the past to what is around it now.
    let wide = spread * 1.5 + 1e-4;
    let speed = length(shift * F.size.xy);
    old = clamp(old, mean - wide, mean + wide);
    return max(vec4f(0.0), unsquash(mix(centre, old, F.learn.w * mix(1.0, 0.86, saturate(speed * 0.25)))));
  }
  // Still: a plain average of every frame since it stopped.
  let count = F.learn.w;
  return max(vec4f(0.0), unsquash(mix(centre, old, 1.0 - 1.0 / count)));
}
`;

// Light scattered inside the eye. Each level is twice as wide as the last.
const shrink = /* wgsl */ `
@group(0) @binding(0) var from_: texture_2d<f32>;
@group(0) @binding(1) var smooth_: sampler;
@fragment fn main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let s = 1.0 / vec2f(textureDimensions(from_));
  var sum = textureSampleLevel(from_, smooth_, uv, 0.0) * 4.0;
  for (var i = 0; i < 4; i++) {
    let o = vec2f(f32(i & 1) * 2.0 - 1.0, f32(i >> 1) * 2.0 - 1.0);
    sum += textureSampleLevel(from_, smooth_, uv + o * s, 0.0);
  }
  return sum / 8.0;
}
`;
const spread = /* wgsl */ `
@group(0) @binding(0) var from_: texture_2d<f32>;
@group(0) @binding(1) var smooth_: sampler;
@group(0) @binding(2) var same: texture_2d<f32>;
@fragment fn main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let s = 1.0 / vec2f(textureDimensions(from_));
  var sum = vec4f(0.0);
  for (var i = 0; i < 4; i++) {
    let o = vec2f(f32(i & 1) * 2.0 - 1.0, f32(i >> 1) * 2.0 - 1.0);
    sum += textureSampleLevel(from_, smooth_, uv + o * s * 0.5, 0.0) * 2.0;
    let e = vec2f(select(o.x, 0.0, i < 2), select(0.0, o.x, i < 2));
    sum += textureSampleLevel(from_, smooth_, uv + e * s, 0.0);
  }
  return textureSampleLevel(same, smooth_, uv, 0.0) + sum / 12.0 * 0.86;
}
`;

const show = /* wgsl */ `
@group(1) @binding(0) var held: texture_2d<f32>;
@group(1) @binding(1) var glare: texture_2d<f32>;

// Leave the picture alone up to three quarters of the way to white, then ease
// everything brighter under the ceiling, whether that is paper white or four
// times it. What an ordinary screen shows below that is what an HDR one shows.
fn develop(c: vec3f, ceiling: f32) -> vec3f {
  let start = 0.7;
  let top = max(c.r, max(c.g, c.b));
  if (top <= start) { return c; }
  let room_ = ceiling - start;
  let eased = ceiling - room_ * room_ / (top + room_ - start);
  let white = 1.0 - 1.0 / (0.11 * (top - eased) + 1.0);
  return mix(c * eased / top, vec3f(eased), white);
}
fn encode(c: vec3f) -> vec3f {
  return select(1.055 * pow(max(c, vec3f(0.0031308)), vec3f(1.0 / 2.4)) - 0.055, 12.92 * c, c <= vec3f(0.0031308));
}

@fragment fn main(@builtin(position) at: vec4f, @location(0) uv: vec2f) -> @location(0) vec4f {
  let picture = textureSampleLevel(held, smooth_, uv, 0.0);
  let veil = textureSampleLevel(glare, smooth_, uv, 0.0).rgb;
  let linear_ = develop((picture.rgb + veil * 0.034) * F.look.x, F.look.y);
  var c = encode(max(linear_, vec3f(0.0)));
  // Half a step of noise, so a dark halo does not fall in rings.
  let n = chance_(hash(u32(at.x) + u32(at.y) * 4096u + u32(F.time.z) * 7u)) + chance_(hash(u32(at.y) + u32(at.x) * 4096u + u32(F.time.z) * 13u)) - 1.0;
  let a = clamp(max(picture.a, max(c.r, max(c.g, c.b))), 0.0, 1.0);
  c = max(vec3f(0.0), c + n / 255.0 * smoothstep(0.0, 0.02, a));
  return vec4f(c, a);
}
`;

const numbers = ({ radius, top, bottom }) => common
  .replace("DOMAIN_RADIUS", radius.toFixed(5))
  .replace("DOMAIN_TOP_Y", top.toFixed(5))
  .replace("DOMAIN_HEIGHT", (top - bottom).toFixed(5))
  .replace("DOMAIN_CASING", optics.CASING.toFixed(6))
  .replace("DOMAIN_OPAL", optics.layer(optics.OPAL.absorb, optics.OPAL.scatter, WALL).transmit.toFixed(6));

const createPrograms = (domain) => {
  const base = numbers(domain);
  return {
    build,
    gather: base + gather,
    settle: base + settle,
    draw: base + screen + draw,
    hold: base + screen + hold,
    shrink: screen + shrink,
    spread: screen + spread,
    show: base + screen + show,
  };
};

module.exports = { BASES, BELLS, COLS, FACE, PATCHES, ROWS, SIDE, createPrograms };
