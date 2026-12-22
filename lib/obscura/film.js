// The camera's film: what turns the light in the scene into a picture, past
// the lens. White balance by chromatic adaptation to the scene's light, the
// AgX curve (highlights roll off toward white as film's do, rather than
// clipping in their own hue), the shift to rod vision where there is too
// little light for cones, and shot noise where the camera adds gain. Pure,
// so it is checked in node; shaders/output.js draws the same maths, its
// AgX constants written from these.
//
// Scenes opt in through bridge.camera(): { kelvin, adaptation, curve:
// "agx", grain, mesopic }. Without one the uniform is the identity with
// every effect off, and the picture is as it was.

// Linear Rec.709 (D65) to CIE XYZ, and back.
const RGB_TO_XYZ = [
  0.4124564, 0.3575761, 0.1804375,
  0.2126729, 0.7151522, 0.072175,
  0.0193339, 0.119192, 0.9503041,
];
const XYZ_TO_RGB = [
  3.2404542, -1.5371385, -0.4985314,
  -0.969266, 1.8760108, 0.041556,
  0.0556434, -0.2040259, 1.0572252,
];
// CAT16's cone space (Li et al. 2017), and its inverse.
const CAT16 = [
  0.401288, 0.650173, -0.051461,
  -0.250268, 1.204414, 0.045854,
  -0.002079, 0.048952, 0.953127,
];
const D65 = [0.95047, 1, 1.08883];

const multiply = (a, b) => {
  const out = new Array(9).fill(0);
  for (let r = 0; r < 3; r += 1) {
    for (let c = 0; c < 3; c += 1) {
      for (let k = 0; k < 3; k += 1) out[r * 3 + c] += a[r * 3 + k] * b[k * 3 + c];
    }
  }
  return out;
};
const transform = (m, [x, y, z]) => [m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z];

function invert(m) {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h;
  const B = -(d * i - f * g);
  const C = d * h - e * g;
  const det = a * A + b * B + c * C;
  return [
    A / det, -(b * i - c * h) / det, (b * f - c * e) / det,
    B / det, (a * i - c * g) / det, -(a * f - c * d) / det,
    C / det, -(a * h - b * g) / det, (a * e - b * d) / det,
  ];
}
const CAT16_INVERSE = invert(CAT16);
const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];

// The chromaticity of a black body (Kim et al.'s cubic spline of the
// Planckian locus, 1667–25000 K).
function planckianXy(kelvin) {
  const t = Math.max(1667, Math.min(25000, kelvin));
  const x = t <= 4000
    ? -0.2661239e9 / t ** 3 - 0.2343589e6 / t ** 2 + 0.8776956e3 / t + 0.17991
    : -3.0258469e9 / t ** 3 + 2.1070379e6 / t ** 2 + 0.2226347e3 / t + 0.24039;
  let y;
  if (t <= 2222) y = -1.1063814 * x ** 3 - 1.3481102 * x ** 2 + 2.18555832 * x - 0.20219683;
  else if (t <= 4000) y = -0.9549476 * x ** 3 - 1.37418593 * x ** 2 + 2.09137015 * x - 0.16748867;
  else y = 3.081758 * x ** 3 - 5.8733867 * x ** 2 + 3.75112997 * x - 0.37001483;
  return [x, y];
}

// A 3 x 3 matrix on linear Rec.709, row-major, that adapts light of a black
// body at `kelvin` toward D65 white by `adaptation` (0 none, 1 entirely):
// von Kries gains in CAT16's cone space. Scaled so the illuminant's white
// keeps its luminance: white balance changes colour, not exposure.
function whiteBalance({ kelvin, adaptation = 0 } = {}) {
  const degree = Math.max(0, Math.min(1, adaptation));
  if (!Number.isFinite(kelvin) || degree === 0) return [...IDENTITY];
  const [x, y] = planckianXy(kelvin);
  const source = [x / y, 1, (1 - x - y) / y];
  const from = transform(CAT16, source);
  const to = transform(CAT16, D65);
  const gains = from.map((value, i) => degree * (to[i] / value) + (1 - degree));
  const diagonal = [gains[0], 0, 0, 0, gains[1], 0, 0, 0, gains[2]];
  const m = multiply(XYZ_TO_RGB, multiply(CAT16_INVERSE, multiply(diagonal, multiply(CAT16, RGB_TO_XYZ))));
  const white = transform(m, transform(XYZ_TO_RGB, source));
  const y709 = 0.2126 * white[0] + 0.7152 * white[1] + 0.0722 * white[2];
  return m.map((value) => value / y709);
}

// AgX (Troy Sobotka's), in the form three.js and Filament draw it: the
// picture's light taken into Rec.2020, inset toward the achromatic (with a
// small rotation of the primaries that keeps warm hues from drifting) so
// that bright saturated light desaturates on its way to white, a log window
// around middle grey, a sigmoid, out again, and back to Rec.709. Columns,
// as WGSL's mat3x3f takes them.
const REC709_TO_REC2020_COLUMNS = [
  [0.6274, 0.0691, 0.0164],
  [0.3293, 0.9195, 0.088],
  [0.0433, 0.0113, 0.8956],
];
const REC2020_TO_REC709_COLUMNS = [
  [1.6605, -0.1246, -0.0182],
  [-0.5876, 1.1329, -0.1006],
  [-0.0728, -0.0083, 1.1187],
];
const AGX_INSET_COLUMNS = [
  [0.856627153315983, 0.137318972929847, 0.11189821299995],
  [0.0951212405381588, 0.761241990602591, 0.0767994186031903],
  [0.0482516061458583, 0.101439036467562, 0.811302368396859],
];
const AGX_OUTSET_COLUMNS = [
  [1.1271005818144368, -0.1413297634984383, -0.14132976349843826],
  [-0.11060664309660323, 1.157823702216272, -0.11060664309660294],
  [-0.016493938717834573, -0.016493938717834257, 1.2519364065950405],
];
const AGX_WINDOW = { minEv: -12.47393, maxEv: 4.026069 };
// The sigmoid, a polynomial in the window's 0..1 (highest power first).
const AGX_CONTRAST = [15.5, -40.14, 31.96, -6.868, 0.4298, 0.1191, -0.00232];
// The engine exposes the meter's average to 1/9.6 of full scale (saturation
// based, units.js); AgX wants middle grey at 0.18.
const AGX_GAIN = 0.18 * 9.6;

const byColumns = (columns, [r, g, b]) => [0, 1, 2].map((row) => columns[0][row] * r + columns[1][row] * g + columns[2][row] * b);
const contrast = (x) => AGX_CONTRAST.reduce((sum, coefficient) => sum * x + coefficient, 0);

// The print made from it: `contrast` is a power on the curve's output and
// `saturation` spreads the colours from their own grey, as a look is graded
// onto AgX elsewhere. One of each is the curve as it stands.
const look = (rgb, contrastPower, saturation) => {
  const printed = rgb.map((value) => Math.max(0, value) ** contrastPower);
  const grey = 0.2126 * printed[0] + 0.7152 * printed[1] + 0.0722 * printed[2];
  return printed.map((value) => grey + saturation * (value - grey));
};

// Scene-referred linear (middle grey 0.18) to display-referred linear.
function agx(rgb, { contrast: power = 1, saturation = 1 } = {}) {
  const inset = byColumns(AGX_INSET_COLUMNS, byColumns(REC709_TO_REC2020_COLUMNS, rgb)).map((value) => {
    const ev = Math.min(AGX_WINDOW.maxEv, Math.max(AGX_WINDOW.minEv, Math.log2(Math.max(value, 1e-10))));
    return contrast((ev - AGX_WINDOW.minEv) / (AGX_WINDOW.maxEv - AGX_WINDOW.minEv));
  });
  const display2020 = byColumns(AGX_OUTSET_COLUMNS, look(inset, power, saturation)).map((value) => Math.max(0, value) ** 2.2);
  return byColumns(REC2020_TO_REC709_COLUMNS, display2020).map((value) => Math.min(1, Math.max(0, value)));
}

// Rods and cones, as a camera's picture of the night shows them rather than
// a dark-adapted eye: colour holds on what the lamps light (a few tenths of
// a nit and up) and fades into the dark beyond, which is all rods below a
// thousandth of a nit; smooth in log luminance.
const MESOPIC = { scotopic: 0.001, photopic: 0.3 };
function mesopicWeight(nits) {
  const low = Math.log10(MESOPIC.scotopic);
  const high = Math.log10(MESOPIC.photopic);
  const t = Math.max(0, Math.min(1, (Math.log10(Math.max(nits, 0)) - low) / (high - low)));
  return 1 - t * t * (3 - 2 * t);
}

// Scotopic luminance (Larson, Rushmeier and Piatko 1997) from linear
// Rec.709, scaled so D65 white reads its photopic luminance: lamplight
// reads darker to rods, starlit blue brighter.
const SCOTOPIC_ROW = [-0.702, 1.039, 0.433];
const SCOTOPIC_WHITE = SCOTOPIC_ROW[0] * D65[0] + SCOTOPIC_ROW[1] * D65[1] + SCOTOPIC_ROW[2] * D65[2];
const SCOTOPIC_RGB = [0, 1, 2].map((column) =>
  (SCOTOPIC_ROW[0] * RGB_TO_XYZ[column] + SCOTOPIC_ROW[1] * RGB_TO_XYZ[3 + column] + SCOTOPIC_ROW[2] * RGB_TO_XYZ[6 + column]) / SCOTOPIC_WHITE);
const scotopic = ([r, g, b]) => SCOTOPIC_RGB[0] * r + SCOTOPIC_RGB[1] * g + SCOTOPIC_RGB[2] * b;

// Shot noise. A full-scale pixel collects FULL_WELL photons at the base
// sensitivity; below BASE_EV the camera raises its gain (fewer photons for
// the same picture value), to at most MAX_GAIN.
const GRAIN = { fullWell: 120000, baseEv: 7, maxGain: 16, cap: 0.25 };
const grainWell = (ev100) => GRAIN.fullWell * Math.min(1, Math.max(1 / GRAIN.maxGain, 2 ** (ev100 - GRAIN.baseEv)));
// The relative noise of a pixel exposed to `exposed` of full scale.
function grainSigma(exposed, ev100) {
  if (!(exposed > 0)) return 0;
  return Math.min(GRAIN.cap, 1 / Math.sqrt(exposed * grainWell(ev100)));
}

// The output pass's uniform: the white balance as mat3x3f (three vec4
// columns), then curve (1 AgX, 0 the engine's Neutral), the gain into the
// curve, the grain's well (0: no grain) and how far colour fades to rod
// vision (0 none; `mesopic: true` is all the way, a number that share), and
// last the print's contrast and saturation.
function cameraUniform(camera, ev100) {
  const values = new Float32Array(20);
  const m = camera ? whiteBalance(camera) : IDENTITY;
  for (let column = 0; column < 3; column += 1) {
    for (let row = 0; row < 3; row += 1) values[column * 4 + row] = m[row * 3 + column];
  }
  const curve = camera?.curve === "agx" ? 1 : 0;
  values[12] = curve;
  values[13] = curve ? AGX_GAIN : 1;
  values[14] = camera?.grain ? grainWell(ev100) : 0;
  const mesopic = camera?.mesopic;
  values[15] = typeof mesopic === "number" ? Math.max(0, Math.min(1, mesopic)) : mesopic ? 1 : 0;
  values[16] = camera?.contrast ?? 1;
  values[17] = camera?.saturation ?? 1;
  return values;
}

module.exports = {
  AGX_CONTRAST,
  AGX_GAIN,
  AGX_INSET_COLUMNS,
  AGX_OUTSET_COLUMNS,
  AGX_WINDOW,
  GRAIN,
  MESOPIC,
  REC2020_TO_REC709_COLUMNS,
  REC709_TO_REC2020_COLUMNS,
  SCOTOPIC_RGB,
  agx,
  cameraUniform,
  grainSigma,
  grainWell,
  mesopicWeight,
  planckianXy,
  scotopic,
  whiteBalance,
};
