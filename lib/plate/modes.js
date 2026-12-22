// What the plate does when a note sounds.
//
// A round membrane rings in modes J_n(k r) cos(n t). The plate gives each note
// the mode whose number of lobes is its place in the chord (3, 4, 5, 6 or 8),
// and lets k rise with frequency as it does on a real membrane. Both scale by
// the same n, so every note peaks at the same distance from the middle and the
// five figures are drawn to one measure.
//
// This is a drawing made from the physics, not a recording of a plate.

// Integral form of the Bessel function of the first kind. The integrand is
// periodic, so the trapezium rule converges faster than any power of the step.
const besselJ = (order, x, steps = 96) => {
  let sum = 0;
  for (let i = 0; i < steps; i += 1) {
    const t = ((i + 0.5) / steps) * Math.PI;
    sum += Math.cos(order * t - x * Math.sin(t));
  }
  return sum / steps;
};

// How tightly the rings pack. At this value the outermost ring of the highest
// note still has room for grains on a phone.
const REACH = 3.9;

const radial = (harmonic, r) => besselJ(harmonic, harmonic * REACH * r);

// J_n and its slope along the radius, each scaled so the loudest ring is 1.
// One row per note, sampled in pairs for an RG texture.
const createModeTable = (harmonics, samples = 256) => {
  const table = new Float32Array(harmonics.length * samples * 2);
  harmonics.forEach((harmonic, row) => {
    const values = Array.from({ length: samples }, (_, i) => radial(harmonic, i / (samples - 1)));
    const peak = Math.max(...values.map(Math.abs));
    values.forEach((value, i) => {
      const before = values[Math.max(0, i - 1)];
      const after = values[Math.min(samples - 1, i + 1)];
      const span = (Math.min(samples - 1, i + 1) - Math.max(0, i - 1)) / (samples - 1);
      const at = (row * samples + i) * 2;
      table[at] = value / peak;
      table[at + 1] = (after - before) / span / peak;
    });
  });
  return table;
};

// Which notes sound, as a level for each. One note rings a little fuller than
// any one of five does, so a single figure is as deep as the chord's.
const levelsFor = (ids, soundingIds) => {
  const sounding = new Set(soundingIds);
  const count = ids.filter((id) => sounding.has(id)).length;
  const level = count ? 1 / Math.sqrt(count) : 0;
  return ids.map((id) => (sounding.has(id) ? level : 0));
};

module.exports = { REACH, besselJ, createModeTable, levelsFor };
