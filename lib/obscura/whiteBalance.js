// The camera's white balance. The meter (shaders/exposure.js) finds the mean
// colour of the light in view, by dividing what matte surfaces send back by
// their own colour; here that becomes a matrix that moves the picture
// toward neutral as far as an eye in that room would have adapted: CAT16's
// von Kries scaling, by the degree of adaptation CIECAM16 gives for the
// light level (Li et al. 2017). An eye never adapts all the way: lamplight
// stays warm and a moonlit lake blue, only less so than a daylight film
// would have it. Pure, so it is checked in node.

const RGB_TO_XYZ = [
  [0.4123908, 0.3575843, 0.1804808],
  [0.2126390, 0.7151687, 0.0721923],
  [0.0193308, 0.1191948, 0.9505322],
];
const XYZ_TO_CAT16 = [
  [0.401288, 0.650173, -0.051461],
  [-0.250268, 1.204414, 0.045854],
  [-0.002079, 0.048952, 0.953127],
];

const multiply = (a, b) => a.map((row) => b[0].map((_, j) => row.reduce((sum, value, k) => sum + value * b[k][j], 0)));
const apply = (m, v) => m.map((row) => row[0] * v[0] + row[1] * v[1] + row[2] * v[2]);
function invert(m) {
  const [[a, b, c], [d, e, f], [g, h, i]] = m;
  const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g;
  const det = a * A + b * B + c * C;
  return [
    [A / det, (c * h - b * i) / det, (b * f - c * e) / det],
    [B / det, (a * i - c * g) / det, (c * d - a * f) / det],
    [C / det, (b * g - a * h) / det, (a * e - b * d) / det],
  ];
}

const RGB_TO_CAT = multiply(XYZ_TO_CAT16, RGB_TO_XYZ);
const CAT_TO_RGB = invert(RGB_TO_CAT);
const WHITE = apply(RGB_TO_CAT, [1, 1, 1]);
const IDENTITY = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

// CIECAM16's degree of adaptation for a luminance in nits (average surround).
const adaptationDegree = (nits) => 1 - (1 / 3.6) * Math.exp((-Math.max(0, nits) - 42) / 92);

// What light the balance believes in: linear sRGB of unit luminance, its
// cone responses held within what lamps and skies give, so a room whose
// walls are painted does not pass for coloured light.
const LIMIT = 1.7;
function plausible(light) {
  const cone = apply(RGB_TO_CAT, light).map((value, i) => value / WHITE[i]);
  const mid = cone[1];
  if (!(mid > 0)) return [1, 1, 1];
  return cone.map((value) => Math.min(LIMIT, Math.max(1 / LIMIT / 1.6, value / mid)));
}

// The matrix (rows) that balances `light` (linear sRGB), `strength` of the
// way: 0 none, 1 all. Grey of that light keeps its luminance.
function balanceMatrix(light, strength) {
  if (!light || !(strength > 0)) return IDENTITY;
  const gains = plausible(light).map((value) => strength / value + 1 - strength);
  const scaled = CAT_TO_RGB.map((row) => row.map((value, k) => value * gains[k]));
  const matrix = multiply(scaled, RGB_TO_CAT);
  const luminance = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  const k = luminance(light) / Math.max(luminance(apply(matrix, light)), 1e-6);
  return matrix.map((row) => row.map((value) => value * k));
}

// The light the meter's tallies say (sums of r, g, b), or null.
function meteredLight([r, g, b]) {
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return y > 0 ? [r / y, g / y, b / y] : null;
}

// The balance follows the light over about a second and a half, as the eye's
// fast adaptation does; at once when `instant`.
function balanceStep(current, target, dt, instant = false) {
  if (!target) return current;
  if (!current || instant) return target;
  const rate = 1 - Math.exp(-Math.max(0, dt) / 1.5);
  return current.map((value, i) => value + (target[i] - value) * rate);
}

module.exports = { IDENTITY, adaptationDegree, balanceMatrix, balanceStep, meteredLight };
