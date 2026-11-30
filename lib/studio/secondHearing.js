const SAMPLE_RATE = 24000;
const DURATION = 7;
const TAU = 2 * Math.PI;

// An original six-note miniature. The soft low pedal begins with note one.
const SCORE = Object.freeze([
  { pitch: "D4", time: 0, length: 1.95, midi: 62 },
  { pitch: "A4", time: 0.82, length: 1.65, midi: 69 },
  { pitch: "F4", time: 1.65, length: 1.85, midi: 65 },
  { pitch: "E4", time: 2.95, length: 1.85, midi: 64 },
  { pitch: "B♭4", time: 3.84, length: 1.25, midi: 70 },
  { pitch: "D4", time: 5.05, length: 1.9, midi: 62 },
].map(Object.freeze));

function createRecording() {
  const count = SAMPLE_RATE * DURATION;
  const samples = new Float32Array(count);
  for (const { time, length, midi } of SCORE) {
    const hz = 440 * 2 ** ((midi - 69) / 12);
    const offset = Math.round(time * SAMPLE_RATE);
    const frames = Math.min(count - offset, Math.round(length * SAMPLE_RATE));
    for (let i = 0; i < frames; i++) {
      const t = i / SAMPLE_RATE;
      const phase = TAU * hz * t;
      const envelope = Math.min(1, t / 0.027, (length - t) / 0.21);
      const tone = Math.sin(phase) + 0.24 * Math.exp(-2 * t) * Math.sin(2 * phase)
        + 0.08 * Math.exp(-8 * t) * Math.sin(3 * phase);
      samples[offset + i] += 0.16 * envelope * Math.exp(-1.7 * t) * tone;
    }
  }
  for (let i = 0; i < count; i++) {
    const t = i / SAMPLE_RATE;
    samples[i] += 0.038 * Math.min(1, t / 0.6, (DURATION - t) / 0.55)
      * Math.sin(TAU * (440 * 2 ** ((38 - 69) / 12)) * t);
  }

  const bytes = new Uint8Array(44 + count * 2);
  const view = new DataView(bytes.buffer);
  const tag = (offset, text) => {
    for (let i = 0; i < text.length; i++) bytes[offset + i] = text.charCodeAt(i);
  };
  tag(0, "RIFF"); view.setUint32(4, bytes.length - 8, true); tag(8, "WAVE");
  tag(12, "fmt "); view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, SAMPLE_RATE, true); view.setUint32(28, SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  tag(36, "data"); view.setUint32(40, count * 2, true);
  for (let i = 0; i < count; i++) {
    view.setInt16(44 + i * 2, Math.round(32767 * Math.max(-1, Math.min(1, samples[i]))), true);
  }
  return bytes;
}

module.exports = { SCORE, DURATION, SAMPLE_RATE, createRecording };
