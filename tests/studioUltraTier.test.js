const assert = require("node:assert/strict");
const test = require("node:test");
const quality = require("../lib/studio/quality");

const { TIERS, TIER_ORDER, initialTier, lowerTier, resolveRequestedTier } = quality;

test("Ultra is the top tier and is drawn by the Obscura engine", () => {
  assert.equal(TIERS.ultra.engine, "obscura");
  assert.equal(TIERS.ultra.label, "Ultra");
  assert.deepEqual(TIER_ORDER, ["low", "medium", "high", "ultra"]);
});

test("Ultra keeps High's WebGL settings for the moments the WebGL room is shown", () => {
  for (const key of ["pixelRatio", "shadowMapSize", "post", "samples", "textureSize", "plateParticles"]) {
    assert.equal(TIERS.ultra[key], TIERS.high[key], key);
  }
  assert.equal(TIERS.high.engine, undefined);
});

test("no device ever starts on Ultra", () => {
  for (const isMobile of [false, true]) {
    for (const reducedMotion of [false, true]) {
      for (const deviceMemory of [undefined, 2, 8, 64]) {
        for (const hardwareConcurrency of [undefined, 2, 16]) {
          assert.notEqual(initialTier({ isMobile, reducedMotion, deviceMemory, hardwareConcurrency }), "ultra");
        }
      }
    }
  }
});

test("a struggling Ultra steps down to High", () => {
  assert.equal(lowerTier("ultra"), "high");
});

test("?tier=ultra asks for Ultra only where WebGPU is available", () => {
  assert.equal(resolveRequestedTier("?tier=ultra", "high", true), "ultra");
  assert.equal(resolveRequestedTier("?tier=ultra", "high", false), "high");
  assert.equal(resolveRequestedTier("?tier=bogus", "medium", true), "medium");
  assert.equal(resolveRequestedTier("", "low", true), "low");
  assert.equal(resolveRequestedTier("?other=1&tier=medium", "high", false), "medium");
});
