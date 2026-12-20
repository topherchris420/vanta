// Exact-rate PCM keeps native audio hardware and decodeAudioData resampling
// out of the measurement loop. All three studies use the same 48 kHz frames.
const RATE = 48000;
const lengths = {
  Mouth: [1.49, 0.18, 2.49, 2.49, 2.05, 1.92, 1.87, 0.63, 0.21, 0.21, 0.72, 0.15],
  Petiole: [1.21, 0.62, 2.33, 0.43, 0.67, 1.68],
  Rosin: [2.32, 1.93, 2.25, 2.15, 0.59, 0.24, 1.19, 0.27, 0.23, 0.75],
};

function unpack(bytes, name) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const frames = lengths[name].map((t) => Math.round(t * RATE));
  const total = frames.reduce((x, n) => x + 2 * n, 44);
  if (total !== bytes.length || view.getUint32(0) !== 0x52494646 ||
      view.getUint32(36) !== 0x64617461 || view.getUint32(24, true) !== RATE ||
      view.getUint16(20, true) !== 1 || view.getUint16(22, true) !== 1 ||
      view.getUint16(34, true) !== 16) throw new Error("Unexpected reel format");
  let cursor = 44;
  return frames.map((length) => {
    const cell = new Float32Array(length);
    for (let i = 0; i < length; i++, cursor += 2) cell[i] = view.getInt16(cursor, true) / 32768;
    return cell;
  });
}

function wav(samples, channels = 2) {
  const bytes = new Uint8Array(44 + channels * samples * 2);
  const view = new DataView(bytes.buffer);
  for (const [i, name] of [[0, "RIFF"], [8, "WAVEfmt "], [36, "data"]]) {
    for (let j = 0; j < name.length; j++) bytes[i + j] = name.charCodeAt(j);
  }
  view.setUint32(4, bytes.length - 8, true);
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, RATE, true);
  view.setUint32(28, RATE * 2 * channels, true);
  view.setUint16(32, 2 * channels, true);
  view.setUint16(34, 16, true);
  view.setUint32(40, bytes.length - 44, true);
  return bytes;
}

module.exports = { RATE, lengths, unpack, wav };
