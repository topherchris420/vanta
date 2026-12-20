const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { readSoundtrack } = require("../lib/autopoiesis/soundtrack");
const { COUNT, SIZE, SAMPLES, sheet, cut, bow } = require("../lib/autopoiesis/difference");
const { RATE } = require("../lib/autopoiesis/reels");

// The soundtrack reader receives only decoded audio. This fixture needs no
// image decoder, album recordings, print files or stored reference performance.
function track(lead = 0, channels = 2) {
  const length = COUNT * SAMPLES + lead;
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  const ink = sheet().map((_, id) => ((id * 151 + 7) % 211) / 210);
  const play = bow();
  for (let i = 0; i < 15; i++) {
    const side = play(cut(ink, i), i);
    const first = i * SAMPLES + lead;
    for (let k = 0; k < SAMPLES; k++) {
      const m = Math.sin(0.021 * k) * 0.37;
      const s = Math.round(side[k] * 9200) / 9200;
      left[first + k] = m + s;
      right[first + k] = m - s;
    }
  }
  const buffer = {
    sampleRate: RATE, numberOfChannels: channels, length,
    getChannelData: i => i === 0 ? left : right,
  };
  return { buffer, ink };
}

test("film readings find the first quarter second with or without AAC priming", () => {
  for (const lead of [0, 1024, 2112]) {
    const { buffer, ink } = track(lead);
    const { pages, count } = readSoundtrack(buffer, 14);
    assert.equal(count, 14);
    assert.equal(pages.length, 1);
    const n = 14 * SIZE * 2;
    assert.ok(pages[0].subarray(0, n).every((v, i) => Math.abs(v - ink[i]) < 0.019));
    assert.ok(pages[0].subarray(n).every(v => v === 0));
  }
});

test("a screening admits a partial last page and refuses mono, silence or malformed audio", () => {
  const { buffer } = track();
  assert.equal(readSoundtrack(buffer, 81).pages.length, 2);
  assert.equal(readSoundtrack(buffer).pages.length, 5);
  for (const bad of [-1, 0, COUNT + 1, 4.5, NaN]) {
    assert.throws(() => readSoundtrack(buffer, bad), /soundtrack/);
  }
  for (const bad of [{ numberOfChannels: 1 }, { sampleRate: 44100 }, { length: 123 }]) {
    assert.throws(() => readSoundtrack({ ...buffer, ...bad }), /soundtrack/);
  }
  const zero = new Float32Array(buffer.length);
  assert.throws(() => readSoundtrack({ ...buffer, getChannelData: () => zero }), /soundtrack/);
  buffer.getChannelData(0)[1200] = NaN;
  assert.throws(() => readSoundtrack(buffer, 1), /soundtrack/);
});

test("the caption score is ordered within the performance, including the break at 1:08", () => {
  const file = path.resolve(__dirname, "../public/autopoiesis/between-two-ears.vtt");
  const cues = fs.readFileSync(file, "utf8").trim().split(/\r?\n\r?\n/);
  assert.equal(cues.shift(), "WEBVTT");
  assert.ok(cues.length >= 15);
  const time = stamp => stamp.split(":").reduce((sum, n) => sum * 60 + Number(n), 0);
  let last = 0;
  for (const cue of cues) {
    const [span, ...text] = cue.split(/\r?\n/);
    const [first, end] = span.split(" --> ").map(time);
    assert.ok(text.length && text.length <= 2);
    assert.ok(first >= last && end > first && end <= 100);
    last = end;
  }
  assert.ok(cues.some(c => c.startsWith("00:01:08.000 --> 00:01:10.500")));
});
