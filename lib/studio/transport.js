// The same basis is used by the offline path tracer and the live renderer.
// Directions are in studio coordinates. A probe stores (mean,x,y,z) for
// each colour, already convolved with the cosine of the receiving surface.
const GRID = { counts: [32, 7, 28], inset: 0.19 };
const PENDANTS = ["writing", "instruments", "worlds", "art", "music"];
const SOURCES = ["sky", "fixtures", ...PENDANTS, "reading", "monitor"];
const STRIDE = 12;
const COUNT = GRID.counts.reduce((a, b) => a * b);
const LIGHTS = SOURCES.length;

// Contribution of one incoming direction to the constant and linear
// spherical harmonics of irradiance. For a uniform distribution on the
// sphere the MC weight is 4π/N. The clamped cosine has coefficients 1/4
// and 1/2 for these two Legendre terms.
function project(output, offset, radiance, x, y, z, weight) {
  for (let c = 0; c < 3; c++) {
    const value = radiance[c] * Math.PI * weight;
    output[offset++] += value;
    output[offset++] += value * 2 * x;
    output[offset++] += value * 2 * y;
    output[offset++] += value * 2 * z;
  }
}

function position(studio, index) {
  const [nx, ny, nz] = GRID.counts;
  const { x, z } = studio.bounds;
  const point = (lo, hi, i, size) => lo + GRID.inset + i * (hi - lo - 2 * GRID.inset) / (size - 1);
  return [
    point(...x, index % nx, nx),
    point(0, studio.height, Math.floor(index / nx) % ny, ny),
    point(...z, Math.floor(index / (nx * ny)), nz),
  ];
}

// Baseline flux in the lamp atlas. The five dimmer values in that bake
// correspond to an empty room at 0.32 * 13 candela. The projection room
// uses a dimmer fixture. The reading lamp was off and the monitor idle.
const atlasPower = [4.16, 4.16, 2.288, 4.16, 4.16, 0];
const monitorIdle = [0.250158, 0.887923, 0.539479].map(c => c * 0.5);
const moon = [0.025, 0.095, 0.32];

// Unpack once in GPU slab order. Keep all light contributions to a
// coefficient adjacent and fold the resting lights into the fixed term.
// This turns a change of power into a single dot product per coefficient.
function prepare(data, decode = value => value) {
  const block = COUNT * STRIDE;
  const packed = new Float32Array(block * LIGHTS);
  let dest = 0;
  for (let c = 0; c < 3; c++) {
    for (let i = 0; i < COUNT; i++) {
      for (let k = 0; k < 4; k++, dest += LIGHTS) {
        const j = i * STRIDE + c * 4 + k;
        packed[dest] = decode(data[j]);
        let fixed = decode(data[block + j]);
        for (let s = 2; s < LIGHTS; s++) {
          const response = decode(data[s * block + j]);
          packed[dest + s] = response;
          fixed += response * (s === LIGHTS - 1 ? monitorIdle[c] : atlasPower[s - 2]);
        }
        packed[dest + 1] = fixed;
      }
    }
  }
  return packed;
}

// Two RGB volumes, each colour occupying one RGBA slab. The first holds
// the complete field and the second holds the signed change from the
// detailed lightmaps. Both use exactly the same change in incident light.
function relight(basis, powers, out, encode) {
  const night = powers[0], fixtureScale = 1 + 0.45 * night;
  const delta = atlasPower.map((value, i) => powers[i+1] - fixtureScale * value);
  let j = 0;
  for (let c = 0; c < 3; c++) {
    const daylight = 1 + (moon[c] - 1) * night;
    delta[atlasPower.length] = powers[7 + c] - fixtureScale * monitorIdle[c];
    const end = (c + 1) * COUNT * 4;
    for (let i = c * COUNT * 4; i < end; i++, j += LIGHTS) {
      let correction = 0;
      for (let s = 0; s < LIGHTS - 2; s++) correction += delta[s] * basis[j + 2 + s];
      out[i] = encode(daylight * basis[j] + fixtureScale * basis[j+1] + correction);
      out[COUNT * STRIDE + i] = encode(correction);
    }
  }
}

module.exports = { GRID, COUNT, STRIDE, LIGHTS, PENDANTS, SOURCES, position, project, prepare, relight };
