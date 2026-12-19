// Hold two cards to the light. The B player comes in a half-beat late.
// Each card can now be marked ONLY by the sound made by the opposite one.
// A single sheet keeps the original, unshifted path.
const { beatFrames, theatre } = require("./theatre");
const { impress } = require("./paper");
const { beats } = require("./afterYou");

const { resonance } = require("./resonance");

function answer(mark, sheet, audio) {
  if (!mark || !sheet.notes.some(Boolean)) return null;
  let index = 9 - mark.source;
  while (!sheet.notes[index]) index = (index + 1) % sheet.notes.length;
  return { ...mark, index, balance: -mark.balance, echo: resonance(audio) };
}

function finishBeat(chunk) {
  if (!chunk) return;
  for (const { sheet, mark } of chunk.ink) {
    if (mark) impress(sheet, mark);
  }
}

function performance(voices) {
  const hands = [theatre(voices), theatre(voices)];
  const lastPlayed = [-1, -1];
  const length = beatFrames / 2;
  let previous = null;
  return (beat, sheets, face, seat, together) => {
    const sheet = sheets[face];
    function play(side) {
      // Don't reintroduce a stale fragment after a long absence.
      if (lastPlayed[side] !== -1 && lastPlayed[side] < beat - 1) hands[side] = theatre(voices);
      lastPlayed[side] = beat;
      return hands[side](beat, sheets[side], seat, false);
    }
    if (!together) {
      previous = null;
      const solo = play(face);
      return { audio: solo.audio, sheet, mark: solo.mark, ink: [{ sheet, mark: solo.mark }] };
    }

    const a = play(0), b = play(1);
    const audio = [new Float32Array(beatFrames), new Float32Array(beatFrames)];
    for (let j = 0; j < beatFrames; j++) {
      const delay = j < length ? previous : b.audio;
      const k = j < length ? j + length : j - length;
      const fade = beat === beats - 1 ? 1 - j / (beatFrames - 1) : 1;
      const behindL = delay ? delay[1][k] : 0, behindR = delay ? delay[0][k] : 0;
      audio[0][j] = Math.tanh(a.audio[0][j] * 1.01 + behindL * 0.57) * 0.88 * fade;
      audio[1][j] = Math.tanh(a.audio[1][j] * 0.57 + behindR * 1.01) * 0.88 * fade;
    }
    previous = b.audio;
    return {
      audio, sheet, mark: face === 0 ? a.mark : b.mark,
      ink: [{ sheet: sheets[0], mark: answer(b.mark, sheets[0], b.audio) },
        { sheet: sheets[1], mark: answer(a.mark, sheets[1], a.audio) }],
    };
  };
}

module.exports = { performance, finishBeat };
