// The cinema uses the compressed sound of one published performance.
// Keep this separate from the much stricter reader for a visitor's WAV.
// No drawing, attack table or reference print enters the measurement.
const { RATE } = require("./reels");
const { COUNT, SIZE, SAMPLES, sheet, cut, hear, limit } = require("./difference");

const seconds = COUNT * SAMPLES / RATE;
const broken = "This browser couldn’t read the stereo soundtrack. You can still play the film or return to the instrument.";

// Some AAC decoders include the encoder delay. Try the ordinary frame
// boundaries and keep the alignment that puts both inks on the paper.
function alignment(a, b) {
  let origin = -1, best = Infinity;
  for (const n of [0, 1024, 2048, 2112, 512]) {
    if (a.length - n < COUNT * SAMPLES - 1024) continue;
    let error = 0, mass = 0;
    for (let j = 1; j <= 8; j++) {
      const first = n + j * SAMPLES;
      const line = hear(a.subarray(first, first + SAMPLES), b.subarray(first, first + SAMPLES), j);
      for (const v of line) {
        error += Math.abs(v - limit(v));
        mass += limit(v);
      }
    }
    if (mass > SIZE && error < best) {
      origin = n;
      best = error;
    }
  }
  if (origin < 0 || best > 0.06 * 8 * SIZE * 2) throw Error(broken);
  return origin;
}

function readSoundtrack(buffer, count = COUNT) {
  if (buffer.numberOfChannels !== 2 || buffer.sampleRate !== RATE ||
      Math.abs(buffer.length - COUNT * SAMPLES) > 4096 ||
      !Number.isInteger(count) || count < 1 || count > COUNT) throw Error(broken);
  const a = buffer.getChannelData(0);
  const b = buffer.getChannelData(1);
  const origin = alignment(a, b);
  const pages = Array.from({ length: Math.ceil(count / SIZE) }, sheet);
  let loss = 0;
  for (let j = 0; j < count; j++) {
    const first = origin + j * SAMPLES;
    const line = hear(a.subarray(first, first + SAMPLES), b.subarray(first, first + SAMPLES), j);
    const target = cut(pages[Math.floor(j / SIZE)], j % SIZE);
    for (let p = 0; p < line.length; p++) {
      const value = limit(line[p]);
      loss += Math.abs(value - line[p]);
      target[p] = value;
    }
  }
  if (!Number.isFinite(loss) || loss > 0.08 * count * SIZE * 2) throw Error(broken);
  return { pages, count };
}

async function listenToFilm(src, count, signal) {
  const response = await fetch(src, { signal });
  if (!response.ok) throw Error(broken);
  const audio = await response.arrayBuffer();
  const Context = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const decoder = new Context(2, 1, RATE);
  const buffer = await decoder.decodeAudioData(audio);
  if (!signal.aborted) return readSoundtrack(buffer, count);
}

module.exports = { readSoundtrack, listenToFilm, broken, seconds };
