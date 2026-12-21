// The North Atlantic on the night of 14 April 1912, as WGSL for Obscura's
// `sky` option: whatever a camera ray, a probe ray or a reflection ray sees
// past the ship. Radiance in nits. Built in node from lib/titanic/astronomy.js
// so every number has a source:
//
// - The airglow and unresolved stars: 21.8 mag per square arcsecond at the
//   zenith, brighter toward the horizon by the van Rhijn factor for a shell
//   90 km up, then dimmed by the air mass.
// - The Milky Way: a band about the galactic equator, placed from the north
//   galactic pole at the ship's sidereal time, mottled by dust lanes.
// - Stars: the brightest from their catalogue places (J2000, not precessed
//   to 1912), the rest drawn at random in equal-area cells with the real
//   sky's counts (about 10^0.49 more a magnitude, to magnitude 7.5). Each
//   star is a point of known illuminance (2.54 microlux at magnitude 0)
//   spread over a point spread function as wide as the pixel or the seeing,
//   so a star keeps its light at any resolution. Colours are black bodies,
//   reddened, dimmed and set twinkling by the air mass.
// - The sea: flat calm. Below the dip of the horizon the ray reflects off
//   water with its Fresnel reflectance (n = 1.333) and a faint swell; the
//   deep water itself sends back almost nothing at night.
//
// The sky turns with sidereal time: frame.time.x seconds after 11:40 p.m.
const astronomy = require("./astronomy");

const { blackbody, nightSky, starIlluminance } = astronomy;
const { whiteBalance } = require("./photometry");

// Bright stars visible from the ship that night, J2000: right ascension and
// declination in degrees, visual magnitude, colour temperature in kelvin.
const CATALOGUE = [
  ["Arcturus", 213.915, 19.182, -0.05, 4290],
  ["Vega", 279.234, 38.784, 0.03, 9600],
  ["Capella", 79.172, 45.998, 0.08, 5000],
  ["Procyon", 114.825, 5.225, 0.34, 6530],
  ["Altair", 297.696, 8.868, 0.76, 7700],
  ["Spica", 201.298, -11.161, 0.97, 22000],
  ["Antares", 247.352, -26.432, 1.06, 3570],
  ["Pollux", 116.329, 28.026, 1.14, 4670],
  ["Deneb", 310.358, 45.28, 1.25, 8500],
  ["Regulus", 152.093, 11.967, 1.36, 12500],
  ["Castor", 113.65, 31.888, 1.58, 9000],
  ["Alioth", 193.507, 55.96, 1.77, 9400],
  ["Dubhe", 165.932, 61.751, 1.79, 4660],
  ["Alkaid", 206.885, 49.313, 1.86, 15500],
  ["Polaris", 37.954, 89.264, 1.98, 6000],
  ["Denebola", 177.265, 14.572, 2.14, 8500],
  ["Mizar", 200.981, 54.925, 2.23, 9000],
  ["Merak", 165.46, 56.382, 2.37, 9400],
  ["Phecda", 178.458, 53.695, 2.44, 9300],
  ["Kochab", 222.676, 74.156, 2.08, 4100],
  ["Alphecca", 233.672, 26.715, 2.23, 9700],
  ["Rasalhague", 263.734, 12.56, 2.08, 8000],
  ["Megrez", 183.857, 57.033, 3.31, 9500],
  ["Algieba", 154.993, 19.842, 2.01, 4500],
];

// Star colours for the random field: black bodies from red dwarfs to hot
// blue stars, in the proportions naked-eye stars come in.
const FIELD_TEMPERATURES = [3400, 4000, 4600, 5200, 5800, 6500, 7500, 9500, 12000, 18000];
// Equal-area cells: right ascension across, sine of declination down.
const CELLS = [1536, 768];
// The seeing at sea level, radians (about an arcminute).
const SEEING = 2.9e-4;
// The calm sea's slope, radians: a long, low swell and no wind waves.
const SWELL = 0.003;

// A WGSL float literal.
const f = (value) => {
  const text = Number(value).toPrecision(8);
  return /[.e]/.test(text) ? text : `${text}.0`;
};
const v3 = (v) => `vec3f(${v.map(f).join(", ")})`;

const DEG = Math.PI / 180;

function equatorialVector(ra, dec) {
  const a = ra * DEG;
  const d = dec * DEG;
  return [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)];
}

function buildSky(options = {}) {
  const sky = nightSky(options);
  const { pole, meridian, east } = sky.frame;
  const galacticPole = equatorialVector(astronomy.GALACTIC_POLE.ra, astronomy.GALACTIC_POLE.dec);
  const galacticCentre = equatorialVector(astronomy.GALACTIC_CENTRE.ra, astronomy.GALACTIC_CENTRE.dec);
  const catalogue = CATALOGUE.map(([, ra, dec, mag, kelvin]) => {
    const e = equatorialVector(ra, dec);
    const colour = blackbody(kelvin).map((c) => c * starIlluminance(mag));
    return { e, colour };
  });
  const field = FIELD_TEMPERATURES.map((kelvin) => blackbody(kelvin));
  const density = sky.starsToFaintest / (CELLS[0] * CELLS[1]);
  const airglow = [0.86, 1.0, 0.93];

  return /* wgsl */ `
const SKY_WHITE = ${v3(whiteBalance())};
const SKY_POLE = ${v3(pole)};
const SKY_MERIDIAN = ${v3(meridian)};
const SKY_EAST = ${v3(east)};
const SKY_LST = ${f(sky.localSiderealDegrees * DEG)};
const SKY_SIDEREAL_RATE = 7.2921159e-5;
const SKY_GALACTIC_POLE = ${v3(galacticPole)};
const SKY_GALACTIC_CENTRE = ${v3(galacticCentre)};
const SKY_ZENITH_NITS = ${f(sky.zenithNits)};
const SKY_MILKY_WAY_NITS = ${f(sky.milkyWayNits)};
const SKY_AIRGLOW = ${v3(airglow)};
const SKY_EXTINCTION = ${f(sky.extinction)};
const SKY_DIP = ${f(sky.horizonDip)};
const SKY_SEEING = ${f(SEEING)};
const SKY_SWELL = ${f(SWELL)};
const SKY_CELLS = vec2f(${f(CELLS[0])}, ${f(CELLS[1])});
const SKY_DENSITY = ${f(density)};
const SKY_FAINTEST = ${f(sky.faintest)};
const SKY_COUNT_SLOPE = ${f(sky.countSlope)};
const SKY_CATALOGUE_COUNT = ${catalogue.length}u;
const SKY_CATALOGUE = array<vec3f, ${catalogue.length}>(
  ${catalogue.map(({ e }) => v3(e)).join(",\n  ")}
);
// Illuminance at the top of the atmosphere, lux, by colour.
const SKY_CATALOGUE_LUX = array<vec3f, ${catalogue.length}>(
  ${catalogue.map(({ colour }) => v3(colour)).join(",\n  ")}
);
const SKY_FIELD_COLOURS = array<vec3f, ${field.length}>(
  ${field.map(v3).join(",\n  ")}
);

fn skyHash(p: vec2f) -> f32 {
  var q = fract(p.xyx * vec3f(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

fn skyHash3(p: vec3f) -> f32 {
  var q = fract(p * vec3f(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yxz + 33.33);
  return fract((q.x + q.y) * q.z);
}

fn skyNoise3(p: vec3f) -> f32 {
  let i = floor(p);
  var f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(skyHash3(i), skyHash3(i + vec3f(1.0, 0.0, 0.0)), f.x),
        mix(skyHash3(i + vec3f(0.0, 1.0, 0.0)), skyHash3(i + vec3f(1.0, 1.0, 0.0)), f.x), f.y),
    mix(mix(skyHash3(i + vec3f(0.0, 0.0, 1.0)), skyHash3(i + vec3f(1.0, 0.0, 1.0)), f.x),
        mix(skyHash3(i + vec3f(0.0, 1.0, 1.0)), skyHash3(i + vec3f(1.0, 1.0, 1.0)), f.x), f.y),
    f.z);
}

fn skyFbm(p: vec3f) -> f32 {
  var sum = 0.0;
  var amplitude = 0.5;
  var q = p;
  for (var i = 0; i < 5; i++) {
    sum += amplitude * skyNoise3(q);
    q = q * 2.03 + vec3f(1.7, 9.2, 3.1);
    amplitude *= 0.5;
  }
  return sum;
}

// Kasten and Young's air mass at an altitude (radians), held finite at the
// horizon.
fn skyAirMass(altitude: f32) -> f32 {
  let degrees = max(altitude * 57.2957795, -0.5);
  return 1.0 / (sin(max(altitude, -0.0087)) + 0.50572 * pow(degrees + 6.07995, -1.6364));
}

// What the air lets through along a line of sight: grey extinction, a
// little stronger in the blue (Rayleigh) than in the red.
fn skyTransmittance(altitude: f32) -> vec3f {
  let k = SKY_EXTINCTION * vec3f(0.72, 1.0, 1.42);
  return pow(vec3f(10.0), -0.4 * k * skyAirMass(altitude));
}

fn skyVanRhijn(altitude: f32) -> f32 {
  let s = 0.98607 * cos(max(altitude, 0.0));
  return inverseSqrt(1.0 - s * s);
}

// A direction in the equatorial frame: x toward right ascension 0, z toward
// the celestial pole. The sky turns at the sidereal rate.
fn skyEquatorial(ray: vec3f) -> vec3f {
  let sinDec = clamp(dot(ray, SKY_POLE), -1.0, 1.0);
  let cosDec = sqrt(max(0.0, 1.0 - sinDec * sinDec));
  let hourAngle = atan2(-dot(ray, SKY_EAST), dot(ray, SKY_MERIDIAN));
  let lst = SKY_LST + frame.time.x * SKY_SIDEREAL_RATE;
  let ra = lst - hourAngle;
  return vec3f(cosDec * cos(ra), cosDec * sin(ra), sinDec);
}

// A star's light reaching a sample: illuminance (lux) over a Gaussian point
// spread of width sigma (radians), at angular distance theta.
fn skyStarSpread(theta2: f32, sigma: f32) -> f32 {
  let s2 = sigma * sigma;
  return exp(-0.5 * theta2 / s2) / (TAU * s2);
}

fn skyTwinkle(seed: f32, airMass: f32) -> f32 {
  let time = frame.time.x;
  let wobble = skyNoise3(vec3f(seed * 91.7, time * 9.0, seed * 13.1)) - 0.5;
  return 1.0 + wobble * 0.5 * min(airMass, 6.0) / 6.0;
}

// The sky above the sea's horizon, nits.
fn skyAbove(ray: vec3f, footprint: f32) -> vec3f {
  let altitude = asin(clamp(ray.y, -1.0, 1.0));
  let transmit = skyTransmittance(max(altitude, 0.0));
  let airMass = skyAirMass(max(altitude, 0.0));
  let eq = skyEquatorial(ray);

  // Airglow and the unresolved stars.
  var radiance = SKY_AIRGLOW * SKY_ZENITH_NITS * skyVanRhijn(altitude) * mix(vec3f(1.0), transmit, 0.6);

  // The Milky Way: brightest toward the galactic centre, broken by dust.
  let b = asin(clamp(dot(eq, SKY_GALACTIC_POLE), -1.0, 1.0));
  let towardCentre = dot(normalize(eq - SKY_GALACTIC_POLE * dot(eq, SKY_GALACTIC_POLE)), SKY_GALACTIC_CENTRE);
  let width = 0.16 + 0.07 * (towardCentre * 0.5 + 0.5);
  var band = exp(-0.5 * b * b / (width * width)) * (0.45 + 0.55 * (towardCentre * 0.5 + 0.5));
  let mottle = skyFbm(eq * 9.0);
  let lanes = smoothstep(0.38, 0.62, skyFbm(eq * 17.0 + vec3f(4.0)));
  band *= (0.55 + 0.9 * mottle) * (1.0 - 0.6 * lanes * exp(-0.5 * b * b / 0.0016));
  radiance += vec3f(0.92, 0.97, 1.0) * SKY_MILKY_WAY_NITS * band * transmit;

  let sigma = max(footprint * 0.55, SKY_SEEING);

  // The catalogue's bright stars.
  for (var i = 0u; i < SKY_CATALOGUE_COUNT; i++) {
    let d = eq - SKY_CATALOGUE[i];
    let theta2 = dot(d, d);
    if (theta2 < 36.0 * sigma * sigma) {
      radiance += SKY_CATALOGUE_LUX[i] * transmit * skyStarSpread(theta2, sigma) * skyTwinkle(f32(i) + 0.5, airMass);
    }
  }

  // The faint field, one cell and its neighbours; it fades out where a
  // sample covers more than a cell (a probe sees its average instead, which
  // the airglow figure already includes).
  let cellAngle = 3.5449 / sqrt(SKY_CELLS.x * SKY_CELLS.y);
  let resolved = 1.0 - smoothstep(cellAngle * 0.4, cellAngle * 1.2, footprint);
  if (resolved > 0.0) {
    let ra = atan2(eq.y, eq.x);
    let uv = vec2f(fract(ra / TAU + 1.0), eq.z * 0.5 + 0.5) * SKY_CELLS;
    let base = floor(uv);
    for (var j = -1; j <= 1; j++) {
      for (var k = -1; k <= 1; k++) {
        var cell = base + vec2f(f32(j), f32(k));
        cell.x = cell.x - SKY_CELLS.x * floor(cell.x / SKY_CELLS.x);
        if (cell.y < 0.0 || cell.y >= SKY_CELLS.y) { continue; }
        if (skyHash(cell) > SKY_DENSITY) { continue; }
        let u = skyHash(cell + vec2f(17.31, 3.7));
        let magnitude = SKY_FAINTEST + log(max(u, 1e-6)) / (SKY_COUNT_SLOPE * 2.302585);
        // The catalogue holds the bright ones.
        if (magnitude < 2.3) { continue; }
        let inside = vec2f(skyHash(cell + vec2f(5.1, 41.0)), skyHash(cell + vec2f(29.0, 7.3))) * 0.8 + 0.1;
        let at = (cell + inside) / SKY_CELLS;
        let starRa = at.x * TAU;
        let sinDec = at.y * 2.0 - 1.0;
        let cosDec = sqrt(max(0.0, 1.0 - sinDec * sinDec));
        let star = vec3f(cosDec * cos(starRa), cosDec * sin(starRa), sinDec);
        let d = eq - star;
        let theta2 = dot(d, d);
        if (theta2 > 36.0 * sigma * sigma) { continue; }
        let colour = SKY_FIELD_COLOURS[min(u32(skyHash(cell + vec2f(2.0, 88.0)) * 10.0), 9u)];
        let lux = 2.54e-6 * pow(10.0, -0.4 * magnitude);
        radiance += colour * lux * transmit * skyStarSpread(theta2, sigma) * resolved * skyTwinkle(skyHash(cell), airMass);
      }
    }
  }
  return radiance;
}

fn skyRadiance(direction: vec3f, footprint: f32, level: f32) -> vec3f {
  let ray = normalize(direction);
  // Above the dip of the sea's horizon: the sky.
  if (ray.y > -SKY_DIP) {
    return skyAbove(ray, footprint) * SKY_WHITE * frame.sky.y;
  }
  // The sea: a mirror tilted by a long, low swell.
  let time = frame.time.x;
  let flat = vec2f(ray.x, ray.z) / max(-ray.y, 1e-3);
  let swell = vec2f(
    skyNoise3(vec3f(flat * 0.035, time * 0.11)) - 0.5,
    skyNoise3(vec3f(flat * 0.035 + 7.3, time * 0.09)) - 0.5);
  let normal = normalize(vec3f(swell.x * SKY_SWELL * 2.0, 1.0, swell.y * SKY_SWELL * 2.0));
  var reflected = reflect(ray, normal);
  reflected.y = max(reflected.y, SKY_DIP * 0.25);
  let cosI = clamp(-dot(ray, normal), 0.0, 1.0);
  // Fresnel for water, unpolarised.
  let n = 1.333;
  let sinT = sqrt(max(0.0, 1.0 - cosI * cosI)) / n;
  let cosT = sqrt(max(0.0, 1.0 - sinT * sinT));
  let rs = (cosI - n * cosT) / (cosI + n * cosT);
  let rp = (n * cosI - cosT) / (n * cosI + cosT);
  let fresnel = 0.5 * (rs * rs + rp * rp);
  // The swell blurs a reflected star as much as it tilts the mirror.
  let blur = sqrt(footprint * footprint + 4.0 * SKY_SWELL * SKY_SWELL * 0.05);
  return skyAbove(normalize(reflected), blur) * fresnel * SKY_WHITE * frame.sky.y;
}
`;
}

module.exports = { CATALOGUE, CELLS, buildSky };
