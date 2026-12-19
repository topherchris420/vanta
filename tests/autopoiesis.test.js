const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const { foldAt, centres, turn, readPaper } = require("../lib/autopoiesis/folds");
const { makeEdition, impress, inlay } = require("../lib/autopoiesis/paper");
const { pitch, readBeat, beats } = require("../lib/autopoiesis/afterYou");
const { perspective, flatten } = require("../lib/autopoiesis/photo");
const { rays, theatre, beatFrames } = require("../lib/autopoiesis/theatre");
const { boards } = require("../lib/autopoiesis/space");
const { resonance, palette } = require("../lib/autopoiesis/resonance");
const { performance: perform, finishBeat } = require("../lib/autopoiesis/pair");
const { unpack, wav, RATE } = require("../lib/autopoiesis/reels");
const { instrument, bar } = require("../lib/autopoiesis/consonants");
const strips = require("../lib/autopoiesis/strips.json");

function picture(blank = false, width = 600) {
  const data = new Uint8ClampedArray(4 * width * width);
  data.fill(255);
  if (!blank) {
    for (let k = 0; k < data.length; k += 4) {
      const y = Math.floor(k / (4 * width)), x = (k / 4) % width;
      data[k] = (y * 3) % 195 + 60;
      data[k + 1] = Math.floor(210 * y / width);
      data[k + 2] = Math.floor(255 * x / width);
    }
  }
  return { width, height: width, data };
}

const bytes = (n) => fs.readFileSync(path.resolve(__dirname, "../public/autopoiesis", n + ".wav"));
const voices = ["Mouth", "Petiole"].flatMap((name) => unpack(bytes(name), name));
const energy = (s) => s.reduce((n, x) => n + x * x, 0);

test("Each cut lands on the opposite number when turned, including its interior", () => {
  centres.forEach((point, i) => {
    assert.equal(foldAt(...point), i);
    assert.equal(foldAt(...turn(point)), 9 - i);
  });
  assert.equal(foldAt(0, 0), -1);
  for (let y = 226.75; y < 800; y += 13) {
    for (let x = 120.25; x < 900; x += 9) {
      const i = foldAt(x, y);
      assert.equal(foldAt(...turn([x, y])), i < 0 ? -1 : 9 - i);
    }
  }
});

test("Giving a piece conserves its pitch, reverses five accents and is exactly reversible", () => {
  const original = picture();
  const fresh = original.data.slice();
  const { sheets: [a, b], pass } = makeEdition(original);
  const blind = b.image.data.slice();
  assert.ok(b.notes.every((n) => n === null));
  for (let i = 0; i < 10; i++) {
    const n = a.notes[i];
    pass(i);
    assert.equal(a.notes[i], null);
    const received = b.notes[9 - i];
    assert.equal(pitch(received), pitch(n));
    assert.deepEqual(received.contour, n.contour.slice().reverse());
    assert.deepEqual(readPaper(b.image), b.notes);
  }
  for (let i = 0; i < 10; i++) pass(i, 1);
  assert.ok(Buffer.from(a.image.data).equals(Buffer.from(fresh)));
  assert.ok(Buffer.from(b.image.data).equals(Buffer.from(blind)));
  assert.ok(Buffer.from(original.data).equals(Buffer.from(fresh)), "the input stays unaltered");
});

test("A new photograph can take the second seat without replacing the first", () => {
  const { sheets: [a, b], pass, receive } = makeEdition(picture());
  pass(6);
  const saved = a.image.data.slice();
  const answer = makeEdition(picture(true));
  answer.rub(1, 0, "leaf");
  receive(answer.sheets[0].image);
  assert.ok(Buffer.from(a.image.data).equals(Buffer.from(saved)));
  assert.deepEqual(b.notes, answer.sheets[0].notes);
  pass(1, 1);
  assert.deepEqual(a.notes, readPaper(a.image));
  assert.deepEqual(b.notes, readPaper(b.image));
  assert.throws(() => receive(picture(true, 200)), /square/);
});

test("A white sheet is silent. Rubbing only one fold sounds only that player's material", () => {
  const { sheets, rub, pass } = makeEdition(picture(true));
  for (let i = 0; i < beats; i++) assert.deepEqual(readBeat(i, sheets[0].notes), []);
  const dry = theatre(voices)(0, sheets[0]);
  assert.equal(energy(dry.audio[0]) + energy(dry.audio[1]), 0);
  assert.equal(dry.mark, null);
  rub(3, 0, "vermilion");
  assert.equal(sheets[0].notes.filter(Boolean).length, 1);
  const events = Array.from({ length: beats }, (_, i) => readBeat(i, sheets[0].notes)).flat();
  assert.ok(events.length > 10);
  assert.ok(events.every(({ index }) => index === 3));
  pass(3);
  assert.equal(sheets[0].notes.filter(Boolean).length, 0);
  assert.equal(sheets[1].notes.filter(Boolean).length, 1);
});

test("Projective correction preserves all four corners and an unskewed score", () => {
  const frame = [[0.12, 0.14], [0.86, 0.04], [0.91, 0.83], [0.17, 0.95]];
  const unit = [[0, 0], [1, 0], [1, 1], [0, 1]];
  const map = perspective(frame);
  unit.forEach(([x, y], i) => {
    const corner = map(x, y, []);
    assert.ok(Math.hypot(corner[0] - frame[i][0], corner[1] - frame[i][1]) < 1e-10);
  });
  assert.throws(() => perspective([frame[0], frame[3], frame[1], frame[2]]), /clockwise/);
  assert.throws(() => perspective(frame.slice(0, 3)), /four corners/);
  const image = picture(false, 200);
  const squared = flatten(image, unit, image.width, false);
  assert.ok(Buffer.from(image.data).equals(Buffer.from(squared.data)));
});

test("Light on the photograph can sound like ink. A paper reference restores the rests", () => {
  const page = picture(true, 200);
  const frame = [[0, 0], [1, 0], [1, 1], [0, 1]];
  for (let i = 0; i < page.data.length; i += 4) page.data.set([198, 181, 158], i);
  assert.ok(readPaper(page).some(Boolean));
  assert.ok(readPaper(flatten(page, frame, 200, true)).every((n) => n === null));
});

test("Both reels are exact-rate mono PCM and every cell is audible and finite", () => {
  assert.equal(voices.length, 18);
  for (const cell of voices) assert.ok(Number.isFinite(energy(cell)) && energy(cell) > 1);
  assert.throws(() => unpack(bytes("Mouth").subarray(1), "Mouth"), /reel format/);
  const header = wav(RATE);
  assert.equal(header.byteLength, 44 + 4 * RATE);
  const earlier = instrument(voices, strips)(0);
  assert.equal(earlier.audio[0].length, bar);
  assert.deepEqual(earlier.events.filter(([v]) => v === 0).slice(0, 5).map((e) => e[2]), [55, 60, 64, 58, 53]);
});

test("Removing a fold moves its sounding board. Walking alters direct sound and reflections", () => {
  const { sheets, pass } = makeEdition(picture());
  const intact = boards(sheets[0].notes);
  const [a, reflection] = rays({ index: 2 }, -0.6, intact);
  const [b] = rays({ index: 2 }, 1, intact);
  assert.notEqual(a.skew, b.skew);
  assert.ok(a.right > a.left && b.right < b.left);
  pass(2);
  const partial = boards(sheets[0].notes);
  assert.ok(partial[0] < intact[0]);
  assert.equal(partial[1], intact[1]);
  assert.ok(rays({ index: 2 }, -0.6, partial)[1].offset > reflection.offset);
});

test("The feedback path really reads rendered samples and visibly changes future notes", () => {
  const a = makeEdition(picture()).sheets[0];
  const before = a.notes.slice();
  const render = theatre(voices);
  const out = render(0, a, 0, false);
  assert.deepEqual(a.notes, before);
  assert.ok(out.mark.weight > 0 && out.mark.edge > 0);
  impress(a, out.mark);
  assert.notDeepEqual(a.notes, before);
  assert.deepEqual(readPaper(a.image), a.notes);
  assert.ok(Array.from({ length: 15 }, (_, i) => i + 1).some((beat) =>
    JSON.stringify(readBeat(beat, a.notes)) !== JSON.stringify(readBeat(beat, before))));
  const quiet = voices.map((v) => new Float32Array(v.length));
  assert.equal(theatre(quiet)(0, a).mark, null, "same scheduled notes but silent samples carry no ink");
});

test("The receiving paper distinguishes a ringing G from a B-flat across octaves", () => {
  const sine = (hz) => Float32Array.from({ length: beatFrames }, (_, t) => Math.sin(2 * Math.PI * t * hz / RATE));
  for (const [frequency, key] of [[196, 7], [392, 7], [466.16, 10]]) {
    const channel = sine(frequency);
    assert.equal(resonance([channel, channel]).key, key);
  }
  assert.equal(resonance([sine(0), sine(0)]), null);
});

test("In a duet identical B cards diverge only after receiving different sounds from A", () => {
  function duet(colour) {
    const { sheets, rub } = makeEdition(picture(true));
    rub(0, 0, colour);
    rub(6, 1, "leaf");
    const step = perform(voices);
    const run = step(0, sheets, 0, 0, true);
    assert.ok(run.audio[0].every((x) => Number.isFinite(x) && Math.abs(x) <= 0.881));
    assert.equal(run.audio[1].length, beatFrames);
    return { sheets, run, step };
  }
  const one = duet("vermilion"), two = duet("cobalt");
  const first = one.sheets[1], second = two.sheets[1];
  assert.deepEqual(first.notes, second.notes);
  finishBeat(one.run);
  finishBeat(two.run);
  assert.ok(!Buffer.from(first.image.data).equals(Buffer.from(second.image.data)));
  // Changes in the strokes can stay below the optical threshold for one beat.
  // Give the two sides a whole five-beat sentence before comparing readings.
  for (let beat = 1; beat < 5; beat++) {
    finishBeat(one.step(beat, one.sheets, 0, 0, true));
    finishBeat(two.step(beat, two.sheets, 0, 0, true));
  }
  assert.notDeepEqual(first.notes, second.notes);
  assert.notDeepEqual(readBeat(5, first.notes), readBeat(5, second.notes));
});

test("A borrowed gap removes only attacks in its own quarter-second, leaving the sustained voice", () => {
  const plain = instrument(voices, strips)(0);
  const noHoles = instrument(voices, strips, Array(10).fill(false))(0);
  assert.deepEqual(plain.events, noHoles.events);
  assert.deepEqual(plain.audio, noHoles.audio);
  const gaps = Array(10).fill(false);
  gaps[0] = true;
  const cut = instrument(voices, strips, gaps)(0);
  assert.equal(cut.withheld.length, 1);
  assert.deepEqual(cut.withheld[0], { time: 0, index: 0, rib: 0, key: 7, level: 0.325 });
  assert.equal(cut.events.length, plain.events.length - 1);
  assert.ok(cut.events.some(([id, t]) => id === 0 && t === 0));
  assert.ok(!cut.events.some(([id, t]) => id === 1 && t === 0));
  assert.notDeepEqual(cut.audio[0], plain.audio[0]);
});

test("Only the waiting gaps that caught a strike get a piece of VIII. The second print survives intact", () => {
  const { sheets: [a, b], pass } = makeEdition(picture());
  pass(0);
  pass(9);
  const savedB = b.image.data.slice(), before = a.image.data.slice();
  const beforeNotes = a.notes.slice();
  const cut = instrument(voices, strips, a.notes.map((v) => !v))(0);
  assert.deepEqual(inlay(a, picture(true), [], palette), []);
  assert.deepEqual(a.image.data, before);
  const newFolds = inlay(a, picture(true), cut.withheld, palette);
  assert.deepEqual(newFolds, [0]);
  assert.equal(a.notes[9], null);
  assert.deepEqual(a.notes.slice(1), beforeNotes.slice(1));
  assert.deepEqual(a.notes, readPaper(a.image));
  assert.notDeepEqual(readBeat(0, a.notes), readBeat(0, beforeNotes));
  assert.deepEqual(b.image.data, savedB);
  const returned = a.image.data.slice();
  assert.deepEqual(inlay(a, picture(), cut.withheld, palette), []);
  assert.deepEqual(a.image.data, returned);
});
