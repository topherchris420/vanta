// The mountains across the lake, for Ultra. Run after npm ci:
//   node scripts/bakeStudioTerrain.cjs
//
// Obscura lights the outdoors itself, at any hour (lib/obscura/shaders/
// outdoors.js), so what is baked is not a picture: it is which way each
// point faces, how far it is, what it is made of, and how high the sun must
// stand to clear the ridges in front of it. A range is raised from ridged
// noise, worn down by 420,000 drops of rain that carry soil and leave it in
// the valleys, planted below the tree line, and seen from the studio.
//
//   alpine-ground.webp   RGB the ground's colour, A how much of the pixel is land
//   alpine-relief.webp   four grey planes stacked: facing east, facing south,
//                        distance, the sun's clearance
const sharp = require("sharp");
const path = require("node:path");
const fs = require("node:fs");
const { sunDirection } = require("../lib/studio/daylight");

const WIDTH = 6144;
const HEIGHT = 384;
// The strip covers this much of the sky above the water.
const SPAN = (18 * Math.PI) / 180;
const NEAR = 0.9;
const FAR = 26;
const CLEARANCE = (24 * Math.PI) / 180;
const TAU = Math.PI * 2;
const { min, max, abs, sqrt, floor, exp, sin, cos, atan2, hypot, atan, log } = Math;
const clamp = (x, a = 0, b = 1) => min(b, max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

let seed = 1618;
const rand = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const lattice = Float32Array.from({ length: 1 << 18 }, rand);
const at = (x, z) => lattice[(x & 511) + ((z & 511) << 9)];
const noise = (x, z) => {
  const i = floor(x), j = floor(z), a = x - i, b = z - j;
  const u = a * a * a * (a * (a * 6 - 15) + 10), v = b * b * b * (b * (b * 6 - 15) + 10);
  return mix(mix(at(i, j), at(i + 1, j), u), mix(at(i, j + 1), at(i + 1, j + 1), u), v);
};
const fbm = (x, z, octaves) => {
  let sum = 0, a = 0.5;
  for (let k = 0; k < octaves; k += 1) { sum += a * noise(x, z); const t = 0.8 * x + 0.6 * z; z = 0.8 * z - 0.6 * x; x = t * 2.03; z *= 2.03; a *= 0.5; }
  return sum;
};
const ridged = (x, z, octaves) => {
  let sum = 0, a = 0.5, weight = 1;
  for (let k = 0; k < octaves; k += 1) {
    let r = 1 - abs(noise(x, z) * 2 - 1);
    r *= r * weight; weight = clamp(r * 2);
    sum += a * r;
    const t = 0.8 * x + 0.6 * z; z = (0.8 * z - 0.6 * x) * 2.07; x = t * 2.07; a *= 0.5;
  }
  return sum;
};

// Heights in kilometres on a grid N cells across, the studio at its middle.
const N = 1280;
const SIZE = 2 * FAR * 1.02;
const CELL = SIZE / N;
const map = new Float32Array(N * N);
const sunBearing = atan2(sunDirection[2], sunDirection[0]);
const moonBearing = atan2(-1, -0.234);
const from = (a, b) => abs(atan2(sin(a - b), cos(a - b)));
// Valleys open on the two bearings light arrives along.
const saddle = (a) => 1 - 0.86 * exp(-((from(a, sunBearing) / 0.115) ** 2)) - 0.78 * exp(-((from(a, moonBearing) / 0.1) ** 2));
for (let j = 0; j < N; j += 1) for (let i = 0; i < N; i += 1) {
  const x = (i + 0.5) * CELL - SIZE / 2, z = (j + 0.5) * CELL - SIZE / 2;
  const r = hypot(x, z), a = atan2(z, x);
  const shore = 1.25 + 1.5 * fbm(cos(a) * 2.3 + 7, sin(a) * 2.3 + 3, 3);
  const wx = x + 1.5 * (fbm(x * 0.23 + 11, z * 0.23, 3) - 0.5), wz = z + 1.5 * (fbm(x * 0.23, z * 0.23 + 29, 3) - 0.5);
  const inland = max(r - shore, 0);
  const foot = 0.16 * smooth(0, 1.8, inland) + 0.24 * smooth(0.6, 3.5, inland) * fbm(wx * 0.7, wz * 0.7, 4);
  const massif = smooth(1.4, 6.2, inland) * (0.45 + 0.9 * fbm(cos(a) * 3.1 + 41, sin(a) * 3.1 + 17, 3));
  const crest = ridged(wx * 0.19 + 5, wz * 0.19 + 13, 9);
  const h = foot + massif * (0.5 + 3.3 * crest) * mix(1, saddle(a), smooth(0.3, 2.2, inland));
  map[j * N + i] = r < shore ? -0.02 : h * 0.86;
}

const heightAt = (x, z) => {
  const u = clamp((x + SIZE / 2) / CELL - 0.5, 0, N - 1.001), v = clamp((z + SIZE / 2) / CELL - 0.5, 0, N - 1.001);
  const i = u | 0, j = v | 0, a = u - i, b = v - j, o = j * N + i;
  return mix(mix(map[o], map[o + 1], a), mix(map[o + N], map[o + N + 1], a), b);
};

// Rain (Beyer 2015): each drop runs downhill with some inertia, picks up
// soil where it is fast and steep and sets it down where it slows.
function erode(drops) {
  for (let d = 0; d < drops; d += 1) {
    let x = rand() * (N - 3) + 1, y = rand() * (N - 3) + 1, dx = 0, dy = 0, speed = 1, water = 1, soil = 0;
    for (let life = 0; life < 54; life += 1) {
      const i = x | 0, j = y | 0, u = x - i, v = y - j, o = j * N + i;
      const a = map[o], b = map[o + 1], c = map[o + N], e = map[o + N + 1];
      const gx = (b - a) * (1 - v) + (e - c) * v, gy = (c - a) * (1 - u) + (e - b) * u;
      const h = a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + e * u * v;
      if (h < 0) break;
      dx = dx * 0.06 - gx * 0.94; dy = dy * 0.06 - gy * 0.94;
      const l = hypot(dx, dy);
      if (l < 1e-7) break;
      dx /= l; dy /= l; x += dx; y += dy;
      if (x < 1 || y < 1 || x >= N - 2 || y >= N - 2) break;
      const drop = heightCell(x, y) - h;
      const hold = max(-drop, 0.0004) * speed * water * 7;
      const w = [(1 - u) * (1 - v), u * (1 - v), (1 - u) * v, u * v];
      if (soil > hold || drop > 0) {
        const put = drop > 0 ? min(drop, soil) : (soil - hold) * 0.3;
        soil -= put;
        map[o] += put * w[0]; map[o + 1] += put * w[1]; map[o + N] += put * w[2]; map[o + N + 1] += put * w[3];
      } else {
        const take = min((hold - soil) * 0.32, -drop);
        soil += take;
        map[o] -= take * w[0]; map[o + 1] -= take * w[1]; map[o + N] -= take * w[2]; map[o + N + 1] -= take * w[3];
      }
      speed = sqrt(max(speed * speed - drop * 40, 0.05));
      water *= 0.985;
    }
  }
}
function heightCell(x, y) {
  const i = x | 0, j = y | 0, u = x - i, v = y - j, o = j * N + i;
  return mix(mix(map[o], map[o + 1], u), mix(map[o + N], map[o + N + 1], u), v);
}

// The worn map, with the crags a 40 m cell cannot hold.
const surface = (x, z) => {
  const h = heightAt(x, z);
  if (h <= 0) return h;
  const rough = smooth(0.1, 0.9, h);
  return h + rough * (0.075 * (ridged(x * 1.7 + 3, z * 1.7 + 8, 5) - 0.35)) + 0.004 * (noise(x * 31, z * 31) - 0.5);
};

const colour = new Float32Array(WIDTH * HEIGHT * 3);
const land = new Float32Array(WIDTH * HEIGHT);
const east = new Float32Array(WIDTH * HEIGHT);
const south = new Float32Array(WIDTH * HEIGHT);
const depth = new Float32Array(WIDTH * HEIGHT).fill(1e9);
const clear = new Float32Array(WIDTH * HEIGHT);
const bearingOf = (i) => ((i + 0.5) / WIDTH) * TAU;
const rowOf = (tangent) => (atan(tangent) / SPAN) * HEIGHT;
const EYE = 0.012;
const drop = (r) => (r * r) / (2 * 7300);

// How high the sun must stand, along its bearing, to clear the land ahead.
const sx = cos(sunBearing), sz = sin(sunBearing);
const clearance = (x, h, z) => {
  let steepest = 0;
  for (let t = 0.05; t < 13; t *= 1.17) steepest = max(steepest, (heightAt(x + sx * t, z + sz * t) - h) / t);
  return clamp(atan(steepest) / CLEARANCE);
};

const FIR = [0.021, 0.036, 0.019], LARCH = [0.33, 0.17, 0.035], MEADOW = [0.115, 0.125, 0.05];
const STONE = [0.21, 0.2, 0.19], SCREE = [0.3, 0.28, 0.255], SNOW = [0.82, 0.85, 0.89];
const blend = (a, b, t) => a.map((v, i) => mix(v, b[i], t));
const TREELINE = 0.78;
const wooded = (x, z, h, up) => smooth(0.45, 0.62, fbm(x * 1.4 + 50, z * 1.4, 3) + 0.24) * smooth(TREELINE + 0.16, TREELINE - 0.12, h + 0.2 * (noise(x * 3, z * 3) - 0.5)) * smooth(0.5, 0.68, up);
const ground = (x, z, h, up) => {
  const speckle = noise(x * 60, z * 60);
  let c = blend(STONE, SCREE, clamp(smooth(0.62, 0.8, up) * 0.8 + 0.4 * (speckle - 0.5)));
  c = blend(c, c.map((v) => v * 0.62), smooth(0.5, 0.8, noise(h * 26 + 2 * noise(x * 2, z * 2), 3.5)) * 0.55);
  c = blend(c, blend(MEADOW, LARCH, 0.22 * speckle), smooth(0.7, 0.84, up) * smooth(1.05, 0.7, h));
  c = blend(c, FIR, wooded(x, z, h, up));
  const line = 1.12 + 0.34 * (fbm(x * 0.9, z * 0.9, 4) - 0.5);
  return blend(c, SNOW, smooth(line - 0.1, line + 0.16, h) * smooth(0.5, 0.7, up + 0.1 * (speckle - 0.5)));
};

function look() {
  for (let i = 0; i < WIDTH; i += 1) {
    const a = bearingOf(i), ca = cos(a), sa = sin(a);
    let horizon = 0, before = 0;
    for (let r = NEAR; r < FAR; r *= 1.0017) {
      const x = ca * r, z = sa * r, h = surface(x, z);
      const row = h <= 0 ? 0 : rowOf((h - EYE - drop(r)) / r);
      if (row > horizon) {
        const e = max(0.012, r * 0.0016);
        let nx = (surface(x - e, z) - surface(x + e, z)) / (2 * e), nz = (surface(x, z - e) - surface(x, z + e)) / (2 * e);
        const l = 1 / sqrt(nx * nx + nz * nz + 1);
        nx *= l; nz *= l;
        const c = ground(x, z, h, l), s = clearance(x, h + 0.01, z);
        for (let y = floor(horizon); y < min(row, HEIGHT); y += 1) {
          const o = y * WIDTH + i, cover = min(row, y + 1) - max(horizon, y);
          land[o] += cover;
          if (cover < 0.5 && depth[o] < 1e8) continue;
          colour.set(c, o * 3); east[o] = nx; south[o] = nz; depth[o] = r; clear[o] = s;
        }
        horizon = row;
      }
      before = row;
    }
  }
}

// Trees near enough to be seen as trees: a fir is a dark spire, a larch in
// October a gold one.
function plant(count) {
  let planted = 0;
  for (let k = 0; k < count; k += 1) {
    const r = 1.0 + 4.2 * rand() ** 0.6, a = rand() * TAU, x = cos(a) * r, z = sin(a) * r, h = surface(x, z);
    if (h <= 0.0015) continue;
    const e = 0.03, up = 1 / hypot((surface(x + e, z) - surface(x - e, z)) / (2 * e), (surface(x, z + e) - surface(x, z - e)) / (2 * e), 1);
    if (rand() > max(wooded(x, z, h, up), h < 0.03 ? 0.7 : 0)) continue;
    const golden = rand() < 0.1 + 0.25 * smooth(0.3, 0.7, h) + 0.2 * smooth(0.55, 0.7, noise(x * 2.2, z * 2.2 + 90));
    const tall = 0.012 + 0.016 * rand(), wide = tall * (golden ? 0.3 : 0.23);
    const base = rowOf((h - EYE - drop(r)) / r), top = rowOf((h + tall - EYE - drop(r)) / r);
    const middle = (a / TAU) * WIDTH, half = (wide / r / TAU) * WIDTH;
    const tint = 0.7 + 0.6 * rand(), c = (golden ? LARCH : FIR).map((v) => v * tint), s = clearance(x, h + tall, z);
    for (let y = max(0, floor(base)); y < min(top, HEIGHT); y += 1) {
      const t = clamp((y + 0.5 - base) / max(top - base, 1e-3)), reach = half * (1 - t) * (0.75 + 0.5 * noise(y * 1.3, k));
      for (let i = floor(middle - reach); i <= middle + reach; i += 1) {
        const cover = clamp(min(i + 1, middle + reach) - max(i, middle - reach)) * clamp(top - y);
        const o = y * WIDTH + ((i % WIDTH) + WIDTH) % WIDTH;
        if (depth[o] < r || cover < 0.3) continue;
        // Across the spire the needles turn from one side to the other.
        const across = clamp((i + 0.5 - middle) / max(reach, 0.5), -1, 1) * 0.8;
        const out = sqrt(1 - across * across) * 0.8;
        depth[o] = r; colour.set(c, o * 3); land[o] = max(land[o], cover); clear[o] = s;
        east[o] = -sin(a) * across - cos(a) * out; south[o] = cos(a) * across - sin(a) * out;
      }
    }
    planted += 1;
  }
  return planted;
}

const started = Date.now();
const say = (what) => console.log(`${((Date.now() - started) / 1000).toFixed(1)}s ${what}`);
erode(420000); say("rain");
look(); say("seen from the studio");
say(`${plant(520000)} trees`);

const encode = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
const rgba = Buffer.alloc(WIDTH * HEIGHT * 4);
const planes = Buffer.alloc(WIDTH * HEIGHT * 4);
const reach = log(FAR / NEAR);
// Under the skyline the planes carry the nearest land upward, so filtering
// across the edge never mixes in a value that means nothing.
for (let i = 0; i < WIDTH; i += 1) {
  let last = -1;
  for (let y = 0; y < HEIGHT; y += 1) {
    const o = y * WIDTH + i, from_ = depth[o] < 1e8 ? o : last, row = (HEIGHT - 1 - y) * WIDTH + i;
    if (depth[o] < 1e8) last = o;
    if (from_ < 0) continue;
    for (let c = 0; c < 3; c += 1) rgba[row * 4 + c] = clamp(encode(colour[from_ * 3 + c])) * 255 + 0.5;
    rgba[row * 4 + 3] = clamp(land[o]) * 255 + 0.5;
    const values = [east[from_] * 0.5 + 0.5, south[from_] * 0.5 + 0.5, log(depth[from_] / NEAR) / reach, clear[from_]];
    values.forEach((v, p) => { planes[p * WIDTH * HEIGHT + row] = clamp(v) * 255 + 0.5; });
  }
}
// Where the sun and the moon cross the skyline.
const skyline = (a) => {
  const i = floor((((a % TAU) + TAU) % TAU) / TAU * WIDTH);
  let y = 0;
  while (y < HEIGHT && land[y * WIDTH + i] > 0.5) y += 1;
  return +(((y / HEIGHT) * SPAN * 180) / Math.PI).toFixed(2);
};
const meta = { width: WIDTH, height: HEIGHT, span: +SPAN.toFixed(6), near: NEAR, far: FAR, clearance: +CLEARANCE.toFixed(6), sunSkyline: skyline(sunBearing), moonSkyline: skyline(moonBearing) };
const out = path.join(__dirname, "../public/materials/studio");
fs.writeFileSync(path.join(__dirname, "../lib/studio/scene/alpineRange.json"), JSON.stringify(meta, null, 2) + "\n");
Promise.all([
  sharp(rgba, { raw: { width: WIDTH, height: HEIGHT, channels: 4 } }).webp({ quality: 82, alphaQuality: 100, effort: 5 }).toFile(path.join(out, "alpine-ground.webp")),
  sharp(planes, { raw: { width: WIDTH, height: HEIGHT * 4, channels: 1 } }).webp({ quality: 80, effort: 5 }).toFile(path.join(out, "alpine-relief.webp")),
]).then((files) => say(files.map((file) => `${Math.round(file.size / 1024)} KB`).join(", ") + " " + JSON.stringify(meta)))
  .catch((error) => { console.error(error); process.exitCode = 1; });
