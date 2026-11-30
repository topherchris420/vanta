const test = require("node:test");
const assert = require("node:assert/strict");
const { SCORE, DURATION, SAMPLE_RATE, createRecording } = require("../lib/studio/secondHearing");

test("the score describes six notes within the seven-second recording", () => {
  assert.deepEqual(SCORE.map(({ pitch }) => pitch), ["D4", "A4", "F4", "E4", "B♭4", "D4"]);
  assert.ok(SCORE.every(({ time, length }, i) =>
    time + length <= DURATION && (i === 0 || time > SCORE[i - 1].time)));
});

test("the synthesized recording is byte-identical on replay and has valid unclipped PCM", () => {
  const wave = Buffer.from(createRecording());
  assert.deepEqual(wave, Buffer.from(createRecording()));
  assert.equal(wave.toString("ascii", 0, 4), "RIFF");
  assert.equal(wave.readUInt32LE(4), wave.length - 8);
  assert.equal(wave.toString("ascii", 8, 12), "WAVE");
  assert.equal(wave.readUInt16LE(20), 1);
  assert.equal(wave.readUInt16LE(22), 1);
  assert.equal(wave.readUInt32LE(24), SAMPLE_RATE);
  assert.equal(wave.readUInt16LE(34), 16);
  assert.equal(wave.readUInt32LE(40), DURATION * SAMPLE_RATE * 2);
  assert.equal(wave.length, 44 + wave.readUInt32LE(40));
  let peak = 0;
  for (let offset = 44; offset < wave.length; offset += 2) {
    peak = Math.max(peak, Math.abs(wave.readInt16LE(offset)));
  }
  assert.ok(peak > 3000 && peak < 16000);
  assert.equal(wave.readInt16LE(44), 0);
  assert.ok(Math.abs(wave.readInt16LE(wave.length - 2)) <= 1);
});
