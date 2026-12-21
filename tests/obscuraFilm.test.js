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
  assert.equal(film.mesopicWeight(0.001), 1);
  assert.equal(film.mesopicWeight(10), 0);
  const middle = film.mesopicWeight(0.07);
  assert.ok(middle > 0.3 && middle < 0.7, `${middle}`);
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
  assert.ok(night > 0.03 && night < 0.12, `${night}`);
  const tiny = film.grainSigma(1e-30, -2);
  assert.ok(Number.isFinite(tiny) && tiny <= 0.25, `${tiny}`);
});

test("without a camera the uniform is the identity with every effect off", () => {
  assert.deepEqual([...film.cameraUniform(null, 0)], [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0]);
});

test("a camera's uniform carries its white balance in columns and its switches", () => {
  const camera = { kelvin: 2400, adaptation: 0.8, curve: "agx", grain: true, mesopic: true };
  const values = film.cameraUniform(camera, -1);
  const m = film.whiteBalance(camera);
  // mat3x3f: three vec4 columns.
  [0, 1, 2].forEach((column) => [0, 1, 2].forEach((row) => near(values[column * 4 + row], m[row * 3 + column], 1e-6)));
  assert.deepEqual([...values.slice(12)], [1, Math.fround(film.AGX_GAIN), Math.fround(film.grainWell(-1)), 1]);
});

test("the grain's well shrinks with the gain and has a floor", () => {
  assert.equal(film.grainWell(7), 120000);
  assert.equal(film.grainWell(12), 120000);
  assert.equal(film.grainWell(6), 60000);
  assert.equal(film.grainWell(-10), 120000 / 32);
});
