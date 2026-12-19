// Twelve tuned listeners in each of three octaves. A card tries to paint
// the most resonant pitch class it hears from the other one. Work on the
// actual signal: a detuned reed can leave a colour its score never called.
const { RATE } = require("./reels");
const { inks } = require("./paper");

const palette = [
  [50, 182, 68], [0, 153, 102], [184, 21, 132], inks.gold,
  [221, 64, 91], [8, 155, 164], [75, 61, 175], inks.vermilion,
  [147, 202, 43], [115, 46, 167], [230, 215, 45], [15, 124, 194],
];
const coefficients = Array.from({ length: 36 }, (_, i) => {
  const frequency = 440 * 2 ** ((48 + i - 69) / 12);
  return 2 * Math.cos(2 * Math.PI * frequency / (RATE / 4));
});

// The beat contains six 100 ms windows. Average four samples before the
// Goertzel recurrence. This estimates resonance, not a transcription.
function resonance([left, right]) {
  const size = RATE / 40;
  const mid = new Float32Array(left.length / 4);
  for (let i = 0; i < left.length; i++) mid[i >> 2] += (left[i] + right[i]) / 8;
  const power = new Float64Array(12);
  for (let bin = 0; bin < coefficients.length; bin++) {
    const c = coefficients[bin];
    for (let end = size; end <= mid.length; end += size) {
      let a = 0, b = 0;
      for (let i = end - size; i < end; i++) {
        const v = mid[i] + c * a - b;
        b = a;
        a = v;
      }
      power[bin % 12] += Math.max(0, a * a + b * b - c * a * b);
    }
  }
  const level = Math.max(...power);
  if (level < 1e-6) return null;
  const key = power.indexOf(level);
  return { colour: palette[key], key, focus: level / power.reduce((sum, p) => sum + p, 0) };
}

module.exports = { resonance, palette };
