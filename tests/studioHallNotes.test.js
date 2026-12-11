const assert = require("node:assert/strict");
const test = require("node:test");
const { channels } = require("../data/practice");
const { voices, displayVoices, advanceSwing } = require("../lib/studio/hallNotes");

test("the mobile and the desk trace follow the actual room pitches", () => {
  const ordered = voices(channels);
  assert.deepEqual(ordered.map(v => v.note), ["G3", "C4", "E4", "G4", "C5"]);
  assert.equal(channels[0].id, "writing", "the canonical channel order is untouched");
  const duet = displayVoices(ordered, new Set(["art", "music"]));
  assert.deepEqual(duet, { caption: "G3 · C5", frequencies: [196, 523.25] });
  assert.deepEqual(displayVoices(ordered, new Set(["worlds"])), { caption: "G4", frequencies: [392] });
  for (const silent of [new Set(), new Set(["missing"])]) {
    assert.deepEqual(displayVoices(ordered, silent).frequencies, ordered.map(v => v.frequency));
  }
});

test("mobile swings agree across frame rates and come to rest without overshoot in energy", () => {
  const a = { length: .21, angle: 0, velocity: 3.4 };
  const b = { ...a };
  advanceSwing(a, .25, false);
  for (let i = 0; i < 15; i++) advanceSwing(b, 1/60, false);
  assert.ok(Math.abs(a.angle - b.angle) < 1e-12);
  assert.ok(Math.abs(a.velocity - b.velocity) < 1e-12);
  assert.ok(a.angle > .15);
  const energy = () => a.velocity ** 2 + 9.81 / a.length * a.angle ** 2;
  for (let i = 0; i < 120; i++) {
    const before = energy();
    advanceSwing(a, .1, false);
    assert.ok(energy() <= before + 1e-12);
  }
  assert.equal(energy(), 0);
  advanceSwing(b, 1/60, true);
  assert.equal(b.angle, 0);
  assert.equal(b.velocity, 0);
});
