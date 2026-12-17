// The probe grid that carries bounced light. Probes sit on a regular lattice
// over the scene; each keeps two small octahedral maps (irradiance, and the
// mean and mean square of the distance to the nearest surface) in a texture
// atlas, one tile per probe with a one-texel border so hardware filtering
// never reads a neighbour. The WGSL in shaders/probes.js uses the same
// indexing, written out from these functions.

const MAX_ATLAS = 8192;

// Probes at the centres of cells that fill the box, as close to the asked
// spacing as fits, at least two across each axis. None lies on a face of the
// box: a probe on a floor, ceiling or wall is pushed through it or switched
// off, and the surface it sat on is lit unevenly.
const createProbeGrid = ({ min, max, spacing }) => {
  const extent = [0, 1, 2].map((axis) => max[axis] - min[axis]);
  const counts = [0, 1, 2].map((axis) => Math.max(2, Math.round(extent[axis] / spacing[axis])));
  const actual = [0, 1, 2].map((axis) => extent[axis] / counts[axis]);
  const origin = [0, 1, 2].map((axis) => min[axis] + actual[axis] / 2);
  return { counts, origin, spacing: actual, total: counts[0] * counts[1] * counts[2] };
};

// x fastest, then z, then y: one storey of probes is contiguous.
const probeIndex = (grid, [i, j, k]) => i + grid.counts[0] * (k + grid.counts[2] * j);

const probeCoord = (grid, index) => {
  const [nx, , nz] = grid.counts;
  const i = index % nx;
  const k = Math.floor(index / nx) % nz;
  const j = Math.floor(index / (nx * nz));
  return [i, j, k];
};

const probePosition = (grid, [i, j, k]) => [
  grid.origin[0] + i * grid.spacing[0],
  grid.origin[1] + j * grid.spacing[1],
  grid.origin[2] + k * grid.spacing[2],
];

const signNotZero = (value) => (value >= 0 ? 1 : -1);

// Octahedral mapping of the unit sphere onto [-1, 1]^2.
const octEncode = ([x, y, z]) => {
  const l1 = Math.abs(x) + Math.abs(y) + Math.abs(z);
  let u = x / l1, v = y / l1;
  if (z < 0) {
    const fu = (1 - Math.abs(v)) * signNotZero(u);
    const fv = (1 - Math.abs(u)) * signNotZero(v);
    u = fu;
    v = fv;
  }
  return [u, v];
};

const octDecode = ([u, v]) => {
  let x = u, y = v;
  const z = 1 - Math.abs(u) - Math.abs(v);
  if (z < 0) {
    x = (1 - Math.abs(v)) * signNotZero(u);
    y = (1 - Math.abs(u)) * signNotZero(v);
  }
  const length = Math.hypot(x, y, z);
  return [x / length, y / length, z / length];
};

// The i-th of n directions spread evenly over the sphere.
const GOLDEN = (1 + Math.sqrt(5)) / 2;
const sphericalFibonacci = (i, n) => {
  const phi = 2 * Math.PI * ((i / GOLDEN) % 1);
  const cosTheta = 1 - (2 * i + 1) / n;
  const sinTheta = Math.sqrt(Math.max(0, 1 - cosTheta * cosTheta));
  return [Math.cos(phi) * sinTheta, Math.sin(phi) * sinTheta, cosTheta];
};

// Tiles in rows of `tilesPerRow`, close to square, each interior + 2 wide.
const probeAtlas = (grid, interior) => {
  const tile = interior + 2;
  const tilesPerRow = Math.min(Math.floor(MAX_ATLAS / tile), Math.ceil(Math.sqrt(grid.total)));
  const rows = Math.ceil(grid.total / tilesPerRow);
  if (rows * tile > MAX_ATLAS) throw new Error("Too many probes for one atlas.");
  return {
    interior,
    tile,
    tilesPerRow,
    width: tilesPerRow * tile,
    height: rows * tile,
    origin: (index) => [(index % tilesPerRow) * tile, Math.floor(index / tilesPerRow) * tile],
  };
};

module.exports = { createProbeGrid, probeIndex, probeCoord, probePosition, octEncode, octDecode, sphericalFibonacci, probeAtlas };
