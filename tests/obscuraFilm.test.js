const assert = require("node:assert/strict");
const test = require("node:test");

const film = require("../lib/obscura/film");
const { blackbody } = require("../lib/titanic/astronomy");

const luminance = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const apply = (m, [r, g, b]) => [m[0] * r + m[1] * g + m[2] * b, m[3] * r + m[4] * g + m[5] * b, m[6] * r + m[7] * g + m[8] * b];
const near = (actual, expected, tolerance, label) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${label ?? ""} ${actual} is not within ${tolerance} of ${expected}`);

test("planckianXy follows the Planckian locus", () => {
  const [x, y] = film.planckianXy(6504);
  near(x, 0.3135, 0.004, "x at 6504 K");
  near(y, 0.3237, 0.006, "y at 6504 K");
  const [x24, y24] = film.planckianXy(2400);
  near(x24, 0.486, 0.004, "x at 2400 K");
  near(y24, 0.414, 0.004, "y at 2400 K");
});

test("full white balance to a 2400 K lamp makes its light white", () => {
  const m = film.whiteBalance({ kelvin: 2400, adaptation: 1 });
  const white = apply(m, blackbody(2400));
  white.forEach((c, i) => near(c, 1, 0.02, `channel ${i}`));
});

test("no adaptation is the identity", () => {
  const m = film.whiteBalance({ kelvin: 2400, adaptation: 0 });
  [1, 0, 0, 0, 1, 0, 0, 0, 1].forEach((v, i) => near(m[i], v, 1e-9, `m[${i}]`));
});

test("white balance keeps the illuminant's luminance", () => {
  for (const adaptation of [1, 0.8]) {
    const m = film.whiteBalance({ kelvin: 2400, adaptation });
    near(luminance(apply(m, blackbody(2400))), 1, 1e-3, `adaptation ${adaptation}`);
  }
});

test("partial white balance leaves the lamps warm", () => {
  const [r, , b] = apply(film.whiteBalance({ kelvin: 2400, adaptation: 0.8 }), blackbody(2400));
  assert.ok(r > b, `red ${r} above blue ${b}`);
});

test("AgX keeps black black", () => {
  film.agx([0, 0, 0]).forEach((c) => assert.ok(c < 0.01, `${c}`));
});

test("AgX takes bright saturated light toward white", () => {
  const out = film.agx([400, 120, 20]);
  assert.ok(Math.min(...out) / Math.max(...out) > 0.8, `${out}`);
});

test("AgX keeps greys grey", () => {
  for (const v of [0.01, 0.18, 1, 10]) {
    const [r, g, b] = film.agx([v, v, v]);
    near(r, g, 1e-3, `r/g at ${v}`);
    near(g, b, 1e-3, `g/b at ${v}`);
  }
});

test("AgX is monotonic on greys", () => {
  let previous = -1;
  for (let e = -13; e <= 6.6; e += 0.25) {
    const v = film.agx([2 ** e, 2 ** e, 2 ** e])[1];
    assert.ok(v >= previous - 1e-6, `${v} after ${previous} at 2^${e}`);
    previous = v;
  }
});

test("AGX_GAIN puts the meter's average where AgX puts middle grey", () => {
  near(film.AGX_GAIN / 9.6, 0.18, 1e-9);
});

test("mesopicWeight runs from rods alone to cones alone", () => {
  assert.equal(film.mesopicWeight(0.0005), 1);
  assert.equal(film.mesopicWeight(1), 0);
  const middle = film.mesopicWeight(0.02);
  assert.ok(middle > 0.3 && middle < 0.7, `${middle}`);
  assert.ok(film.mesopicWeight(0.2) < 0.05, "lamplit planks keep their colour");
  assert.equal(film.mesopicWeight(0), 1);
});

test("scotopic luminance matches photopic for daylight white and falls for lamplight", () => {
  near(film.scotopic([1, 1, 1]), 1, 1e-3, "D65 white");
  assert.ok(film.scotopic(blackbody(2400)) < 0.8, `${film.scotopic(blackbody(2400))}`);
});

test("grain is shot noise that grows as the camera adds gain", () => {
  assert.equal(film.grainSigma(0, 5), 0);
  assert.ok(film.grainSigma(0.104, 10) < 0.01);
  const night = film.grainSigma(0.104, -2);
  assert.ok(night > 0.02 && night < 0.06, `${night}`);
  const tiny = film.grainSigma(1e-30, -2);
  assert.ok(Number.isFinite(tiny) && tiny <= 0.25, `${tiny}`);
});

test("without a camera the uniform is the identity with every effect off", () => {
  assert.deepEqual([...film.cameraUniform(null, 0)], [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 1, 0, 0]);
});

test("a camera's uniform carries its white balance in columns and its switches", () => {
  const camera = { kelvin: 2400, adaptation: 0.8, curve: "agx", grain: true, mesopic: true };
  const values = film.cameraUniform(camera, -1);
  const m = film.whiteBalance(camera);
  // mat3x3f: three vec4 columns.
  [0, 1, 2].forEach((column) => [0, 1, 2].forEach((row) => near(values[column * 4 + row], m[row * 3 + column], 1e-6)));
  assert.deepEqual([...values.slice(12, 16)], [1, Math.fround(film.AGX_GAIN), Math.fround(film.grainWell(-1)), 1]);
  assert.equal(film.cameraUniform({ ...camera, mesopic: 0.6 }, -1)[15], Math.fround(0.6));
});

test("the grain's well shrinks with the gain and has a floor", () => {
  assert.equal(film.grainWell(7), 120000);
  assert.equal(film.grainWell(12), 120000);
  assert.equal(film.grainWell(6), 60000);
  assert.equal(film.grainWell(-10), 120000 / 16);
});

test("the output shader reads the camera uniform", () => {
  const output = require("../lib/obscura/shaders/output");
  assert.ok(output.bindings.some(([group, binding]) => group === 1 && binding === 6));
  assert.match(output.code, /@group\(1\) @binding\(6\) var<uniform> camera: Camera;/);
  // Beside the local tone and balance the engine works out for itself.
  assert.match(output.code, /@group\(1\) @binding\(5\) var<uniform> develop: Develop;/);
});

test("the output shader's AgX is film.js's AgX", () => {
  const { code } = require("../lib/obscura/shaders/output");
  for (const column of [...film.AGX_INSET_COLUMNS, ...film.AGX_OUTSET_COLUMNS, ...film.REC709_TO_REC2020_COLUMNS, ...film.REC2020_TO_REC709_COLUMNS]) {
    for (const value of column) assert.ok(code.includes(String(value)), `${value} missing`);
  }
  for (const value of [film.AGX_WINDOW.minEv, film.AGX_WINDOW.maxEv, ...film.AGX_CONTRAST]) {
    assert.ok(code.includes(String(value)), `${value} missing`);
  }
  for (const value of film.SCOTOPIC_RGB) assert.ok(code.includes(String(value)), `scotopic ${value} missing`);
});

function oklab([r, g, b]) {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
const hueOf = (rgb) => {
  const [, a, b] = oklab(rgb);
  return (Math.atan2(b, a) * 180) / Math.PI;
};

test("AgX keeps a lamplit orange's hue within a few degrees", () => {
  const orange = [1, 0.45, 0.12];
  for (const k of [0.2, 1]) {
    const shift = Math.abs(hueOf(film.agx(orange.map((c) => c * k))) - hueOf(orange));
    assert.ok(shift < 6, `hue moved ${shift.toFixed(1)} degrees at x${k}`);
  }
});

test("a camera set to tungsten keeps carbon lamplight amber, on the blackbody's hue", () => {
  const light = apply(film.whiteBalance({ kelvin: 3200, adaptation: 1 }), blackbody(2400));
  const shift = Math.abs(hueOf(light) - hueOf(blackbody(3600)));
  assert.ok(shift < 2, `${shift.toFixed(1)} degrees from a 3600 K body`);
  assert.ok(light[0] > light[1] && light[1] > light[2], `${light}`);
});
