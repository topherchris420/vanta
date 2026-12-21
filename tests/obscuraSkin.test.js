const test = require("node:test");
const assert = require("node:assert/strict");
const skin = require("../lib/obscura/skin.js");

const near = (actual, expected, tolerance = 1e-6) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} ≈ ${expected}`);

test("the measured skin profile scatters each channel's light completely", () => {
  assert.equal(skin.SKIN_PROFILE.length, 6);
  for (let channel = 0; channel < 3; channel += 1) {
    near(skin.SKIN_PROFILE.reduce((sum, g) => sum + g.rgb[channel], 0), 1, 1e-3);
  }
});

const kernel = skin.skinKernel(17, 6);
const samples = Array.from({ length: kernel.length / 4 }, (_, i) => ({ offset: kernel[i * 4], rgb: [kernel[i * 4 + 1], kernel[i * 4 + 2], kernel[i * 4 + 3]] }));

test("the kernel is symmetric about its centre", () => {
  assert.equal(samples.length, 17);
  for (let i = 0; i < samples.length; i += 1) {
    const mirror = samples[samples.length - 1 - i];
    near(samples[i].offset, -mirror.offset);
    for (let c = 0; c < 3; c += 1) near(samples[i].rgb[c], mirror.rgb[c]);
  }
  near(samples[8].offset, 0);
  near(samples[0].offset, -6);
});

test("each channel's weights sum to one, densest at the centre", () => {
  // Samples crowd the centre, so compare weight per millimetre of each
  // sample's bin (bounded by the midpoints to its neighbours).
  const edge = (i) => (i < 0 ? -6 : i >= samples.length - 1 ? 6 : (samples[i].offset + samples[i + 1].offset) / 2);
  const density = (i, c) => samples[i].rgb[c] / (edge(i) - edge(i - 1));
  for (let c = 0; c < 3; c += 1) {
    near(samples.reduce((sum, s) => sum + s.rgb[c], 0), 1, 1e-5);
    for (let i = 8; i < samples.length - 1; i += 1) assert.ok(density(i + 1, c) <= density(i, c) + 1e-9, `channel ${c} at ${i}`);
  }
});

test("red travels furthest through skin, then green, then blue", () => {
  const beyond = (c) => samples.filter((s) => Math.abs(s.offset) > 1).reduce((sum, s) => sum + s.rgb[c], 0);
  assert.ok(beyond(0) > beyond(1), `red ${beyond(0)} > green ${beyond(1)}`);
  assert.ok(beyond(1) > beyond(2), `green ${beyond(1)} > blue ${beyond(2)}`);
});

test("skin's specular: an index of 1.4 and two lobes", () => {
  near(skin.SKIN_IOR_F0, ((1.4 - 1) / (1.4 + 1)) ** 2, 1e-4);
  assert.deepEqual(skin.DUAL_LOBE, { near: 0.75, far: 1.3, mix: 0.15 });
});

test("only skin materials are shaded as skin; unlit stays unlit", () => {
  assert.equal(skin.shadingModel({ userData: { skin: true } }), 2);
  assert.equal(skin.shadingModel({ isMeshBasicMaterial: true }), 1);
  assert.equal(skin.shadingModel({ isMeshBasicMaterial: true, userData: { skin: true } }), 1);
  assert.equal(skin.shadingModel({ userData: {} }), 0);
  assert.equal(skin.shadingModel({}), 0);
});

test("the lighting pass lights every shading model but unlit, and gives skin its own diffuse", () => {
  const lighting = require("../lib/obscura/shaders/lighting");
  assert.doesNotMatch(lighting.code, /emissive\.a < 0\.5/, "skin (2) must not fall into the unlit path");
  assert.match(lighting.code, /shading != 1u/);
  assert.match(lighting.code, /textureStore\(skinOut/);
});

test("skin's diffuse is blurred by the measured kernel, then put back over the lit picture", () => {
  const program = require("../lib/obscura/shaders/skin");
  const [blur, composite] = program.programs;
  assert.deepEqual(blur.entryPoints, [{ stage: "compute", name: "cs_blur" }]);
  assert.deepEqual(composite.entryPoints.map((e) => e.name), ["vs_main", "fs_composite"]);
  const kernel = skin.skinKernel();
  assert.equal(program.TAPS, kernel.length / 4);
  // The kernel's centre tap, red weight, is in the shader as a constant.
  const centre = (kernel.length / 4 - 1) / 2;
  assert.ok(blur.code.includes(kernel[centre * 4 + 1].toFixed(6)));
});

test("a material marked as skin is written as shading model 2", () => {
  const fs = require("node:fs");
  const source = fs.readFileSync(require.resolve("../lib/obscura/resources.js"), "utf8");
  assert.match(source, /words\[o \+ 37\] = shadingModel\(material\)/);
});
