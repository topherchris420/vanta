const assert = require("node:assert/strict");
const test = require("node:test");
const { glareBetween, glareSpread, glareWeights } = require("../lib/obscura/glare");

test("the CIE glare spread function holds a point's light: it integrates to about one over the sphere", () => {
  const whole = glareBetween(1e-4, 180, 30, 0.5, 4000);
  assert.ok(Math.abs(whole - 1) < 0.08, `integral ${whole}`);
});

test("glare falls with angle and rises with age", () => {
  assert.ok(glareSpread(0.1) > glareSpread(1));
  assert.ok(glareSpread(1) > glareSpread(10));
  assert.ok(glareSpread(5, 70) > glareSpread(5, 25));
});

test("bloom weights follow the spread function: nothing inside the kept core, a share of light under a third outside it", () => {
  const pixelAngle = 60 / 1080;
  const { weights, total } = glareWeights(pixelAngle, 8, { keep: 0.2 / pixelAngle });
  assert.equal(weights.length, 8);
  assert.equal(weights[0], 0);
  assert.ok(total > 0.1 && total < 0.33, `total ${total}`);
  // Octave rings past the core carry less light each.
  for (let i = 3; i < 6; i += 1) assert.ok(weights[i + 1] < weights[i], `ring ${i}`);
});

test("a camera draws a share of the eye's glare, the same at every scale", () => {
  const eye = glareWeights(60 / 1080, 8, { keep: 4 });
  const camera = glareWeights(60 / 1080, 8, { keep: 4, share: 0.25 });
  camera.weights.forEach((w, i) => assert.ok(Math.abs(w - eye.weights[i] * 0.25) < 1e-12));
  assert.ok(Math.abs(camera.total - eye.total * 0.25) < 1e-12);
});
