const test = require("node:test");
const assert = require("node:assert/strict");
const study = require("../lib/studio/returningNote");

test("both contexts use byte-identical opening PCM before and after the ending", () => {
  const plain = Buffer.from(study.createRecording());
  const opening = plain.subarray(44);
  const candidates = Object.keys(study.ENDINGS).map((key) => Buffer.from(study.createRecording(key)));
  for (const wav of [plain, ...candidates]) {
    assert.equal(wav.toString("ascii", 0, 4), "RIFF");
    assert.equal(wav.readUInt32LE(4), wav.length - 8);
    assert.equal(wav.readUInt16LE(20), 1);
    assert.equal(wav.readUInt16LE(22), 1);
    assert.equal(wav.readUInt32LE(24), study.SAMPLE_RATE);
    assert.equal(wav.readUInt32LE(40), wav.length - 44);
  }
  assert.equal(opening.length, study.SAMPLE_RATE * 2 * 2);
  for (const candidate of candidates) {
    assert.equal(candidate.length, 44 + opening.length * 3);
    assert.deepEqual(candidate.subarray(44, 44 + opening.length), opening);
    assert.deepEqual(candidate.subarray(44 + opening.length * 2), opening);
    const tail = candidate.subarray(44 + opening.length, 44 + opening.length * 2);
    assert.ok(tail.some((byte) => byte !== 0));
    assert.equal(tail.readInt16LE(0), 0);
    assert.equal(tail.readInt16LE(tail.length - 2), 0);
  }
  assert.notDeepEqual(candidates[0], candidates[1]);
  assert.deepEqual(study.createRecording("down"), study.createRecording("down"));
  assert.throws(() => study.createRecording("constructor"), RangeError);
});

test("the score uses the intended opposite endings and the visitor may get either order", () => {
  const last = study.OPENING.at(-1);
  assert.ok(study.ENDINGS.down.every((note) => note < last));
  assert.ok(study.ENDINGS.up.every((note) => note > last));
  assert.deepEqual(study.endingOrder(() => 0), ["down", "up"]);
  assert.deepEqual(study.endingOrder(() => 0.99), ["up", "down"]);
});
