const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { REACH, besselJ, createModeTable, levelsFor } = require("../lib/plate/modes");
const { blendSlots, brightness, placeLamps, pointOnPlate } = require("../lib/plate/stage");
const { displacement, isStill, pluckAmplitudes } = require("../lib/pluckedString");

const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const near = (actual, expected, within = 1e-3) =>
  assert.ok(Math.abs(actual - expected) <= within, `${actual} is not within ${within} of ${expected}`);

test("the drumhead functions match their published values", () => {
  near(besselJ(0, 0), 1);
  near(besselJ(3, 0), 0);
  near(besselJ(0, 2.404826), 0);
  near(besselJ(3, 4.2012), 0.4344);
  near(besselJ(8, 5), 0.01841);
});

test("levels favour the notes that sound and are silent for the rest", () => {
  const ids = ["a", "b", "c"];
  const one = Array.from(levelsFor(ids, ["b"]));
  assert.ok(one[1] > 0 && one[0] === 0 && one[2] === 0);
  const all = Array.from(levelsFor(ids, ids));
  assert.ok(all.every((level) => level > 0 && level <= one[1]));
  assert.ok(createModeTable([3, 4], 32).length > 0 && REACH > 0);
});

const slot = (y, over = {}) => ({ x: 500, y, radius: 200, tilt: 1, ring: 0, spin: 0, ...over });

test("the plate stands exactly in the slot being looked at", () => {
  const pose = blendSlots([slot(400), slot(4000, { x: 90 })], 800);
  assert.deepEqual([pose.x, pose.y, pose.radius, pose.light], [500, 400, 200, 1]);
});

test("between two slots it travels, and far from any it goes dark", () => {
  const pose = blendSlots([slot(100, { x: 200 }), slot(700, { x: 800 })], 800);
  near(pose.x, 500);
  near(pose.y, 400);
  assert.equal(blendSlots([slot(3000)], 800).light, 0);
  assert.equal(blendSlots([], 800).light, 0);
});

test("only the layout's own slots are measured, never the page itself", () => {
  // The page once carried data-plate too, so the document was blended in as a
  // slot the size of the window.
  const source = read("components/Plate.js");
  assert.match(source, /querySelectorAll\("main \[data-plate\]"\)/);
  assert.doesNotMatch(source, /documentElement\.dataset\.plate/);
});

test("the glow around a chime never takes a tap meant for its neighbour", () => {
  const rule = read("styles/Home.module.css").match(/\.pendant::before \{[^}]*\}/)?.[0] ?? "";
  assert.match(rule, /pointer-events: none/);
});

test("a pointer at the middle of the plate finds its centre, and one outside finds nothing", () => {
  const pose = { x: 500, y: 400, radius: 200, tilt: 0.9 };
  const middle = pointOnPlate(500, 400, pose, 0.4);
  near(middle.x, 0);
  near(middle.y, 0);
  assert.equal(pointOnPlate(500, 1400, pose, 0), null);
  assert.equal(pointOnPlate(0, 0, { radius: 0 }, 0), null);
});

test("a lone lamp stands over the middle and fewer lamps burn brighter", () => {
  const lamps = placeLamps(new Float32Array(15), { ring: 0, solo: [0, 1, 0, 0, 0] });
  near(lamps[3], 0);
  assert.notEqual(lamps[0], lamps[12]);
  assert.ok(brightness(1) > brightness(3) && brightness(3) > brightness(5));
});

test("a plucked string is held at both ends, moves between, and comes to rest", () => {
  const amplitudes = pluckAmplitudes(0.22, 1);
  near(displacement(amplitudes, 0, 0.1, 3), 0, 1e-6);
  near(displacement(amplitudes, 1, 0.1, 3), 0, 1e-6);
  assert.ok(Math.abs(displacement(amplitudes, 0.22, 0, 3)) > 0.3);
  assert.equal(isStill(0), false);
  assert.equal(isStill(60), true);
});
