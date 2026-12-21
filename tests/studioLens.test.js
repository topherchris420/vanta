const test = require("node:test");
const assert = require("node:assert/strict");
const lens = require("../lib/studio/lens");
const { ULTRA_SCALES, nextUltraScale } = require("../lib/studio/quality");

test("the hand camera's lenses see what a 35 mm camera's do", () => {
  assert.ok(Math.abs(lens.fieldOfView(24) - 53.13) < 0.01);
  assert.ok(Math.abs(lens.fieldOfView(50) - 26.99) < 0.01);
  const fovs = lens.FOCAL_LENGTHS.map(lens.fieldOfView);
  assert.deepEqual(fovs, [...fovs].sort((a, b) => b - a));
});

test("the aperture is the focal length over the f-number, in metres", () => {
  assert.ok(Math.abs(lens.apertureRadius(2, lens.fieldOfView(50)) - 0.0125) < 1e-9);
  assert.equal(lens.apertureRadius(0, 40), 0, "all in focus");
});

test("the focus ring runs from near to far and back", () => {
  assert.ok(Math.abs(lens.distanceFromRing(0) - lens.NEAR_FOCUS) < 1e-9);
  assert.ok(Math.abs(lens.distanceFromRing(100) - lens.FAR_FOCUS) < 1e-9);
  for (const metres of [0.3, 1, 7, 30]) assert.ok(Math.abs(lens.distanceFromRing(lens.ringFromDistance(metres)) - metres) < 1e-9);
  assert.equal(lens.distanceLabel(1.234), "1.23 m");
  assert.equal(lens.distanceLabel(12.3), "12 m");
  assert.equal(lens.distanceLabel(lens.FAR_FOCUS), "Far");
  assert.equal(lens.stopLabel(2.8), "f/2.8");
});

test("Ultra gives up pixels step by step before its tier", () => {
  const seen = [1];
  for (let scale = nextUltraScale(1); scale; scale = nextUltraScale(scale)) seen.push(scale);
  assert.deepEqual(seen, ULTRA_SCALES);
  assert.equal(nextUltraScale(ULTRA_SCALES.at(-1)), null);
});
