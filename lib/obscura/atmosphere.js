// The sky, worked out rather than photographed: sunlight scattered by air
// (Rayleigh), by haze (Mie) and absorbed by ozone in a shell round the
// Earth. Everything outdoors follows from the sun's height: how bright the
// sky is and where, the colour and strength of the sun that reaches the
// ground, and the light a cloud or a summit still catches after the ground
// has lost it.
//
// The method is Hillaire's (2020, "A Scalable and Production Ready Sky and
// Atmosphere Rendering Technique"): a table of transmittance, a table of all
// the light scattered more than once, then one march along each view ray. The
// coefficients are Bruneton's (2017) at 680, 550 and 440 nm. Pure arithmetic,
// so it is checked in node, and fast enough on the CPU (a few tens of
// milliseconds) to run whenever the sun moves.
//
// Angles in radians, distances in metres, light in lux and nits.

const { luminance } = require("./units");

const GROUND = 6360e3;
const TOP = 6460e3;
const RAYLEIGH = { scattering: [5.802e-6, 13.558e-6, 33.1e-6], height: 8000 };
// Haze: clean mountain air has about this much; `haze` scales it.
const MIE = { scattering: 3.996e-6, extinction: 4.44e-6, height: 1200, g: 0.8 };
const OZONE = { absorption: [0.65e-6, 1.881e-6, 0.085e-6], centre: 25000, reach: 15000 };
const GROUND_ALBEDO = [0.06, 0.08, 0.09];
// The sun above the atmosphere: its illuminance, and its colour against a
// D65 white (a 5778 K body is a little warmer).
const SOLAR_LUX = 128000;
const SOLAR_COLOUR = (() => {
  const raw = [1.07, 0.985, 0.945];
  const y = luminance(raw);
  return raw.map((c) => c / y);
})();
const SUN_RADIUS = (0.267 * Math.PI) / 180;

const TRANSMITTANCE = { width: 160, height: 48, steps: 40 };
const MULTIPLE = { size: 20, steps: 20, directions: 8 };
// The sky's table: angle from the sun's bearing (0 to pi) across, height
// above the horizon up, both finest where the sky changes fastest.
const SKY_TABLE = { width: 48, height: 64, steps: 36 };
// Heights the light arriving at clouds and mountains is tabulated at.
const COLUMN = { levels: 16, top: 12000 };

const clamp = (x, low, high) => Math.min(high, Math.max(low, x));

const densities = (altitude) => {
  const h = Math.max(altitude, 0);
  return [
    Math.exp(-h / RAYLEIGH.height),
    Math.exp(-h / MIE.height),
    Math.max(0, 1 - Math.abs(h - OZONE.centre) / OZONE.reach),
  ];
};

const distanceToTop = (r, mu) => Math.max(0, -r * mu + Math.sqrt(Math.max(r * r * (mu * mu - 1) + TOP * TOP, 0)));
const distanceToGround = (r, mu) => {
  const under = r * r * (mu * mu - 1) + GROUND * GROUND;
  return mu < 0 && under >= 0 ? -r * mu - Math.sqrt(under) : Infinity;
};
// The cosine below which a ray from r meets the Earth.
const horizonCosine = (r) => -Math.sqrt(Math.max(0, 1 - (GROUND / r) ** 2));

const rayleighPhase = (cosine) => (3 / (16 * Math.PI)) * (1 + cosine * cosine);
// Cornette and Shanks: Henyey and Greenstein's lobe, kept physical at the sides.
const miePhase = (cosine, g = MIE.g) => {
  const g2 = g * g;
  return ((3 / (8 * Math.PI)) * (1 - g2) * (1 + cosine * cosine)) / ((2 + g2) * (1 + g2 - 2 * g * cosine) ** 1.5);
};

/**
 * An atmosphere with `haze` times clean air's aerosol.
 * sunlight(elevation, altitude): lux facing the sun, RGB.
 * radiance(height, away, elevation): nits of clear sky, RGB.
 * skyTable(elevation), column(elevation): what the outdoors shader reads.
 */
function createAtmosphere({ haze = 1 } = {}) {
  const mieScattering = MIE.scattering * haze;
  const mieExtinction = MIE.extinction * haze;
  const extinction = ([dr, dm, d0], out) => {
    for (let c = 0; c < 3; c += 1) out[c] = RAYLEIGH.scattering[c] * dr + mieExtinction * dm + OZONE.absorption[c] * d0;
    return out;
  };

  // Transmittance to the top of the atmosphere, by altitude and cosine.
  const H = Math.sqrt(TOP * TOP - GROUND * GROUND);
  const table = new Float64Array(TRANSMITTANCE.width * TRANSMITTANCE.height * 3);
  const sigma = [0, 0, 0];
  for (let j = 0; j < TRANSMITTANCE.height; j += 1) {
    const rho = (H * j) / (TRANSMITTANCE.height - 1);
    const r = Math.sqrt(rho * rho + GROUND * GROUND);
    const nearest = TOP - r;
    const farthest = rho + H;
    for (let i = 0; i < TRANSMITTANCE.width; i += 1) {
      const d = nearest + ((farthest - nearest) * i) / (TRANSMITTANCE.width - 1);
      const mu = d === 0 ? 1 : clamp((H * H - rho * rho - d * d) / (2 * r * d), -1, 1);
      const depth = [0, 0, 0];
      const dt = d / TRANSMITTANCE.steps;
      for (let s = 0; s < TRANSMITTANCE.steps; s += 1) {
        const t = (s + 0.5) * dt;
        extinction(densities(Math.sqrt(r * r + t * t + 2 * r * mu * t) - GROUND), sigma);
        for (let c = 0; c < 3; c += 1) depth[c] += sigma[c] * dt;
      }
      const o = (j * TRANSMITTANCE.width + i) * 3;
      for (let c = 0; c < 3; c += 1) table[o + c] = Math.exp(-depth[c]);
    }
  }
  const transmittance = (r, mu, out) => {
    const rho = Math.sqrt(Math.max(r * r - GROUND * GROUND, 0));
    const d = distanceToTop(r, mu);
    const nearest = TOP - r;
    const farthest = rho + H;
    const x = clamp(farthest > nearest ? (d - nearest) / (farthest - nearest) : 0, 0, 1) * (TRANSMITTANCE.width - 1);
    const y = clamp(rho / H, 0, 1) * (TRANSMITTANCE.height - 1);
    const i = Math.min(Math.floor(x), TRANSMITTANCE.width - 2);
    const j = Math.min(Math.floor(y), TRANSMITTANCE.height - 2);
    const fx = x - i;
    const fy = y - j;
    const o = (j * TRANSMITTANCE.width + i) * 3;
    const w = TRANSMITTANCE.width * 3;
    for (let c = 0; c < 3; c += 1) {
      out[c] = (table[o + c] * (1 - fx) + table[o + 3 + c] * fx) * (1 - fy) + (table[o + w + c] * (1 - fx) + table[o + w + 3 + c] * fx) * fy;
    }
    return out;
  };
  // The share of the sun's light that reaches r: through the air, and past
  // the edge of the Earth, which hides the disc bit by bit.
  const sunReaching = (r, mu, out) => {
    transmittance(r, mu, out);
    const over = (mu - horizonCosine(r)) / Math.sin(SUN_RADIUS);
    const visible = clamp(over * 0.5 + 0.5, 0, 1);
    const share = visible * visible * (3 - 2 * visible);
    for (let c = 0; c < 3; c += 1) out[c] *= share;
    return out;
  };

  // Light scattered more than once, per unit of sunlight, by altitude and
  // the sun's cosine: isotropic, every order summed as a geometric series.
  let multiple = null;
  const n = MULTIPLE.size;
  const buildMultiple = () => {
    multiple = new Float64Array(n * n * 3);
    const t0 = [0, 0, 0];
    const toSun = [0, 0, 0];
    for (let j = 0; j < n; j += 1) {
      const r = GROUND + 10 + ((TOP - GROUND - 20) * j) / (n - 1);
      for (let i = 0; i < n; i += 1) {
        const muS = -1 + (2 * i) / (n - 1);
        const sinS = Math.sqrt(1 - muS * muS);
        const second = [0, 0, 0];
        const again = [0, 0, 0];
        for (let a = 0; a < MULTIPLE.directions; a += 1) {
          const mu = -1 + (2 * (a + 0.5)) / MULTIPLE.directions;
          const sin = Math.sqrt(1 - mu * mu);
          for (let b = 0; b < MULTIPLE.directions; b += 1) {
            const phi = (2 * Math.PI * (b + 0.5)) / MULTIPLE.directions;
            const cosine = mu * muS + sin * sinS * Math.cos(phi);
            const toGround = distanceToGround(r, mu);
            const length = Math.min(toGround, distanceToTop(r, mu));
            const dt = length / MULTIPLE.steps;
            const through = [1, 1, 1];
            for (let s = 0; s < MULTIPLE.steps; s += 1) {
              const t = (s + 0.3) * dt;
              const rt = Math.sqrt(r * r + t * t + 2 * r * mu * t);
              const d = densities(rt - GROUND);
              extinction(d, sigma);
              sunReaching(rt, clamp((r * muS + t * cosine) / rt, -1, 1), toSun);
              for (let c = 0; c < 3; c += 1) {
                const scattered = RAYLEIGH.scattering[c] * d[0] + mieScattering * d[1];
                const step = Math.exp(-sigma[c] * dt);
                const share = (through[c] * (1 - step)) / Math.max(sigma[c], 1e-12);
                second[c] += (scattered * toSun[c] * share) / (4 * Math.PI);
                again[c] += scattered * share;
                through[c] *= step;
              }
            }
            if (toGround < Infinity) {
              const muG = clamp((r * muS + toGround * cosine) / GROUND, -1, 1);
              sunReaching(GROUND, muG, t0);
              for (let c = 0; c < 3; c += 1) second[c] += (through[c] * t0[c] * Math.max(muG, 0) * GROUND_ALBEDO[c]) / Math.PI;
            }
          }
        }
        const o = (j * n + i) * 3;
        const count = MULTIPLE.directions ** 2;
        for (let c = 0; c < 3; c += 1) multiple[o + c] = second[c] / count / (1 - again[c] / count);
      }
    }
  };
  const scatteredAgain = (r, mu, out) => {
    if (!multiple) buildMultiple();
    const x = clamp((mu + 1) / 2, 0, 1) * (n - 1);
    const y = clamp((r - GROUND) / (TOP - GROUND), 0, 1) * (n - 1);
    const i = Math.min(Math.floor(x), n - 2);
    const j = Math.min(Math.floor(y), n - 2);
    const fx = x - i;
    const fy = y - j;
    const o = (j * n + i) * 3;
    for (let c = 0; c < 3; c += 1) {
      out[c] = (multiple[o + c] * (1 - fx) + multiple[o + 3 + c] * fx) * (1 - fy) + (multiple[o + n * 3 + c] * (1 - fx) + multiple[o + n * 3 + 3 + c] * fx) * fy;
    }
    return out;
  };

  // March one view ray. air: Rayleigh's light and everything scattered more
  // than once; glow: the haze's, still to be multiplied by its phase, which
  // peaks too sharply round the sun to be kept in a table.
  const toSun = [0, 0, 0];
  const soft = [0, 0, 0];
  const march = (height, away, elevation, steps, altitude, air, glow) => {
    const r = GROUND + altitude;
    const mu = Math.sin(height);
    const muS = Math.sin(elevation);
    const cosine = mu * muS + Math.cos(height) * Math.cos(elevation) * Math.cos(away);
    const length = Math.min(distanceToGround(r, mu), distanceToTop(r, mu));
    const through = [1, 1, 1];
    const phase = rayleighPhase(cosine);
    let before = 0;
    air.fill(0);
    glow.fill(0);
    for (let s = 1; s <= steps; s += 1) {
      const end = length * (s / steps) ** 2;
      const dt = end - before;
      const t = before + dt * 0.4;
      before = end;
      const rt = Math.sqrt(r * r + t * t + 2 * r * mu * t);
      const d = densities(rt - GROUND);
      extinction(d, sigma);
      const muT = clamp((r * muS + t * cosine) / rt, -1, 1);
      sunReaching(rt, muT, toSun);
      scatteredAgain(rt, muT, soft);
      for (let c = 0; c < 3; c += 1) {
        const step = Math.exp(-sigma[c] * dt);
        const share = ((through[c] * (1 - step)) / Math.max(sigma[c], 1e-12)) * SOLAR_LUX * SOLAR_COLOUR[c];
        const rayleigh = RAYLEIGH.scattering[c] * d[0];
        const mie = mieScattering * d[1];
        air[c] += share * (rayleigh * phase * toSun[c] + (rayleigh + mie) * soft[c]);
        glow[c] += share * mie * toSun[c];
        through[c] *= step;
      }
    }
    return cosine;
  };

  const sunlight = (elevation, altitude = 0) => {
    const out = sunReaching(GROUND + Math.max(altitude, 1), Math.sin(elevation), [0, 0, 0]);
    return out.map((t, c) => t * SOLAR_LUX * SOLAR_COLOUR[c]);
  };

  const radiance = (height, away, elevation, altitude = 500) => {
    const air = [0, 0, 0];
    const glow = [0, 0, 0];
    const cosine = march(height, away, elevation, 48, altitude, air, glow);
    return air.map((a, c) => a + glow[c] * miePhase(cosine));
  };

  // Two tables stacked, RGBA float: the air's light, then the haze's.
  // `coarse` divides its size and steps, for a sun on the move.
  const skyTable = (elevation, altitude = 500, coarse = 1) => {
    const [width, height, steps] = [SKY_TABLE.width, SKY_TABLE.height, SKY_TABLE.steps].map((n) => n / coarse);
    const data = new Float32Array(width * height * 2 * 4);
    const air = [0, 0, 0];
    const glow = [0, 0, 0];
    for (let j = 0; j < height; j += 1) {
      const up = ((j / (height - 1)) ** 2 * Math.PI) / 2;
      for (let i = 0; i < width; i += 1) {
        const away = (i / (width - 1)) ** 2 * Math.PI;
        march(up, away, elevation, steps, altitude, air, glow);
        const o = (j * width + i) * 4;
        data.set([...air, 1], o);
        data.set([...glow, 1], o + width * height * 4);
      }
    }
    return { width, height: height * 2, data };
  };

  // By altitude: the sunlight arriving there, then the soft light round it
  // (nits from every side), both RGBA.
  const column = (elevation) => {
    const data = new Float32Array(COLUMN.levels * 8);
    const mu = Math.sin(elevation);
    for (let i = 0; i < COLUMN.levels; i += 1) {
      const r = GROUND + 1 + (COLUMN.top * i) / (COLUMN.levels - 1);
      sunReaching(r, mu, toSun);
      scatteredAgain(r, mu, soft);
      for (let c = 0; c < 3; c += 1) {
        data[i * 4 + c] = toSun[c] * SOLAR_LUX * SOLAR_COLOUR[c];
        data[(COLUMN.levels + i) * 4 + c] = soft[c] * SOLAR_LUX * SOLAR_COLOUR[c];
      }
    }
    return data;
  };

  // Lux on level ground from the whole sky, the sun itself left out.
  const skylight = (elevation) => {
    const sum = [0, 0, 0];
    const rings = 10;
    const spokes = 12;
    const air = [0, 0, 0];
    const glow = [0, 0, 0];
    for (let a = 0; a < rings; a += 1) {
      // Even steps of sine squared: each ring brings an equal share.
      const up = Math.asin(Math.sqrt((a + 0.5) / rings));
      for (let b = 0; b < spokes; b += 1) {
        const cosine = march(up, (Math.PI * (b + 0.5)) / spokes, elevation, 24, 0, air, glow);
        for (let c = 0; c < 3; c += 1) sum[c] += ((air[c] + glow[c] * miePhase(cosine)) * Math.PI) / (rings * spokes);
      }
    }
    return sum;
  };

  return { column, radiance, skyTable, skylight, sunlight, transmittance: (altitude, elevation) => transmittance(GROUND + altitude, Math.sin(elevation), [0, 0, 0]) };
}

module.exports = {
  COLUMN,
  GROUND,
  MIE,
  RAYLEIGH,
  SKY_TABLE,
  SOLAR_COLOUR,
  SOLAR_LUX,
  SUN_RADIUS,
  createAtmosphere,
  miePhase,
  rayleighPhase,
};
