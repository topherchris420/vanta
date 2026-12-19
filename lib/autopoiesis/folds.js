// The score lives on a 1000-unit square. A half turn sends i to 9 - i.
// Each pair shares a paper pattern. The colours on it can be entirely different.
const turn = ([x, y]) => [1000 - x, 1000 - y];
const tilt = ([x, y]) => {
  const a = -0.247;
  const c = Math.cos(a), s = Math.sin(a);
  return [500 + c * (x - 500) - s * (y - 500), 500 + s * (x - 500) + c * (y - 500)];
};

const a = [191, 482], b = [330, 310], c = [584, 271];
const d = [326, 452], e = [460, 365], f = [625, 387];
const g = [472, 456], h = [393, 534];
const half = [
  [a, [236, 386], b, e, d],
  [b, [477, 292], c, f, e],
  [c, [746, 382], turn(a), turn(d), f],
  [d, e, f, turn(h), g],
  [d, g, turn(h), [500, 500], h, turn(f)],
].map((points) => points.map(tilt));

const shapes = [...half, ...half.map((points) => points.map(turn)).reverse()];
const centres = shapes.map((points) =>
  [0, 1].map((i) => points.reduce((sum, p) => sum + p[i], 0) / points.length)
);

function inside(points, x, y) {
  let hit = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [u, v] = points[i], [w, z] = points[j];
    if ((v > y) !== (z > y) && x < u + ((w - u) * (y - v)) / (z - v)) hit = !hit;
  }
  return hit;
}

const foldAt = (x, y) => shapes.findIndex((shape) => inside(shape, x, y));

// One cotton swab every five units, clear of the seam. Reflected pairs have
// identical probes, down to the half-pixel convention at even resolutions.
const probes = shapes.slice(0, 5).map((polygon) => {
  const points = [];
  for (let y = 202.5; y < 800; y += 5) {
    for (let x = 152.5; x < 850; x += 5) {
      if (inside(polygon, x, y) && [[8, 0], [-8, 0], [0, 8], [0, -8]].every(
        ([dx, dy]) => inside(polygon, x + dx, y + dy))) points.push([x, y]);
    }
  }
  return points;
});
probes.push(...probes.map((p) => p.map(turn)).reverse());

const clamp = (x) => Math.max(0, Math.min(1, x));
const snap = (x, levels) => Math.round(clamp(x) * levels) / levels;

// Read visible RGBA alone. Neutral dark marks speak too. White or unmarked
// ivory is a real rest. Saturation can be a stronger ink than darkness.
function readFold({ data, width, height }, index) {
  const swabs = probes[index];
  let weight = 0, red = 0, green = 0, blue = 0, high = 0, low = 0, stark = 0;
  // Split the ink into five equal populations from the top edge down.
  // We kept the opposite cut's probe order, so turn this measure over too.
  const ribs = [0, 0, 0, 0, 0], counts = [0, 0, 0, 0, 0];
  for (let j = 0; j < swabs.length; j++) {
    const [x, y] = swabs[j];
    const i = 4 * (Math.floor(x * width / 1000) + width * Math.floor(y * height / 1000));
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const chroma = Math.max(r, g, b) - Math.min(r, g, b);
    const dark = 236 - (r * 0.26 + g * 0.59 + b * 0.15);
    const ink = clamp(Math.max((dark - 22) / 161, (chroma - 38) / 164)) * data[i + 3] / 255;
    const band = Math.floor(5 * j / swabs.length);
    ribs[band] += ink;
    counts[band]++;
    weight += ink;
    red += r * ink;
    green += g * ink;
    blue += b * ink;
    stark += ink * ink;
    if (y < centres[index][1]) high += ink;
    else low += ink;
  }
  if (weight < swabs.length * 0.045) return null;
  const rgb = [red, green, blue].map((v) => v / weight);
  const [r, g, b] = rgb;
  const angle = Math.atan2(Math.sqrt(3) * (g - b), 2 * r - g - b);
  const grey = Math.max(...rgb) - Math.min(...rgb) < 23;
  const hue = grey ? 12 : (Math.round((angle / Math.PI) * 6) + 12) % 12;
  const pressure = weight / swabs.length;
  const contour = ribs.map((sum, j) => snap(sum / counts[j], 32));
  return {
    hue,
    contour: index < 5 ? contour : contour.reverse(),
    pressure: snap(pressure, 24),
    lift: snap(high / (high + low), 20),
    grain: snap(2 * Math.sqrt(Math.max(0, stark / swabs.length - pressure ** 2)), 16),
  };
}

const readPaper = (pixels) => shapes.map((_, i) => readFold(pixels, i));
module.exports = { shapes, centres, foldAt, turn, readFold, readPaper };
