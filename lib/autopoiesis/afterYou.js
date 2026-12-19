// AFTER YOU. One passage is five quarter notes. Twenty-four passages at
// 100 bpm. All onsets belong to one of the ten cuts, including the drums.
// Read from the folded image at the instant each beat is prepared.
const names = [
  "A hand opens", "Walking against the light", "The missing step",
  "Inside the reed", "Who said that?", "The return crossing", "After you",
];
const section = (p) => p < 4 ? 0 : p < 8 ? 1 : p < 10 ? 2 : p < 14 ? 3 : p < 17 ? 4 : p < 21 ? 5 : 6;
const hues = ["Red", "Ochre", "Citron", "Pear", "Leaf", "Jade", "Turquoise",
  "Azure", "Cobalt", "Violet", "Berry", "Rose", "Charcoal"];
const tones = [67, 63, 58, 68, 60, 61, 65, 72, 70, 68, 62, 60, 55];
const pitch = (mark) => mark.hue === 1 && mark.pressure < 0.69 ? 56 : tones[mark.hue];
const noteName = (n) => ["C", "D♭", "D", "E♭", "E", "F", "G♭", "G", "A♭", "A", "B♭", "B"][n % 12]
  + (Math.floor(n / 12) - 1);

const lip = 0, tooth = 1, throat = 2, fall = 3, pluck = 4, snarl = 5;
const floor = 6, heel = 7, slap = 8, sand = 9, breath = 10, pin = 11;
const stem = 12, wood = 13, reed = 14, fibre = 15, relay = 16, underpass = 17;
const tempo = 0.6;
const beats = 120;
const loud = [1, 0.67, 0.94, 0.76, 0.83, 0.92, 0.71, 0.84, 0.59, 0.74];
const roots = [
  39, 32, 36, 34, 39, 32, 36, 34, 31, 32, 36, 32,
  37, 34, 36, 32, 34, 39, 32, 36, 34, 32, 39, 39,
];

function writePassage(p) {
  const score = [];
  // Positions in sixteenths. Durations in seconds. A separate fixed pitch is
  // used for the drummer's tuning and the bass player's harmonic changes.
  function put(index, step, voice, shift, gain, duration, fixed, reverse = false) {
    if (step < 0 || step >= 20) throw new RangeError("Onset outside its passage");
    score.push({ index, step, voice, shift, gain, duration, fixed, reverse });
  }

  function walk(level, back) {
    const bass = roots[p];
    const heels = back ? [0, 2.67, 6, 9.59, 11, 14.51, 16] : [0, 3, 6.58, 8, 11.03, 14, 16.5];
    heels.forEach((q, i) => {
      const index = back ? 9 - i : i;
      put(index, q, heel, 0, level * [0.75, 0.45, 0.56, 0.68, 0.38, 0.61, 0.42][i], 0.43, 47 + (i % 2));
      if (i !== 2 && i !== 4) {
        put(index, q + 0.036, i % 3 ? floor : underpass, 0, level * (i === 0 ? 0.5 : 0.42),
          [0.386, 0.38, 0, 0.78, 0, 0.32, 0.398][i], bass + [0, 12, 0, 0, 0, 7, p % 2 ? 0 : -2][i]);
      }
    });
    (back ? [4.06, 12.02, 18.09] : [4.08, 12.066, 17.1]).forEach((q, i) => {
      const index = [2, 7, 9][i];
      put(index, q - 0.06, pin, 0, level * 0.22, 0.095, 37 + i);
      put(index, q, slap, 0, level * (i === 2 ? 0.32 : 0.51), 0.22, 44 + 1.7 * i);
      put(index, q + 0.088, fibre, 0, level * 0.18, i === 1 ? 0.19 : 0.049, 57);
    });
    [1.03, 2, 3.1, 4.95, 5.53, 6.03, 7.07, 8.94, 10, 11.11, 12.98, 14.04, 15, 16.13, 18, 19.02].forEach((q, i) => {
      if (i > 12 && !back) return;
      put((i * 3 + 2) % 10, q, sand, 0, level * [0.062, 0.18, 0.07, 0.129, 0.065][i % 5],
        i % 3 ? 0.081 : 0.033, [44, 48, 42, 41, 45][i % 5]);
    });
  }

  if (p < 4) {
    // The opening hand is B-flat, E-flat, G, D-flat, A-flat on the first print.
    const curve = [
      [0, 2.79, 4.06, 6.46, 8, 11.02, 12.66, 13.48, 16, 17.6],
      [0, 2.81, 4.03, 6.47, 8, 10.52, 11.74, 13.51, 15.01, 16.57],
      [0, 1.06, 3, 5.52, 6.01, 8.05, 10.98, 13.03, 14.45, 17],
      [0, 0.77, 1.48, 2.09, 4, 7.05, 9.9, 11.54, 13.1, 16],
    ][p];
    curve.forEach((q, i) => {
      const index = p === 2 ? 9 - i : i;
      const voice = p === 0 ? (i < 5 ? stem : wood)
        : p === 1 ? (i < 5 ? wood : stem) : p === 2 ? pluck : (i % 2 ? stem : wood);
      put(index, q, voice, p === 2 && i < 5 ? -12 : 0, loud[i] * (voice === wood ? 0.56 : 0.421),
        i % 5 === 4 ? 0.48 : i % 5 === 1 ? 0.155 : 0.29);
      if (p === 1 && i < 5) put(index, q + 0.84, lip, -12, 0.21, 0.32);
      if (p >= 2 && i % 2 === 0) put(index, q + 0.14, tooth, -7, 0.24, 0.12);
    });
    if (!p) put(6, 18.41, breath, 0, 0.165, 0.24, 47, true);
    if (p === 1) put(0, 0.02, reed, -12, 0.205, 1.98);
    if (p === 2) {
      put(2, 0, underpass, 0, 0.32, 1.18, 36);
      put(9, 14.51, fibre, 0, 0.19, 0.47, 40);
    }
    if (p === 3) {
      put(4, 0, heel, 0, 0.55, 0.49, 45);
      put(8, 6.09, slap, 0, 0.334, 0.28, 39);
      put(8, 8.11, snarl, 0, 0.29, 0.74, 34);
      [15.04, 16.53, 17.15, 18.03, 18.47, 19.08, 19.54].forEach((q, i) =>
        put(i, q, i % 3 ? wood : pin, 0, 0.13 + i * 0.037, 0.11, 50 + i * 2.4));
    }
  }

  if ((p >= 4 && p < 8) || (p >= 17 && p < 21)) {
    const back = p >= 17;
    walk(back ? 0.91 : 0.82, back);
    const curve = back
      ? [0, 1.53, 2.07, 3, 5.66, 6.47, 8.01, 9.05, 10.54, 12.02, 14, 15.07, 16.55, 18.06, 19.08]
      : [0, 1.07, 2.77, 4, 5.04, 6.52, 8, 9.11, 10.56, 11.05, 13.05, 14.11, 16, 16.68, 18.03];
    const order = [
      [0, 1, 2, 3, 4, 1, 5, 6, 7, 8, 9, 7, 1, 4, 0],
      [4, 0, 1, 2, 5, 3, 4, 0, 7, 9, 2, 5, 6, 5, 7],
      [1, 5, 6, 7, 5, 2, 1, 0, 4, 2, 3, 8, 2, 3, 9],
      [8, 7, 9, 2, 5, 7, 6, 5, 9, 4, 3, 2, 1, 4, 0],
    ][p - (back ? 17 : 4)];
    curve.forEach((q, i) => {
      if ((p === 5 && i >= 10 && i <= 13) || (p === 7 && i > 9) || (p === 20 && i > 6)) return;
      const index = back ? 9 - order[i] : order[i];
      const high = i % 5 === 3 && p !== 4;
      const shift = high ? 12 : (i % 5 === 2 && back ? -12 : 0);
      const voice = back ? [wood, pluck, lip, stem, stem][i % 5] : [stem, lip, stem, wood, stem][i % 5];
      put(index, q, voice, shift, (high ? 0.29 : 0.42) * loud[i % 10], i % 3 ? 0.132 : 0.224);
      if (i % 3 === 0) put(index, q + 0.045, pluck, -12, 0.244, 0.39);
      if (p === 6 || back) put(index, q + (i % 2 ? 0.34 : 0.741), tooth, -7, 0.151, 0.12);
    });
    if ([5, 7, 19].includes(p)) {
      put(6, 12.08, snarl, 0, 0.26, 0.76, roots[p] + 12);
      put(3, 15.57, fibre, 0, 0.19, 0.39, 43, true);
    }
    if (p === 18 || p === 19) {
      put(0, 0.3, reed, 0, 0.196, 1.69);
      put(6, 7.54, throat, -12, 0.18, 1.53);
    }
    if (p === 20) {
      [9, 9.5, 10, 11.33, 11.66, 12.1, 12.4, 13.48, 14, 14.52, 15.05].forEach((q, i) => {
        put(i % 10, q, i % 3 ? fall : snarl, 0, 0.38, i === 10 ? 0.33 : 0.055,
          [39, 51, 51, 54, 60, 51, 40, 43, 51, 49, 34][i], i % 2 === 0);
      });
    }
  }

  if (p === 8) {
    put(8, 0, heel, 0, 0.64, 0.57, 44);
    put(6, 0.03, underpass, 0, 0.47, 0.66, 31);
    [0, 1.03, 2.76, 4.04, 5.06].forEach((q, i) => put(i, q, wood, -12, loud[i] * 0.43, 0.21));
    put(1, 7.38, relay, -2, 0.215, 0.6);
    put(3, 13.94, pin, 0, 0.209, 0.12, 36);
  }
  if (p === 9) {
    put(8, 1.68, breath, 0, 0.267, 0.78, 42);
    put(0, 5.64, pluck, 0, 0.327, 0.49, undefined, true);
    put(2, 8.72, reed, -12, 0.232, 1.73);
    put(1, 13.06, fall, 0, 0.201, 1.5);
    put(6, 17.54, wood, 0, 0.26, 0.27);
  }

  if (p >= 10 && p < 14) {
    const voicings = [[1, 5, 6, 0], [4, 1, 0, 6], [3, 4, 7, 9], [0, 9, 6, 2]];
    const chord = voicings[p - 10];
    chord.forEach((index, i) => {
      put(index, [0, 0.18, 3.62, 7.2][i], i % 2 ? throat : reed,
        [-12, -12, 0, 0][i], [0.25, 0.214, 0.166, 0.179][i], [2.87, 2.12, 1.67, 1.46][i]);
    });
    [0, 2.71, 4.46, 6.03, 8, 10.88, 12.53, 14.67, 16.05, 18.1].forEach((q, i) => {
      if ((p === 10 && i < 3) || (p === 13 && i > 5)) return;
      const index = chord[[0, 2, 1, 3, 0, 1, 2, 3, 1, 2][i]];
      put(index, q, pluck, i === 7 ? 12 : 0, i % 2 ? 0.231 : 0.34, 0.73);
      if (i % 4 === 0) put(index, q + 0.34, wood, -12, 0.183, 0.41);
    });
    if (p !== 10) put(chord[0], 0.01, floor, 0, 0.271, 1.63, roots[p]);
    if (p === 13) put(7, 10.6, breath, 0, 0.24, 0.83, 42);
  }

  if (p >= 14 && p < 17) {
    // The exchange. An accelerating, almost spoken version of the opening.
    const curve = [0, 2.76, 4.03, 6.52, 8, 10.97, 12.64, 13.49, 16.02, 17.57];
    curve.forEach((q, i) => {
      const index = p === 15 ? i : 9 - i;
      const gate = p === 14 ? 0.278 : 0.111;
      put(index, q, i % 2 ? fall : throat, i % 3 ? 0 : -12, loud[i] * 0.44, gate, undefined, true);
      put(index, q + (p === 16 ? 0.31 : 0.613), p === 14 ? wood : tooth, 0, 0.234, 0.17);
      if (p === 16 && i > 4) put(index, q + 0.72, fibre, 0, 0.218, 0.048, 42 + i);
    });
    if (p > 14) {
      [0, 4.07, 7, 10.55, 13.57, 16].forEach((q, i) =>
        put(i, q, i % 2 ? slap : heel, 0, i % 2 ? 0.36 : 0.54, 0.33, 44));
      put(5, 0, underpass, 0, 0.39, 1.37, roots[p]);
    }
    if (p === 16) put(5, 15, snarl, 0, 0.276, 0.73, 34, true);
  }
  if (p >= 21) {
    const curve = [0, 2.79, 4.06, 6.46, 8, 11.02, 12.66, 13.48, 16, 17.6];
    curve.forEach((q, i) => {
      if ((p === 22 && i > 4) || (p === 23 && i > 2)) return;
      const index = p === 21 ? 9 - i : i;
      put(index, q + (p === 23 ? 0.81 : 0), p === 21 ? pluck : p === 22 ? stem : wood,
        p === 21 ? -12 : 0, 0.415 * loud[i], 0.381);
    });
    if (p === 21) put(7, 0.64, reed, -12, 0.23, 2.2);
    if (p === 22) {
      put(0, 5, throat, 0, 0.152, 1.37);
      put(6, 12.71, breath, 0, 0.17, 0.66, 44, true);
    }
    if (p === 23) {
      put(3, 8.13, relay, -12, 0.113, 0.17);
      put(4, 13.03, wood, -12, 0.21, 0.39);
    }
  }
  return score.sort((a, b) => a.step - b.step);
}

const phrases = Array.from({ length: beats / 5 }, (_, p) => writePassage(p));

function readBeat(beat, notes) {
  const p = Math.floor(beat / 5), offset = (beat % 5) * 4;
  const events = [];
  const available = notes.flatMap((m, i) => m ? [i] : []);
  const plan = phrases[p].filter((ev) => ev.step >= offset && ev.step < offset + 4);
  // On the receiving side a single scrap can be the whole orchestra.
  // Give a sparse print a close, immediate voice, preserving its long rests.
  if (available.length && available.length <= 3 && offset === 0 && p !== 8 && p !== 23) {
    const index = available[p % available.length];
    plan.push({ index, step: 0, voice: p % 2 ? pluck : stem, shift: 0, gain: 0.36, duration: 0.69 });
    if (p % 3 === 1) plan.push({ index, step: 2.67, voice: reed, shift: -12, gain: 0.22, duration: 1.43 });
  }
  for (const event of plan) {
    const { index, step, shift, voice, fixed, gain, duration, reverse } = event;
    const mark = notes[index];
    if (!mark) continue;
    const { pressure, lift, grain, contour } = mark;
    const start = tempo * (step - offset) / 4;
    const pitched = fixed === undefined;
    const bend = pitched ? (grain - 0.42) * 0.49 : (lift - 0.5) * 1.14;
    events.push({
      index, voice,
      at: Math.min(tempo - 0.001, start + (pitched ? (1 - lift) * 0.064 : 0)),
      pitch: (fixed ?? pitch(mark)) + shift + bend,
      level: gain * (0.557 + pressure * 0.69) * (available.length <= 3 ? 1.16 : 1),
      duration: duration * (0.476 + 0.78 * pressure),
      reverse: !!reverse, contour: pitched ? contour : null,
    });
  }
  // The five regions of a single fold get the entire beat to themselves.
  // A transferred scrap answers with the same inflections in reverse order.
  if (p === 15 || p === 16 || (p === 8 && offset === 16) || (p === 20 && offset === 16)) {
    const index = p === 8 ? 3 : p === 20 ? 6 : (p - 15) * 5 + beat % 5;
    const m = notes[index];
    if (m) {
      const mean = m.contour.reduce((a, b) => a + b, 0) / 5;
      m.contour.forEach((v, k) => {
        if (v < 0.12 || (v < mean && p !== 16)) return;
        events.push({
          index, voice: v > mean + 0.06 ? wood : p === 8 ? pin : lip,
          at: [0.015, 0.126, 0.241, 0.375, 0.47][k],
          pitch: pitch(m) + (v > mean + 0.1 ? 12 : v < mean - 0.07 ? -5 : 0),
          level: 0.078 + 0.189 * v, duration: 0.039 + 0.062 * v,
          reverse: v < mean,
        });
      });
    }
  }
  return events.sort((a, b) => a.at - b.at);
}

module.exports = { names, section, noteName, hues, pitch, tempo, beats, readBeat };
