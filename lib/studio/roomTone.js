// A quiet, original filtered-air loop. Generate only after the visitor opts
// in; no microphone, file, network connection, or random playback starts.
function fillRoomTone(samples, sampleRate) {
  let state = 174839;
  let slow = 0;
  const k = 1 - Math.exp(-2 * Math.PI * 170 / sampleRate);
  for (let i = -2048; i < samples.length; i += 1) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const white = 2 * (state / 0x100000000) - 1;
    slow += k * (white - slow);
    if (i >= 0) samples[i] = slow * 0.6;
  }
  // Blend the seam without increasing the signal level. The room does not
  // need exact waveform reconstruction; it needs a sound with no loop click.
  const width = Math.min(Math.floor(samples.length / 8), Math.floor(sampleRate * 0.05));
  const start = samples[0] || 0;
  for (let i = 0; i < width; i += 1) {
    const t = (i + 1) / width;
    const tail = samples.length - width + i;
    samples[tail] = samples[tail] * (1 - t) + start * t;
  }
  return samples;
}

module.exports = { fillRoomTone };
