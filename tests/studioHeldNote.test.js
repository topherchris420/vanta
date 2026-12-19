const assert = require("node:assert/strict");
const test = require("node:test");
const heldNote = require("../lib/studio/heldNote");

test("Held Note keeps the same opening and changes only the source tail", () => {
  const a = heldNote.renderSamples("cleared");
  const b = heldNote.renderSamples("held");
  const split = Math.round(heldNote.NEXT_AT * heldNote.SAMPLE_RATE);
  assert.equal(a.length, b.length);
  assert.deepEqual(a.subarray(0, split), b.subarray(0, split));
  assert.notDeepEqual(a.subarray(split), b.subarray(split));
  assert.deepEqual(a, heldNote.renderSamples("cleared"));
  const start = split + Math.round(0.1 * heldNote.SAMPLE_RATE);
  const size = heldNote.SAMPLE_RATE / 2;
  const at = (hz) => {
    let re = 0, im = 0;
    for (let i = start; i < start + size; i++) {
      const phase = 2 * Math.PI * hz * i / heldNote.SAMPLE_RATE;
      const difference = b[i] - a[i];
      re += difference * Math.cos(phase);
      im += difference * Math.sin(phase);
    }
    return Math.hypot(re, im);
  };
  assert.ok(at(heldNote.FIRST.hz) > 25 * at(heldNote.SECOND.hz));
});

test("prints and recordings are deterministic, distinguish editions and are bounded", () => {
  for (const key of ["seed", "held", "cleared"]) {
    const audio = heldNote.renderSamples(key);
    assert.equal(audio[0], 0);
    assert.ok(Math.abs(audio.at(-1)) < 0.001);
    for (const n of audio) assert.ok(Number.isFinite(n) && Math.abs(n) < 0.35);
    assert.equal(Buffer.from(heldNote.recording(key)).subarray(0, 4).toString(), "RIFF");
    assert.deepEqual(heldNote.recording(key), heldNote.recording(key));
    assert.equal(heldNote.printSvg(key), heldNote.printSvg(key));
  }
  assert.notEqual(heldNote.printSvg("held"), heldNote.printSvg("cleared"));
  assert.notDeepEqual(heldNote.recording("held"), heldNote.recording("cleared"));
  assert.throws(() => heldNote.printSvg("invalid"), RangeError);
  assert.throws(() => heldNote.recording("invalid"), RangeError);
});
