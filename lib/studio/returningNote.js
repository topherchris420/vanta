const SAMPLE_RATE = 24000;
const OPENING = Object.freeze([62, 65, 69]);
const ENDINGS = Object.freeze({ down: Object.freeze([65, 64, 62]), up: Object.freeze([70, 72, 74]) });
const CHOICES = Object.freeze({ lower: "Lower", higher: "Higher", unsure: "Not sure" });
const NAMES = ["C", "C sharp", "D", "E flat", "E", "F", "F sharp", "G", "A flat", "A", "B flat", "B"];

function pitchName(midi) {
  return `${NAMES[midi % 12]} ${Math.floor(midi / 12) - 1}`;
}

// Fixed level, envelope, tempo and timbre; only the ending pitches differ.
function renderPhrase(notes) {
  const samples = new Int16Array(SAMPLE_RATE * 2);
  notes.forEach((midi, index) => {
    const offset = index * SAMPLE_RATE / 2;
    const hz = 440 * 2 ** ((midi - 69) / 12);
    const frames = SAMPLE_RATE / 2;
    for (let i = 0; i < frames; i++) {
      const t = i / SAMPLE_RATE;
      const p = 2 * Math.PI * hz * t;
      const envelope = Math.min(1, t / 0.018, (frames - 1 - i) / (SAMPLE_RATE * 0.12));
      const tone = Math.sin(p) + 0.23 * Math.exp(-4 * t) * Math.sin(2 * p)
        + 0.06 * Math.exp(-10 * t) * Math.sin(3 * p);
      samples[offset + i] = Math.round(32767 * 0.15 * envelope * Math.exp(-3 * t) * tone);
    }
  });
  return samples;
}

function createRecording(ending = null) {
  if (ending !== null && !Object.hasOwn(ENDINGS, ending)) throw new RangeError("Unknown ending");
  const opening = renderPhrase(OPENING);
  const frames = ending === null ? opening.length : opening.length * 3;
  const bytes = new Uint8Array(44 + frames * 2);
  const view = new DataView(bytes.buffer);
  const tag = (offset, value) => Array.from(value).forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)));
  tag(0, "RIFF"); view.setUint32(4, bytes.length - 8, true); tag(8, "WAVE");
  tag(12, "fmt "); view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, SAMPLE_RATE, true); view.setUint32(28, SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  tag(36, "data"); view.setUint32(40, frames * 2, true);
  const write = (part, frame) => part.forEach((sample, i) => view.setInt16(44 + (frame + i) * 2, sample, true));
  write(opening, 0);
  if (ending !== null) {
    write(renderPhrase(ENDINGS[ending]), opening.length);
    write(opening, opening.length * 2);
  }
  return bytes;
}

function endingOrder(random = Math.random) {
  return random() < 0.5 ? ["down", "up"] : ["up", "down"];
}

module.exports = { SAMPLE_RATE, OPENING, ENDINGS, CHOICES, pitchName, createRecording, endingOrder };
