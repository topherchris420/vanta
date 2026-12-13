// Offline study, adapted from Vanta #100. Keep the public renderer independent.
const Study = (() => {
  const version = "RN-1-review";
  const cells = ["DU", "UD", "DD", "UU"];
  const options = ["Lower", "Not sure", "Higher"];
  // Opening, down, up. P01 retains the complete original pitch set.
  const bank = [
    [[62,65,69], [65,64,62], [70,72,74]],
    [[70,67,63], [61,59,56], [65,67,70]],
    [[60,67,65], [64,62,60], [66,68,70]],
    [[69,62,66], [64,61,59], [68,71,73]],
    [[57,59,62], [60,59,55], [64,65,69]],
    [[74,72,68], [65,63,62], [71,73,74]],
    [[64,69,66], [65,62,61], [67,70,71]],
    [[67,63,65], [63,60,58], [67,70,72]],
    [[58,63,65], [62,61,58], [68,69,72]],
    [[72,68,66], [64,62,60], [68,70,72]],
    [[61,65,60], [59,57,55], [61,63,65]],
    [[71,66,69], [67,66,62], [71,72,76]],
  ];
  const rate = 24000;
  function phrase(notes) {
    const samples = new Int16Array(rate * 2);
    notes.forEach((midi, index) => {
      const offset = index * rate / 2;
      const hz = 440 * 2 ** ((midi - 69) / 12);
      const frames = rate / 2;
      for (let i = 0; i < frames; i++) {
        const t = i / rate;
        const p = 2 * Math.PI * hz * t;
        const envelope = Math.min(1, t / 0.018, (frames - 1 - i) / (rate * 0.12));
        const tone = Math.sin(p) + 0.23 * Math.exp(-4 * t) * Math.sin(2 * p)
          + 0.06 * Math.exp(-10 * t) * Math.sin(3 * p);
        samples[offset + i] = Math.round(32767 * 0.15 * envelope * Math.exp(-3 * t) * tone);
      }
    });
    return samples;
  }
  function clip(id, direction) {
    if (!Number.isInteger(id) || !bank[id - 1]) throw new RangeError("Phrase");
    const notes = bank[id - 1];
    const opening = phrase(notes[0]);
    if (direction === undefined) return opening;
    if (direction !== "U" && direction !== "D") throw new RangeError("Direction");
    const pcm = new Int16Array(3 * opening.length);
    pcm.set(opening);
    pcm.set(phrase(notes[direction === "D" ? 1 : 2]), opening.length);
    pcm.set(opening, 2 * opening.length);
    return pcm;
  }
  function draw(n) {
    const v = new Uint32Array(1);
    const limit = 2 ** 32 - (2 ** 32 % n);
    do { crypto.getRandomValues(v); } while (v[0] >= limit);
    return v[0] % n;
  }
  function shuffle(values, random) {
    const a = [...values];
    for (let i = a.length - 1; i > 0; --i) {
      const j = random(i + 1);
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  function schedule(random = draw) {
    const order = shuffle(bank.map((_, i) => i + 1), random);
    const types = Array.from({length: 3}, () => shuffle(cells, random)).flat();
    return order.map((phrase, i) => ({phrase, sequence: types[i], answers: []}));
  }
  // Neither a session token nor an export time is needed.
  function record(rows) {
    if (rows.length !== bank.length || !rows.every(r => r.answers.length === 3 &&
        r.answers.every(a => options.includes(a)))) throw new Error("Incomplete session");
    return {version, consent: true, modality: "audio", rows: rows.map(
      ({phrase, sequence, answers}) => ({phrase, sequence, answers: [...answers]})
    )};
  }
  return {version, cells, options, bank, rate, phrase, clip, schedule, record};
})();
if (typeof module !== "undefined") module.exports = Study;
