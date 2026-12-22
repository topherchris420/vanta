// The page is laid out on the chord it plays.
//
// Five notes, G3 C4 E4 G4 C5, stand at 3 : 4 : 5 : 6 : 8. They are whole-number
// multiples of one low C that nobody plays. Everything the layout needs follows
// from those five integers:
//
// - A string that sounds a note is as long as one over its frequency, so the
//   strings measure 1, 3/4, 3/5, 1/2 and 3/8. Pictures, titles and rules take
//   those lengths.
// - The type has a width axis from 50 to 200. The same lengths fall on 200,
//   150, 120, 100 and 75, so each title is set at the width of its own string.
// - A wave with n lobes, turning at n times a common rate, holds still against
//   four others doing the same. In tune, five waves turn as one figure.
//
// Nothing here is typed in by hand: retune a channel in data/practice.js and
// the page is laid out again.

const typeMetrics = require("./typeMetrics.json");

// Equal temperament puts E4 fourteen cents above a true fifth harmonic, which
// is 0.8 percent. Anything looser would let an unrelated note pass as in tune.
const TOLERANCE = 0.01;
const HIGHEST_ROOT = 8;

// The smallest whole numbers the frequencies stand at, in the order given.
const harmonicsOf = (frequencies) => {
  const lowest = Math.min(...frequencies);
  if (!frequencies.length || !(lowest > 0)) throw new Error("A chord needs positive frequencies.");
  for (let root = 1; root <= HIGHEST_ROOT; root += 1) {
    const ratios = frequencies.map((frequency) => (frequency / lowest) * root);
    if (ratios.every((ratio) => Math.abs(ratio / Math.round(ratio) - 1) <= TOLERANCE)) {
      return ratios.map(Math.round);
    }
  }
  throw new Error("These notes share no low fundamental, so the page has no measure.");
};

const WIDEST = 200;
const NARROWEST = 50;

const createChordGeometry = (channels) => {
  const harmonics = harmonicsOf(channels.map(({ frequency }) => frequency));
  const lowest = Math.min(...harmonics);
  const strings = channels.map((channel, index) => {
    const harmonic = harmonics[index];
    const length = lowest / harmonic;
    return {
      id: channel.id,
      harmonic,
      length,
      width: Math.min(WIDEST, Math.max(NARROWEST, Math.round(length * WIDEST))),
    };
  });
  return {
    strings,
    byId: Object.fromEntries(strings.map((string) => [string.id, string])),
    // Five letters at five widths take the same room as five at their mean.
    unison: Math.round(strings.reduce((sum, { width }) => sum + width, 0) / strings.length),
    ratio: [...harmonics].sort((a, b) => a - b).join(" : "),
  };
};

// Width in em of a run of text at one width of the axis. Reads the font's own
// advances, so a title is sized to its string before any script runs.
const measureRun = (text, width) => {
  const table = typeMetrics.advances[width];
  if (!table) throw new Error(`Science Gothic is not measured at width ${width}.`);
  return Array.from(String(text)).reduce((sum, letter) => sum + (table[letter] ?? table.n), 0);
};

// The same run measured from the first stem to the last: how much of it is ink,
// and how far in the ink begins.
const measureInk = (text, width) => {
  const letters = Array.from(String(text));
  const sides = typeMetrics.bearings[width];
  const [start] = sides?.[letters[0]] ?? [0, 0];
  const [, end] = sides?.[letters[letters.length - 1]] ?? [0, 0];
  return { start, ink: measureRun(text, width) - start - end };
};

// The word "notes" has five letters, and so does "chord". The first is set with
// each letter at its own string's width; the second with all five in unison.
const spellInWidths = (word, geometry) => {
  const letters = Array.from(word);
  if (letters.length !== geometry.strings.length) {
    throw new Error(`"${word}" does not have one letter for every note.`);
  }
  return letters.map((letter, index) => ({ letter, ...geometry.strings[index] }));
};

// One closed line for a set of notes: a circle bent by each of its waves. It
// closes because every harmonic is a whole number, and no two threads share one.
const figurePath = (harmonics, { size = 100, depth = 0.42, steps = 240 } = {}) => {
  const half = size / 2;
  const waves = harmonics.length || 1;
  const rim = half * 0.96;
  const radius = rim / (1 + depth);
  const points = Array.from({ length: steps }, (_, step) => {
    const angle = (step / steps) * Math.PI * 2;
    const swell = harmonics.reduce((sum, n) => sum + Math.cos(n * angle), 0) / waves;
    const r = radius * (1 + depth * swell);
    return `${(half + r * Math.sin(angle)).toFixed(2)} ${(half - r * Math.cos(angle)).toFixed(2)}`;
  });
  return `M${points.join("L")}Z`;
};

module.exports = { createChordGeometry, figurePath, harmonicsOf, measureInk, measureRun, spellInWidths };
