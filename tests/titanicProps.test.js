const assert = require("node:assert/strict");
const test = require("node:test");

const props = require("../lib/titanic/props");
const { BAND } = require("../lib/titanic/band");

const near = (actual, expected, tolerance, label) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${label ?? ""} ${actual} is not within ${tolerance} of ${expected}`);

test("the run's props stand where world.gd puts them", () => {
  assert.deepEqual(props.PLACES.Wheel, [3.77, 1.2, -27.45]);
  assert.deepEqual(props.PLACES.Manometer, [3.859, 1.824, -27.857]);
  assert.deepEqual(props.PLACES.Gate, [0.51, 0, -67.7]);
  assert.deepEqual(props.PLACES.Line, [2.87, 0.01, -47.75]);
});

test("three folio stands before the second, third and fourth musicians, turned to them", () => {
  assert.equal(props.STANDS.length, 3);
  props.STANDS.forEach((stand, k) => {
    const seat = BAND[k + 1];
    const x = seat.position[0] - 0.876 * Math.sin(seat.yaw) + (k === 0 ? 0.47 : 0);
    const z = seat.position[2] - 0.876 * Math.cos(seat.yaw);
    near(stand.position[0], x, 1e-12);
    near(stand.position[2], z, 1e-12);
    near(stand.yaw, seat.yaw + Math.PI, 1e-12);
    assert.equal(stand.scaleY, k === 2 ? 0.732 : 0.843);
  });
});

test("the valve's wheel turns as the steam is shut, the gauge falls and shivers, the gate swings, the line goes", () => {
  const shut = props.poses(3, { pressure: 1, gate: 1, saved: true });
  near(shut.Wheel[0], 13.2, 1e-12);
  near(shut.Manometer[0], -2.13, 1e-12, "no shiver once shut");
  near(shut.Gate[1], 1.51, 1e-12);
  assert.equal(shut.Line, false);
  const open = props.poses(0.4, { pressure: 0, gate: 0, saved: false });
  assert.equal(open.Wheel[0], 0);
  near(open.Manometer[0], 1.94 + 0.033 * Math.sin(0.4 * 29) + 0.021 * Math.cos(0.4 * 19), 1e-12);
  assert.equal(open.Gate[1], 0);
  assert.equal(open.Line, true);
});

test("the steam: twenty motes from the valve, out over the rail, while it blows and the eye is near", () => {
  const motes = props.steamMotes(1.3, 0, -20);
  assert.equal(motes.length, 20 * 8);
  for (let i = 0; i < 20; i += 1) {
    const f = ((1.3 * (1.35 + (i % 3) * 0.129) + i * 0.337) % 1) * 1;
    const o = i * 8;
    near(motes[o], 3.93 - 5.1 * f, 1e-5);
    near(motes[o + 1], 0.776 + 1.54 * f * f + Math.sin(8 * f + i) * 0.23 * f, 1e-5);
    near(motes[o + 2], -28.27 + 0.5 * Math.sin(9.2 * f + i * 2.18) * f, 1e-5);
    near(motes[o + 3], (1.63 + 2.46 * f + 1.81 + 2.29 * f) / 4, 1e-5);
    near(motes[o + 7], 0.18, 1e-6);
  }
  // Half shut, the jet is shorter.
  const half = props.steamMotes(1.3, 0.5, -20);
  assert.ok(Math.abs(half[0] - 3.93) < Math.abs(motes[0] - 3.93) + 1e-6);
  assert.equal(props.steamMotes(1.3, 0.998, -20), null, "shut");
  assert.equal(props.steamMotes(1.3, 0, -62), null, "too far aft to see");
  assert.notEqual(props.steamMotes(1.3, 0, 4), null, "33 m forward of the valve still sees it");
});

test("the lamps dip when the ship is struck and fade as the hymn ends, and fail in the blackout", () => {
  assert.equal(props.lampLevel({}), 1);
  near(props.lampLevel({ shake: 1 }), 0.64, 1e-12);
  near(props.lampLevel({ ending: 1 }), 0.39, 1e-12);
  near(props.lampLevel({ blackout: 0.974 }), 0.026, 1e-12);
  near(props.lampLevel({ blackout: 0.5, shake: 0.5, ending: 0.5 }), 0.5 * 0.82 * 0.695, 1e-12);
});
