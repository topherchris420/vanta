const { chladni, chladniModeAt } = require("./instruments");
const SILENT_PLATE_INPUT = Object.freeze({ frequency: null, energy: 0 });

// Scope the experiment to the plate's working range. An unpitched breath
// or a quiet room must not snap the sand to a random bin.
function plateInput(spectrum, waveform, sampleRate, fftSize) {
  if (!(sampleRate > 0) || !(fftSize > 0) || !waveform.length) return SILENT_PLATE_INPUT;
  let power = 0;
  for (const value of waveform) power += value * value;
  const rms = Math.sqrt(power / waveform.length);
  if (!(rms > 0.012)) return SILENT_PLATE_INPUT;
  const spacing = sampleRate / fftSize;
  const first = Math.max(1, Math.ceil(180 / spacing));
  const last = Math.min(spectrum.length - 2, Math.floor(5600 / spacing));
  let sum = 0, peak = -Infinity, index = 0;
  for (let i = first; i <= last; i += 1) {
    const db = spectrum[i];
    if (!Number.isFinite(db)) continue;
    sum += Math.pow(10, db / 10);
    if (db > peak) {
      peak = db;
      index = i;
    }
  }
  if (!index || Math.pow(10, peak / 10) < 12 * sum / (last - first + 1)) return SILENT_PLATE_INPUT;
  const before = spectrum[index - 1];
  const after = spectrum[index + 1];
  const curvature = before - 2 * peak + after;
  const fraction = Number.isFinite(curvature) && curvature < -1e-6
    ? Math.min(0.5, Math.max(-0.5, 0.5 * (before - after) / curvature))
    : 0;
  return { frequency: (index + fraction) * spacing, energy: Math.min(1, 3.2 * rms) };
}

function plateResponse(frequency, energy) {
  if (!Number.isFinite(frequency) || !(energy > 0)) return 0;
  return chladniModeAt(frequency).resonance * Math.min(energy, 1);
}

// Sample the existing square-plate model along a bounded grid. This
// companion view is static for a chosen mode (including when WebGL is off).
function nodalDiagram(m, n, resolution = 40) {
  const value = (i, j) => chladni(m, n, 2 * i / resolution - 1, 2 * j / resolution - 1);
  const crossing = (a, b) => a === b ? 0.5 : a / (a - b);
  const coordinate = (v) => (v * 100 / resolution).toFixed(2);
  let path = "";
  for (let j = 0; j < resolution; j += 1) {
    for (let i = 0; i < resolution; i += 1) {
      const corners = [value(i, j), value(i + 1, j), value(i + 1, j + 1), value(i, j + 1)];
      const points = [];
      for (let edge = 0; edge < 4; edge += 1) {
        const a = corners[edge], b = corners[(edge + 1) % 4];
        if ((a >= 0) === (b >= 0)) continue;
        const t = crossing(a, b);
        points.push([[i + t, j], [i + 1, j + t], [i + 1 - t, j + 1], [i, j + 1 - t]][edge]);
      }
      // In a saddle cell the centre decides which of the two sign regions joins.
      if (points.length === 4 && (chladni(m, n, (2 * i + 1) / resolution - 1, (2 * j + 1) / resolution - 1) >= 0) !== (corners[0] >= 0)) {
        points.push(points.shift());
      }
      for (let k = 1; k < points.length; k += 2) {
        path += `M${points[k - 1].map(coordinate).join(" ")}L${points[k].map(coordinate).join(" ")}`;
      }
    }
  }
  return path;
}

module.exports = { SILENT_PLATE_INPUT, plateInput, plateResponse, nodalDiagram };
