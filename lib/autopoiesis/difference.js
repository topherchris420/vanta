// The Fifth String. A print is 20 seconds of stereo. Each quarter second
// contains one vertical cut through the print. Four instrumental parts are
// shared by the channels. Only the paper sounds with opposite polarities.
const { RATE } = require("./reels");
const SIZE = 80;
const PAGES = 5;
const SECONDS = 0.25;
const COUNT = SIZE * PAGES;
const SAMPLES = RATE * SECONDS;
const CYCLE = RATE / 5;             // an integral number of turns at every pitch
const EDGE = (SAMPLES - CYCLE) / 2; // 25 ms free at each edge to join the tones
const STEP = 6;                     // the highest tone is below 2 kHz
const TAU = 2 * Math.PI;
const limit = (x, low = 0, high = 1) => Math.max(low, Math.min(x, high));
const sheet = () => new Float32Array(SIZE * SIZE * 2);
const cut = (ink, x) => ink.subarray(x * SIZE * 2, (x + 1) * SIZE * 2);

// Reserve odd multiples of 5 Hz for a bowed line following the centre of
// the ink. The two pigments occupy the two phases of the other frequencies.
// The fixed rotation keeps a broad wash from peaking on the same sample.
function band(y) {
  const h = SIZE - 1 - y;
  const hz = 90 + h * 10 + Math.max(0, h - 19) * 10 + Math.max(0, h - 49) * 10;
  return { hz, phase: 0.7519 * h * h, gain: 0.00128 / (1 + (hz / 1080) ** 1.8) };
}

let pitches;
function strings() {
  if (!pitches) pitches = Array.from({ length: SIZE }, (_, y) => {
    const { hz, phase, gain } = band(y);
    const blue = new Float32Array(CYCLE / 2), red = new Float32Array(CYCLE / 2);
    for (let j = 0; j < blue.length; j++) {
      const a = TAU * hz * j / RATE + phase;
      blue[j] = Math.cos(a);
      red[j] = Math.sin(a);
    }
    return { blue, red, gain };
  });
  return pitches;
}

function weigh(line) {
  let b = 0, r = 0, moment = 0, edges = 0, last = 0;
  for (let y = 0; y < SIZE; y++) {
    const blue = line[y * 2], red = line[y * 2 + 1], n = red + blue;
    b += blue;
    r += red;
    moment += (SIZE - y - 0.5) * n;
    edges += Math.abs(n - last);
    last = n;
  }
  const mass = b + r;
  return {
    mass, red: mass ? r / mass : 0,
    height: mass ? moment / (mass * SIZE) : 0.38,
    edges: (edges + last) * 0.5,
  };
}

// Four seconds cut from the attack measurements of each recording.
// Milliseconds after the cut and spectral change as a percentage of its peak.
// Each row turns around on its second and fourth readings. See docs/study-x.md.
const marks = [
  // Eye of the Beholder · 0:25
  [[392,45], [831,56], [1051,44], [1191,42], [1430,36], [1670,64], [2109,54], [2348,37], [2987,100], [3346,81], [3745,47]],
  // Quadratic Equation · 0:34
  [[432,79], [791,86], [1709,73], [2088,78], [2447,86], [2687,73], [3246,100], [3744,86]],
  // scene 3 · 0:12
  [[362,83], [741,85], [1080,70], [1440,75], [1819,84], [2178,60], [2557,89], [2916,91], [3635,100]],
  // T E N E T · 0:32
  [[17,68], [177,72], [496,65], [636,67], [796,66], [1255,73], [1414,62], [1734,100], [1893,62], [2073,67], [2212,77], [2372,78], [2532,69], [2711,74], [3011,73], [3170,66], [3330,67], [3789,73], [3949,68]],
  // Jan Vermeer · 1:00
  [[153,38], [433,71], [672,69], [1171,54], [1431,64], [1670,50], [1910,100], [2169,31], [2388,59], [2648,86], [2907,54], [3147,49], [3426,95], [3646,36], [3885,44]],
];

function attacks(index) {
  const page = Math.floor(index/SIZE);
  const backwards = Math.floor(index/16)%2 === 1;
  const local = (index%16)*250;
  const list = [];
  for (const [ms, strength] of marks[page]) {
    const dt = (backwards ? 4000-ms : ms)-local;
    if (dt>=0 && dt<250) list.push([dt/1000,strength/100]);
  }
  return list;
}

// The fifth can borrow the playing hand as well as the paint. Print an
// excerpt of the centre in opposite signs, exactly 100 ms apart. Adding
// the halves before reading the ink cancels this little pair of stutters.
function stutter(mid, side, index, weight) {
  const span = CYCLE/2;
  const row = Math.floor(index / SIZE);
  const level = [0.14,0.23,0.115,0.255,0.16][row];
  const direction = weight.red > 0.46;
  const lag = Math.floor(weight.height*span);
  const second = index%2 ? 2.25 : 1.5;
  for (let i=0; i<span; i++) {
    const k = direction ? lag+span-i : i+lag;
    const z = mid[k] - mid[Math.floor(i*second)]*0.49;
    const window = Math.min(1, i/380, (span-i-1)/1210);
    const patch = Math.tanh(z*1.73) * window * level;
    side[i+EDGE]+=patch;
    side[i+EDGE+span]-=patch;
  }
}

const scale = [115, 135, 145, 155, 175, 195, 235, 265, 295, 315, 345, 395, 465, 525, 585];
function sing(line, weight, index) {
  const table = strings(), period = new Float32Array(CYCLE);
  if (!weight.mass) return period;
  for (let y = 0; y < SIZE; y++) {
    const { gain, blue, red } = table[y];
    const b = line[y * 2] * gain, r = line[y * 2 + 1] * gain;
    if (b + r <= 0) continue;
    for (let j = 0; j < blue.length; j++) period[j] += blue[j] * b + red[j] * r;
  }
  period.copyWithin(CYCLE / 2, 0, CYCLE / 2);
  const page = Math.floor(index / SIZE);
  const hits = attacks(index);
  const strength = hits.reduce((n, [,v])=>Math.max(n,v),0);
  const j = index % SIZE;
  const gap = page === 3 && j >= 32 && j < 42;
  const ending = page === 4 ? limit((SIZE-j-0.6)/9) : 1;
  const step = [2,1,0,3,0,-1,0,1,3,-1];
  const pitch = Math.round(weight.height*11 + weight.red*1.5)
    + [0,-2,0,1,1][page] + (page===2 ? 0 : step[(Math.floor(j/3)+page*3)%10]);
  const f = scale[limit(pitch, 0, scale.length - 1)];
  const upper = TAU * (Math.round((f*1.497-5)/10)*10+5) / RATE;
  const held = page===2 || gap;
  const level = Math.min(1, weight.mass*1.7) * (held ? 0.052 : 0.007+0.071*strength) * ending;
  const song = held ? 0.035 : 0.112;
  for (let n = 0; n < period.length/2; n++) {
    const a = f * TAU * n / RATE;
    const tone = level * (Math.sin(a) + 0.19 * Math.sin(3*a + 0.7) + weight.red * 0.08 * Math.sin(5*a));
    const t = (n+EDGE)/RATE;
    let syllable = 0;
    for (const [onset, volume] of hits) {
      const at = (0.1+t-(onset%0.1))%0.1;
      const amount = Math.min(1, at*150) * Math.exp(-at*43) * Math.min(1, (0.1-at)*180);
      syllable += song * volume * amount * (Math.sin(n*upper) + 0.23*Math.sin(n*upper*3));
    }
    const voice = tone + syllable * ending;
    period[n] += voice;
    period[n+CYCLE/2] -= voice;
  }
  return period;
}

// The first edge continues the preceding chord. Resetting the phase at
// every cut would leave a train of clicks and split the two colours.
function bow() {
  let previous = new Float32Array(CYCLE);
  return (line, index, weight = weigh(line), mid) => {
    const next = sing(line, weight, index);
    const side = new Float32Array(SAMPLES);
    for (let i = 0; i < SAMPLES; i++) {
      const j = (i + SAMPLES * index) % CYCLE;
      if (i < EDGE) {
        const t = (1 - Math.cos(Math.PI * i / EDGE)) / 2;
        side[i] = (1 - t) * previous[j] + t * next[j];
      } else if (index === COUNT - 1 && i >= SAMPLES - EDGE) {
        side[i] = next[j] * (1 - Math.cos(Math.PI * (SAMPLES - i - 1) / EDGE)) / 2;
      } else side[i] = next[j];
    }
    if (mid && weight.mass) stutter(mid, side, index, weight);
    previous = next;
    return side;
  };
}

// Listen to the sounding difference. A 200 ms measurement rejects both the
// other rows and the odd 5 Hz multiples by orthogonality. A mono fold is blank.
function hear(left, right, index) {
  const table = strings(), out = new Float32Array(2 * SIZE);
  const side = new Float32Array(CYCLE / STEP);
  const start = (index * SAMPLES + EDGE) % (CYCLE / 2);
  for (let j = 0; j < side.length; j++) {
    const i = EDGE + STEP * j;
    side[j] = (left[i] - right[i]) * 0.5;
  }
  for (let y = 0; y < SIZE; y++) {
    const { blue, red, gain } = table[y];
    let b = 0, r = 0, k = start;
    for (let j = 0; j < side.length; j++) {
      b += blue[k] * side[j];
      r += red[k] * side[j];
      k += STEP;
      if (k >= blue.length) k -= blue.length;
    }
    const scale = 2 / (gain * side.length);
    out[2 * y] = b * scale;
    out[2 * y + 1] = r * scale;
  }
  return out;
}

const MAX_FILE = 44 + COUNT * SAMPLES * 4;
const bad = "Choose a saved stereo WAV from The Fifth String.";
function readWave(bytes) {
  if (bytes.length < 44 + SAMPLES * 4 || bytes.length > MAX_FILE) throw Error(bad);
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (v.getUint32(0) !== 0x52494646 || v.getUint32(8) !== 0x57415645 ||
      v.getUint32(12) !== 0x666d7420 || v.getUint32(36) !== 0x64617461 ||
      v.getUint32(16, true) !== 16 || v.getUint16(20, true) !== 1 ||
      v.getUint16(22, true) !== 2 || v.getUint32(24, true) !== RATE ||
      v.getUint32(28, true) !== RATE * 4 || v.getUint16(32, true) !== 4 ||
      v.getUint16(34, true) !== 16 || v.getUint32(40, true) !== bytes.length - 44 ||
      v.getUint32(4, true) !== bytes.length - 8 || (bytes.length - 44) % 4) throw Error(bad);
  const count = Math.floor((bytes.length - 44) / (4 * SAMPLES));
  const pages = Array.from({ length: Math.ceil(count / SIZE) }, sheet);
  const a = new Float32Array(SAMPLES), b = new Float32Array(SAMPLES);
  let badInk = 0, ink = 0;
  for (let i = 0; i < count; i++) {
    for (let j = EDGE; j < EDGE + CYCLE; j += STEP) {
      const offset = 44 + (SAMPLES * i + j) * 4;
      a[j] = v.getInt16(offset, true) / 32767;
      b[j] = v.getInt16(offset + 2, true) / 32767;
    }
    const line = hear(a, b, i);
    const printed = cut(pages[Math.floor(i / SIZE)], i % SIZE);
    for (let j = 0; j < line.length; j++) {
      const x = line[j];
      if (x < -0.012 || x > 1.012) badInk++;
      if (x > 0.02) ink++;
      printed[j] = x < 0.002 ? 0 : limit(x);
    }
  }
  if (badInk > Math.max(3, ink * 0.002)) throw Error(bad);
  if (!ink) throw Error("No drawing in the stereo difference. Use the original stereo take.");
  return { pages, count };
}

module.exports = {
  SIZE, SECONDS, COUNT, PAGES, SAMPLES, MAX_FILE,
  sheet, limit, cut, band, weigh, attacks, bow, hear, readWave,
};
