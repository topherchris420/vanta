const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const { wav, RATE, unpack } = require("../lib/autopoiesis/reels");
const {
  SIZE, COUNT, SAMPLES, MAX_FILE, sheet, cut, weigh, band, attacks, bow, hear, readWave,
} = require("../lib/autopoiesis/difference");
const { home, readPrint, indent, borrow } = require("../lib/autopoiesis/woodcut");
const { trace, pluck, outline } = require("../lib/autopoiesis/byHand");
const { score, movement, perform } = require("../lib/autopoiesis/stringScore");
const { listening } = require("../lib/autopoiesis/listening");

const voices = unpack(fs.readFileSync(path.join(__dirname, "../public/autopoiesis/Rosin.wav")), "Rosin");

// Cover the extremes of the inks and all the tones, independently of a WebP decoder.
function page(seed) {
  return sheet().map((_, i) => ((i * 137 + 43 * seed) % 241) / 240);
}
const prints = Array.from({ length: 5 }, (_, i) => page(i));
function maxError(a, b) {
  assert.equal(a.length, b.length);
  return a.reduce((worst, v, i) => Math.max(worst, Math.abs(v - b[i])), 0);
}
function write(buffer, i, [left, right]) {
  const data = new DataView(buffer.buffer, buffer.byteOffset);
  for (let n = 0; n < SAMPLES; n++) {
    const j = 44 + (i * SAMPLES + n) * 4;
    data.setInt16(j, Math.round(left[n] * 32767), true);
    data.setInt16(j + 2, Math.round(right[n] * 32767), true);
  }
}

test("the two pigments occupy independent phases of 80 audible pitches", () => {
  const frequencies = Array.from({ length: SIZE }, (_, i) => band(i).hz);
  assert.equal(new Set(frequencies).size, SIZE);
  assert.ok(frequencies.every(f => f >= 90 && f <= 1780 && f % 10 === 0));
  const sound = bow();
  const mid = Float32Array.from({ length: SAMPLES }, (_, n) => Math.sin(n * 0.221) * 0.39);
  for (let i = 0; i < 8; i++) {
    const line = cut(prints[2], i);
    const side = sound(line, i, weigh(line), mid);
    const a = mid.map((m, n) => m + side[n]);
    const b = mid.map((m, n) => m - side[n]);
    assert.ok(maxError(hear(a, b, i), line) < 0.0001);
    assert.ok(hear(a, a, i).every(v => v === 0));
    assert.ok(maxError(a.map((v, n) => (v + b[n]) / 2), mid) < 1e-6);
  }
});

test("a painted column exchanges colours and turns upside down in the next page", () => {
  const data = new Uint8Array(SIZE * SIZE * 4).fill(255);
  data.set([255, 0, 0, 255], (7 * SIZE + 21) * 4);
  const ink = readPrint({ data, width: SIZE, height: SIZE });
  const red = cut(ink, 21);
  assert.deepEqual([...red.slice(14, 16)], [0, 1]);
  assert.equal(weigh(red).mass, 1);
  const answer = borrow(cut(ink, 58), red, 0.25);
  assert.deepEqual([...answer.slice(144, 146)], [0.25, 0]);
  assert.equal(weigh(red).mass, 1);
  assert.deepEqual(indent(red, 21, home).line, red);
});

test("marks are read in either direction, last stroke wins, and the touch preview has a tail", () => {
  const rows = outline();
  const a = { x: 0.05, y: 0.25 }, b = { x: 0.55, y: 0.75 };
  trace(rows[2], a);
  trace(rows[2], b, a);
  assert.equal(rows[2][24].y, 0.5);
  assert.equal(rows[2][3], undefined);
  trace(rows[2], { x: 0.05, y: 0.75 }, b);
  assert.equal(rows[2][4].y, 0.75);
  assert.equal(rows[2][24].y, 0.75);
  assert.equal(rows[1][24], undefined);
  assert.equal(indent(cut(prints[2], 24), 24, rows[2][24], 0.8).fold, 0.75);
  const tone = pluck(prints[2], a, 2);
  assert.ok(tone.some(v => Math.abs(v) > 0.03));
  assert.ok(tone.every(v => Number.isFinite(v) && Math.abs(v) < 0.5));
  assert.ok(Math.abs(tone.at(-1)) < 1e-7);
  assert.notDeepEqual(tone, pluck(prints[2], b, 2));
});

test("five measured phrases reverse on alternate readings", () => {
  function phrase(offset) {
    return Array.from({ length: 16 }, (_, n) => attacks(n + offset)
      .map(([t, a]) => [250 * n + Math.round(1000 * t), a])).flat();
  }
  for (const [n, total] of [11, 8, 9, 19, 15].entries()) {
    const call = phrase(n * SIZE);
    assert.equal(call.length, total);
    assert.equal(Math.max(...call.map(hit => hit[1])), 1);
    assert.deepEqual(phrase(n * SIZE + 16).sort(), call.map(([t, a]) => [4000 - t, a]).sort());
    assert.deepEqual(phrase(n * SIZE + 64), call);
  }
});

test("the rest at 1:08 has no new centre attacks unless the visitor plays through it", () => {
  const line = cut(prints[3], 32);
  const events = (n, point) => score(3 * SIZE + n, weigh(line), indent(line, n, point), point);
  assert.ok(events(31, home).length);
  for (let n = 32; n < 42; n++) assert.deepEqual(events(n, home), []);
  assert.ok(events(33, { x: 0.7, y: 0.1 }).length);
  assert.ok(events(42, home).length);
  assert.equal(movement(new Float32Array(SAMPLES)), 0);
  assert.ok(movement(voices[0]) > 0);
});

test("the sounding body, the previous page and the hand each change later ink", () => {
  const played = perform(voices, prints);
  const silent = perform(voices.map(v => new Float32Array(v.length)), prints);
  const playedByHand = perform(voices, prints, n => n === 79 ? { x: 0.11, y: 0.24 } : home);
  let changed = 0;
  for (let n = 0; n <= SIZE; n++) {
    const a = played(n), b = silent(n), c = playedByHand(n);
    if (n > 0 && maxError(a.line, b.line) > 0.001) changed++;
    if (n < 79) assert.deepEqual(c.line, a.line);
    if (n === SIZE) assert.ok(maxError(a.line, c.line) > 0.01);
  }
  assert.ok(changed > 0);
});

test("a full performance fits in plain stereo PCM and survives 16-bit quantization", () => {
  const render = perform(voices, prints, i => i % 11 ? home : { x: 0.3, y: 0.7, drawn: true });
  const bytes = wav(COUNT * SAMPLES);
  assert.equal(bytes.length, 44 + 100 * RATE * 4);
  assert.equal(bytes.length, MAX_FILE);
  const heard = prints.map(sheet);
  let peak = 0, last;
  for (let i = 0; i < COUNT; i++) {
    last = render(i);
    const { audio, page, x, line } = last;
    for (const signal of audio) {
      for (const v of signal) peak = Math.max(peak, Math.abs(v));
    }
    assert.equal(page * SIZE + x, i);
    cut(heard[page], x).set(line);
    write(bytes, i, audio);
  }
  assert.ok(peak > 0.25 && peak < 0.959);
  for (const signal of last.audio) assert.ok(Math.abs(signal.at(-1)) < 1e-6);
  const { pages, count } = readWave(bytes);
  assert.equal(count, 400);
  assert.equal(pages.length, 5);
  pages.forEach((p, n) => assert.ok(maxError(p, heard[n]) < 0.004));
});

test("a fragment keeps complete columns only, and a damaged or mono file gives a useful error", () => {
  const data = wav(SAMPLES + 231);
  write(data, 0, perform(voices, prints)(0).audio);
  const bytes = Buffer.concat([Buffer.alloc(31), data]).subarray(31);
  const { count, pages } = readWave(bytes);
  assert.equal(count, 1);
  assert.equal(pages.length, 1);
  assert.ok(cut(pages[0], 0).some(v => v > 0));
  assert.ok(pages[0].subarray(SIZE * 2).every(v => v === 0));
  for (const i of [0, 4, 8, 12, 16, 20, 22, 24, 28, 32, 34, 36, 40]) {
    const bad = data.slice();
    bad[i] ^= 1;
    assert.throws(() => readWave(bad), /stereo WAV/);
  }
  assert.throws(() => readWave(wav(SAMPLES)), /No drawing/);
  assert.throws(() => readWave(wav(SAMPLES * 3, 1)), /stereo WAV/);
  assert.throws(() => readWave(data.slice(0, -1)), /stereo WAV/);
  assert.throws(() => readWave(new Uint8Array(MAX_FILE + 1)), /stereo WAV/);
});

test("all listening positions are downstream of the recorded signal", () => {
  const gains = [];
  const bus = { connect() {} };
  const ctx = {
    currentTime: 9, createChannelSplitter: () => bus, createChannelMerger: () => bus,
    createGain() {
      const gain = { setTargetAtTime(v, when, ramp) {
        assert.equal(when, 9);
        assert.ok(ramp > 0);
        this.value = v;
      } };
      gains.push(gain);
      return { gain, connect() {} };
    },
  };
  const monitor = listening(ctx, 0);
  assert.equal(monitor.bus, bus);
  const matrix = () => gains.map(v => v.value);
  assert.deepEqual(matrix(), [1, 0, 0, 1]);
  monitor.listen(1);
  assert.deepEqual(matrix(), [0.5, 0.5, 0.5, 0.5]);
  monitor.listen(2);
  assert.deepEqual(matrix(), [1.34, -1.34, 1.34, -1.34]);
});
