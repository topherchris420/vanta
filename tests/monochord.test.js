const test = require("node:test");
const assert = require("node:assert/strict");
const { OPEN_HZ, INTERVALS, HALL, interval, playbackPlan } = require("../lib/studio/monochord");

test("constant tension and linear density make pitch the reciprocal of length", () => {
  for (const preset of INTERVALS) {
    const played = interval(preset.id);
    assert.ok(Math.abs(played.length * played.hz - OPEN_HZ) < 1e-10);
  }
  assert.deepEqual(INTERVALS.map(({ id }) => interval(id).ratioText), ["1:1", "4:3", "3:2", "2:1"]);
  assert.equal(interval("fifth").hz, 330);
  assert.equal(interval("octave").hz, 440);
  assert.throws(() => interval("wrong"), RangeError);
});

test("Hall's color correspondence follows the scale degree, including a repeated Do", () => {
  assert.deepEqual(INTERVALS.map(({ degree }) => HALL[degree].name), ["Red", "Green", "Blue", "Red"]);
});

test("the comparison hears the open string first without changing either tuning", () => {
  assert.deepEqual(playbackPlan("fifth", true), [{ hz: 220, at: 0 }, { hz: 330, at: 0.83 }]);
  assert.deepEqual(playbackPlan("fifth"), [{ hz: 330, at: 0 }]);
});
