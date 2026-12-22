const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { COLUMN, SKY_TABLE, SUN_RADIUS, createAtmosphere, miePhase, rayleighPhase } = require("../lib/obscura/atmosphere");
const { luminance } = require("../lib/obscura/units");
const outdoors = require("../lib/obscura/shaders/outdoors");
const { OUTDOORS_SKY } = outdoors;
const { SKY } = require("../lib/obscura/shaders/sky");
const range = require("../lib/studio/scene/alpineRange.json");
const daylight = require("../lib/studio/daylight");

const DEGREE = Math.PI / 180;
const air = createAtmosphere({ haze: 1 });
const within = (value, low, high, what) => assert.ok(value >= low && value <= high, `${what}: ${value} is not in ${low} to ${high}`);

test("both phase functions send all the light somewhere", () => {
  for (const phase of [rayleighPhase, miePhase]) {
    let sum = 0;
    const steps = 20000;
    for (let i = 0; i < steps; i += 1) sum += phase(-1 + (2 * (i + 0.5)) / steps) * ((2 * Math.PI * 2) / steps);
    within(sum, 0.999, 1.001, phase.name);
  }
});

// Reference levels: IES and CIE daylight tables, and civil twilight's 3.4 lux.
test("daylight falls from noon to dusk as it does outdoors", () => {
  within(luminance(air.sunlight(60 * DEGREE)), 95000, 120000, "high sun, lux");
  within(luminance(air.sunlight(8.44 * DEGREE)), 40000, 75000, "an hour before sunset, lux");
  within(luminance(air.skylight(60 * DEGREE)), 5000, 16000, "clear sky at noon, lux");
  const dusk = [0, -2, -4, -6, -9].map((height) => luminance(air.skylight(height * DEGREE)));
  dusk.slice(1).forEach((value, i) => assert.ok(value < dusk[i]));
  within(dusk[3], 1.5, 30, "the end of civil twilight, lux");
  assert.equal(luminance(air.sunlight(-3 * DEGREE)), 0);
});

test("the sky is blue overhead, the low sun red, and twilight's zenith bluer still", () => {
  const [r, , b] = air.radiance(89 * DEGREE, 0, 30 * DEGREE);
  assert.ok(b > 2.5 * r);
  const [sr, , sb] = air.sunlight(4 * DEGREE);
  assert.ok(sr > 5 * sb);
  const [tr, , tb] = air.radiance(89 * DEGREE, 0, -5 * DEGREE);
  assert.ok(tb > 1.3 * tr, "ozone keeps the zenith blue once the sun is down");
});

test("height keeps the light after the ground has lost it", () => {
  const column = air.column(-1.2 * DEGREE);
  const at = (level) => luminance([...column.slice(level * 4, level * 4 + 3)]);
  assert.equal(column.length, COLUMN.levels * 8);
  assert.ok(at(0) < 1);
  assert.ok(at(COLUMN.levels - 1) > 500, "a high cloud is still sunlit");
});

test("a coarse table has the fine one's sky", () => {
  const fine = air.skyTable(8.44 * DEGREE);
  const coarse = air.skyTable(8.44 * DEGREE, 500, 2);
  assert.deepEqual([fine.width, fine.height], [SKY_TABLE.width, SKY_TABLE.height * 2]);
  assert.deepEqual([coarse.width, coarse.height], [SKY_TABLE.width / 2, SKY_TABLE.height]);
  assert.ok(fine.data.every((value) => Number.isFinite(value) && value >= 0));
  const horizon = (table) => luminance([...table.data.slice(0, 3)]);
  within(horizon(coarse) / horizon(fine), 0.9, 1.1, "horizon, coarse over fine");
});

// The studio's sky replaces shaders/sky.js in every program that looks
// outside, so each must still hold together with it.
for (const name of ["lighting", "probes", "reflections", "transparent", "film", "gather"]) {
  test(`${name} reads the computed outdoors`, () => {
    const module = require(`../lib/obscura/shaders/${name}`);
    for (const program of [module].concat(Object.values(module)).filter((entry) => entry?.code?.includes(SKY))) {
      const code = program.code.replace(SKY, () => OUTDOORS_SKY);
      const names = [...code.matchAll(/\b(?:fn|const)\s+([A-Za-z_]\w*)\s*[(:=]/g)].map((m) => m[1]);
      const declared = [...code.matchAll(/^(?:fn|const)\s+([A-Za-z_]\w*)/gm)].map((m) => m[1]);
      assert.equal(new Set(declared).size, declared.length, `${declared.filter((n, i) => declared.indexOf(n) !== i)}`);
      assert.ok(names.includes("skyRadiance"));
    }
  });
}

test("the uniform is as long as its struct", () => {
  const struct = outdoors.code.slice(outdoors.code.indexOf("struct Outdoors"), outdoors.code.indexOf("@group"));
  const vectors = [...struct.matchAll(/^\s*\w+: vec4f,/gm)].length + [...struct.matchAll(/array<vec4f, (\d+)>/g)].reduce((sum, m) => sum + Number(m[1]), 0);
  assert.equal(vectors * 4, outdoors.UNIFORM_FLOATS);
});

test("the baked range leaves the afternoon sun clear of the ridge", () => {
  const height = Math.asin(daylight.sunDirection[1]) / DEGREE;
  assert.ok(range.sunSkyline + SUN_RADIUS / DEGREE < height - 2);
  assert.ok(range.span > 0 && range.far > range.near);
  for (const name of ["alpine-ground", "alpine-relief"]) {
    const file = readFileSync(path.join(__dirname, `../public/materials/studio/${name}.webp`));
    assert.ok(file.length < 1.3 * 1024 * 1024, `${name} is ${file.length} bytes`);
  }
});
