const assert = require("node:assert/strict");
const test = require("node:test");
const units = require("../lib/obscura/units");

const { ev100FromAverageLuminance, exposureFromEv100, candelaFromLumens, spotSolidAngle, sunIlluminance, srgbToLinear, luminance } = units;

test("EV100 follows the reflected-light meter equation (K = 12.5, ISO 100)", () => {
  assert.ok(Math.abs(ev100FromAverageLuminance(0.125)) < 1e-9);
  assert.ok(Math.abs(ev100FromAverageLuminance(0.25) - 1) < 1e-9);
  // An interior in daylight, about 30 nits, meters near EV 8.
  assert.ok(Math.abs(ev100FromAverageLuminance(30) - 7.907) < 0.01);
});

test("exposure maps the saturation luminance of an EV to one", () => {
  for (const ev of [-2, 0, 8, 14]) {
    const saturation = 1.2 * 2 ** ev;
    assert.ok(Math.abs(exposureFromEv100(ev) * saturation - 1) < 1e-9);
  }
});

test("lumens become candela over the solid angle the light fills", () => {
  assert.ok(Math.abs(candelaFromLumens(4 * Math.PI * 100) - 100) < 1e-9);
  assert.ok(Math.abs(spotSolidAngle(Math.PI) - 4 * Math.PI) < 1e-9);
  assert.ok(Math.abs(spotSolidAngle(Math.PI / 2) - 2 * Math.PI) < 1e-9);
  assert.ok(Math.abs(candelaFromLumens(800, spotSolidAngle(Math.PI / 6)) - 800 / (2 * Math.PI * (1 - Math.cos(Math.PI / 6)))) < 1e-9);
});

test("the studio's low sun gives a few tens of kilolux, warmer than a high sun", () => {
  const low = sunIlluminance((8.44 * Math.PI) / 180);
  const high = sunIlluminance((60 * Math.PI) / 180);
  assert.ok(low.lux > 25000 && low.lux < 45000, `low sun ${low.lux}`);
  assert.ok(high.lux > low.lux * 1.8, `high sun ${high.lux}`);
  assert.ok(Math.abs(luminance(low.color) - 1) < 1e-9);
  assert.ok(low.color[2] / low.color[0] < high.color[2] / high.color[0]);
  assert.ok(low.color[0] > low.color[1] && low.color[1] > low.color[2]);
});

test("a sun below the horizon gives no light", () => {
  assert.equal(sunIlluminance(-0.1).lux, 0);
});

test("sRGB decoding matches the transfer function", () => {
  assert.equal(srgbToLinear(0), 0);
  assert.ok(Math.abs(srgbToLinear(1) - 1) < 1e-12);
  assert.ok(Math.abs(srgbToLinear(0.5) - 0.21404) < 1e-4);
  assert.ok(Math.abs(srgbToLinear(0.03) - 0.03 / 12.92) < 1e-12);
});
