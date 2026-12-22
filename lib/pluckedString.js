// A string pulled aside at one point and let go. Its shape is the sum of its
// harmonics, each with the share a pluck at that point gives it:
//
//   a_n = 2h sin(n pi p) / (n^2 pi^2 p (1 - p))
//
// The upper harmonics die first, which is why a plucked string starts as a
// corner and ends as a curve. The motion is slowed so an eye can follow it.
const HARMONICS = 9;
const DECAY = 0.85;

const pluckAmplitudes = (at, height = 1) => {
  const p = Math.min(0.92, Math.max(0.08, at));
  return Array.from({ length: HARMONICS }, (_, i) => {
    const n = i + 1;
    return (2 * height * Math.sin(n * Math.PI * p)) / (n * n * Math.PI * Math.PI * p * (1 - p));
  });
};

const displacement = (amplitudes, x, seconds, hertz) =>
  amplitudes.reduce((sum, amplitude, i) => {
    const n = i + 1;
    return sum + amplitude * Math.sin(n * Math.PI * x) *
      Math.cos(2 * Math.PI * n * hertz * seconds) * Math.exp(-DECAY * (0.7 + 0.3 * n) * seconds);
  }, 0);

// When the string has nothing left that a screen could show.
const isStill = (seconds) => Math.exp(-DECAY * seconds) < 0.03;

module.exports = { displacement, isStill, pluckAmplitudes };
