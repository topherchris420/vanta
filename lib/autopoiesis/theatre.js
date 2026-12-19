const { RATE } = require("./reels");
const { tempo, beats, readBeat } = require("./afterYou");
const { impress } = require("./paper");
const { listener, pins, boards } = require("./space");

const beatFrames = Math.round(RATE * tempo);
const roots = [57, 57, 57, 57, 57, 45, 33, 48, 48, 48, 48, 48, 63, 63, 63, 48, 63, 39];
const limit = (x) => Math.max(0, Math.min(1, x));

// A small paper theatre. The cuts sit at different depths and the position
// of the two sounding boards follows how much paper is left on each side.
// One direct and two image sources, followed by a short, shared room.
function rays({ index }, seat, walls) {
  const ear = listener(seat);
  const [place, depth] = pins[index];
  const reference = Math.hypot(place - ear, depth);
  function path(source, amount) {
    const dx = source - ear;
    const distance = Math.hypot(dx, depth);
    const azimuth = dx / distance;
    const pan = (1 + 0.88 * azimuth) * Math.PI / 4;
    const gain = amount * Math.min(1.21, 2.63 / distance ** 0.92);
    const time = Math.round((distance - reference) * RATE / 343);
    return {
      offset: time, left: gain * Math.cos(pan), right: gain * Math.sin(pan),
      skew: Math.round(0.00049 * RATE * azimuth),
    };
  }
  return [path(place, 1), path(2 * walls[0] - place, 0.36), path(2 * walls[1] - place, 0.29)];
}

function theatre(voices) {
  const capacity = beatFrames * 8;
  const left = new Float32Array(capacity), right = new Float32Array(capacity);
  const lines = [1471, 1831, 2017, 2477, 3413, 3907].map((n) => new Float32Array(n));
  const echoL = new Float32Array(10843), echoR = new Float32Array(18233);
  let cursor = 0, peak = 0, last = 0, tailL = 0, tailR = 0;

  function strike(event, seat, walls) {
    const { at, level, pitch, voice, duration, reverse, contour } = event;
    const sample = voices[voice];
    const ratio = 2 ** ((pitch - roots[voice]) / 12);
    const count = Math.min(Math.floor((sample.length - 2) / ratio), Math.round(duration * RATE));
    const fadeIn = reverse ? 359 : 17, fadeOut = Math.min(1320, count * 0.32);
    const base = Math.round(at * RATE);
    const paths = rays(event, seat, walls);
    let smooth = 0;
    for (let j = 0; j < count; j++) {
      const u = (reverse ? count - 1 - j : j) * ratio, k = Math.floor(u);
      const value = sample[k] + (sample[k + 1] - sample[k]) * (u - k);
      let pressure = 1;
      if (contour) {
        const q = 4 * j / count, rib = Math.floor(q);
        const ink = contour[rib] + (q - rib) * (contour[rib + 1] - contour[rib]);
        pressure = 0.59 + ink * 0.61;
      }
      const dry = level * value * pressure * Math.min(1, j / fadeIn, (count - 1 - j) / fadeOut);
      smooth += (dry - smooth) * 0.348;
      for (let i = 0; i < 3; i++) {
        const path = paths[i];
        const t = base + j + path.offset;
        const source = i === 0 ? dry : smooth;
        left[t + Math.max(0, path.skew)] += source * path.left;
        right[t - Math.min(0, path.skew)] += source * path.right;
      }
    }
  }

  function play(beat, sheet, seat = 0, feedback = true) {
    const events = readBeat(beat, sheet.notes);
    const walls = boards(sheet.notes);
    for (const event of events) strike(event, seat, walls);
    const audio = [new Float32Array(beatFrames), new Float32Array(beatFrames)];
    let powerL = 0, powerR = 0, change = 0, slow = 0, fast = 0;
    const long = beat >= 45 && beat < 70;
    for (let j = 0; j < beatFrames; j++, cursor++) {
      let l = left[j], r = right[j];
      const mono = (l + r) * 0.5;
      const a = cursor % echoL.length, b = cursor % echoR.length;
      tailL += 0.33 * (echoL[a] - tailL);
      tailR += 0.31 * (echoR[b] - tailR);
      echoL[a] = l + tailR * 0.27;
      echoR[b] = r + tailL * 0.32;
      const room = long ? 0.099 : 0.046;
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i], k = cursor % line.length;
        const reflected = line[k];
        line[k] = mono + reflected * 0.611 + line[(k + 1) % line.length] * 0.17;
        if (i % 2) r += room * reflected;
        else l += room * reflected;
      }
      l += tailR * (long ? 0.21 : 0.13);
      r += tailL * (long ? 0.23 : 0.16);
      peak = Math.max(peak * 0.99979, Math.abs(l), Math.abs(r));
      const gain = 1.66 / (1 + 0.57 * peak);
      const fade = beat === beats - 1 ? (beatFrames - j - 1) / beatFrames : 1;
      const x = Math.tanh(l * gain) * 0.879 * fade;
      const y = Math.tanh(r * gain) * 0.879 * fade;
      audio[0][j] = x;
      audio[1][j] = y;
      powerL += x * x;
      powerR += y * y;
      const mid = (x + y) * 0.5;
      change += (mid - last) ** 2;
      if (j < beatFrames * 0.21) fast += mid * mid;
      else slow += mid * mid;
      last = mid;
    }
    for (const track of [left, right]) {
      track.copyWithin(0, beatFrames);
      track.fill(0, capacity - beatFrames);
    }
    const power = powerL + powerR;
    const weight = limit(Math.sqrt(power / (2 * beatFrames)) * 6.8);
    const balance = (powerR - powerL) / (power + 1e-8);
    const edge = limit(5.3 * Math.sqrt(change / (fast + slow + 1e-8)) + 0.26 * fast / (fast + slow + 1e-8));
    let mark = null;
    if (events.length && weight > 0.015) {
      const source = events.reduce((a, b) => a.level > b.level ? a : b).index;
      // The answering part receives the mark. When it is missing the
      // impression falls through to the next occupied piece of paper.
      let index = 9 - source;
      while (!sheet.notes[index]) index = (index + 1) % 10;
      mark = { source, index, beat, edge, weight, balance };
      if (feedback) impress(sheet, mark);
    }
    return { audio, events, mark, walls };
  }
  return play;
}

module.exports = { theatre, beatFrames, rays };
