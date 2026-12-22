const assert = require("node:assert/strict");
const test = require("node:test");
const { channels } = require("../data/practice");
const { createChordGeometry, figurePath, harmonicsOf, measureInk, measureRun, spellInWidths } =
  require("../lib/chordGeometry");

const geometry = createChordGeometry(channels);

test("the five notes stand at 3 : 4 : 5 : 6 : 8", () => {
  assert.deepEqual(geometry.strings.map(({ id, harmonic }) => [id, harmonic]), [
    ["writing", 4], ["instruments", 5], ["worlds", 6], ["art", 8], ["music", 3],
  ]);
  assert.equal(geometry.ratio, "3 : 4 : 5 : 6 : 8");
});

test("a string is as long as one over its frequency, and its title as wide", () => {
  assert.deepEqual(geometry.strings.map(({ length }) => length), [3 / 4, 3 / 5, 1 / 2, 3 / 8, 1]);
  assert.deepEqual(geometry.strings.map(({ width }) => width), [150, 120, 100, 75, 200]);
});

test("notes that share no low fundamental are refused rather than rounded", () => {
  assert.throws(() => harmonicsOf([196, 211.7, 329.63]), /no low fundamental/);
  assert.throws(() => harmonicsOf([]), /positive frequencies/);
  assert.throws(() => harmonicsOf([0, 196]), /positive frequencies/);
});

test("a retuned channel moves the whole page with it", () => {
  const octave = createChordGeometry([{ id: "low", frequency: 100 }, { id: "high", frequency: 200 }]);
  assert.deepEqual(octave.strings.map(({ harmonic, length, width }) => [harmonic, length, width]), [[1, 1, 200], [2, 0.5, 100]]);
});

test("the ink of a title is its run without the space at either end", () => {
  const { start, ink } = measureInk("Music", 200);
  assert.ok(start > 0 && ink < measureRun("Music", 200) - start);
  assert.throws(() => measureRun("Music", 133), /not measured at width 133/);
});

test("notes in five widths and chord in unison take the same room per letter", () => {
  assert.equal(geometry.unison, 129);
  const spelled = spellInWidths("notes", geometry).reduce((sum, { letter, width }) => sum + measureRun(letter, width), 0);
  assert.ok(Math.abs(spelled / measureRun("notes", geometry.unison) - 1) < 0.01);
  assert.throws(() => spellInWidths("note", geometry), /one letter for every note/);
});

test("a figure closes on itself and stays inside its frame", () => {
  const path = figurePath([3, 4, 5]);
  assert.match(path, /^M[\d. ]+(L[\d. ]+)+Z$/);
  const values = path.match(/\d+\.\d+/g).map(Number);
  assert.ok(Math.min(...values) >= 0 && Math.max(...values) <= 100);
  assert.notEqual(path, figurePath([5, 6]));
});
