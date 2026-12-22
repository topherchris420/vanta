const assert = require("node:assert/strict");
const test = require("node:test");
const { GOLDEN_ANGLE, IRIS, PHI, PLACES, PUPIL, PUPIL_PLACES, SCALES, scaleAt } = require("../lib/plate/iris");
const shaders = require("../lib/plate/shaders");
const chordGeometry = require("../lib/chordGeometry");
const { channels } = require("../data/practice");

const fibonacci = [1, 2];
while (fibonacci.at(-1) < 5000) fibonacci.push(fibonacci.at(-1) + fibonacci.at(-2));

test("each scale turns a golden angle on from the last", () => {
  assert.ok(Math.abs((GOLDEN_ANGLE * 180) / Math.PI - 137.50776) < 1e-4);
  const [a, b] = [scaleAt(200), scaleAt(201)].map(([x, y]) => Math.atan2(y, x));
  const turn = (b - a + 4 * Math.PI) % (2 * Math.PI);
  assert.ok(Math.abs(turn - GOLDEN_ANGLE) < 1e-9);
});

test("the pupil is the iris over phi squared, by Fibonacci's own numbers", () => {
  assert.ok(fibonacci.includes(PLACES) && fibonacci.includes(PUPIL_PLACES));
  assert.equal(SCALES, PLACES - PUPIL_PLACES);
  assert.ok(Math.abs(PUPIL / IRIS - 1 / PHI ** 2) < 1e-5);
  assert.ok(IRIS < 1);
});

// The spirals an eye follows join a scale to its nearest neighbours, and the
// steps between their numbers are Fibonacci numbers, as on a cone.
test("neighbouring scales are Fibonacci numbers apart", () => {
  for (const from of [120, 260, 400]) {
    const [x, y] = scaleAt(from);
    const near = Array.from({ length: SCALES }, (_, i) => i).filter((i) => i !== from)
      .map((i) => { const [u, v] = scaleAt(i); return [Math.hypot(u - x, v - y), Math.abs(i - from)]; })
      .sort((a, b) => a[0] - b[0]).slice(0, 4).map(([, step]) => step);
    near.forEach((step) => assert.ok(fibonacci.includes(step), `${from}: ${near}`));
  }
});

test("three of the chord's own notes stand at Fibonacci numbers", () => {
  const places = chordGeometry.createChordGeometry(channels).strings.map(({ harmonic }) => harmonic);
  assert.deepEqual([3, 5, 8].filter((n) => places.includes(n)), [3, 5, 8]);
});

test("the shaders take the iris from the same numbers", () => {
  for (const code of [shaders.SIMULATE_VERTEX, shaders.GRAIN_VERTEX]) {
    assert.match(code, /uniform float uEye;/);
    assert.ok(code.includes(GOLDEN_ANGLE.toFixed(7)));
    assert.ok(code.includes(`const float PUPIL = ${PUPIL.toFixed(7)};`));
  }
});
