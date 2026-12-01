const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const goetia = require('../data/goetia/spirits.json');
const liberFlorum = require('../data/liberFlorum/structure.json');

const { spirits, ranks } = goetia;
const rankById = new Map(ranks.map((rank) => [rank.id, rank]));

test('the Goetia data is pinned to one scan', () => {
  assert.equal(goetia.schema, 'vanta-goetia/v1');
  assert.equal(goetia.source.scan, 'https://archive.org/details/lesserkeyofsolom00dela');
  assert.equal(goetia.source.pdfSha256, '511dd4799d0fcf97198d3f801d35203461abab42d1d1d7251b62bd53ae33873f');
  // Receipts on /seventy-two link into this exact file with #page=N.
  assert.equal(goetia.source.pdf, 'https://archive.org/download/lesserkeyofsolom00dela/lesserkeyofsolom00dela.pdf');
});

test('seventy-two spirits, numbered in order, with distinct names', () => {
  assert.equal(spirits.length, 72);
  assert.deepEqual(spirits.map((s) => s.n), Array.from({ length: 72 }, (_, i) => i + 1));
  assert.equal(new Set(spirits.map((s) => s.name)).size, 72);
});

test('rank membership matches the classified list on book pp. 47-48', () => {
  const counts = Object.fromEntries(ranks.map((rank) => [rank.id, 0]));
  for (const spirit of spirits) {
    assert.ok(spirit.ranks.length >= 1 && spirit.ranks.length <= 2, spirit.name);
    for (const id of spirit.ranks) counts[id] += 1;
  }
  assert.deepEqual(counts, { king: 9, duke: 23, prince: 7, marquis: 15, president: 14, earl: 10, knight: 1 });
  const twoRanks = spirits.filter((s) => s.ranks.length === 2).map((s) => s.n);
  assert.deepEqual(twoRanks, [17, 21, 25, 27, 33, 45, 61]);
});

test('planets and metals follow from rank, as the table on book p. 46 gives them', () => {
  assert.deepEqual(rankById.get('king').planets, ['sun']);
  assert.deepEqual(rankById.get('earl').metals, ['copper', 'silver']);
  assert.deepEqual(rankById.get('knight').metals, ['lead']);
  for (const spirit of spirits) {
    const planets = [...new Set(spirit.ranks.flatMap((id) => rankById.get(id).planets))];
    const metals = [...new Set(spirit.ranks.flatMap((id) => rankById.get(id).metals))];
    assert.deepEqual(spirit.planets, planets, spirit.name);
    assert.deepEqual(spirit.metals, metals, spirit.name);
  }
});

test('legion counts are whole numbers, with the book\'s own anchors', () => {
  for (const spirit of spirits) assert.ok(Number.isInteger(spirit.legions) && spirit.legions > 0, spirit.name);
  const legions = Object.fromEntries(spirits.map((s) => [s.name, s.legions]));
  assert.equal(legions.Bael, 66);
  assert.equal(legions.Paimon, 200);
  assert.equal(legions.Bifrons, 6);
  assert.equal(legions.Ose, 30);
  assert.equal(legions.Belial, 50);
  // Paimon's 25 attendant Legions are a note, not part of his count.
  assert.equal(spirits.reduce((sum, s) => sum + s.legions, 0), 2645);
});

test('eighty seal figures: one or two per spirit, each figure once, each file present', () => {
  const figures = spirits.flatMap((s) => s.seals.map((seal) => seal.figure));
  assert.deepEqual([...figures].sort((a, b) => a - b), Array.from({ length: 80 }, (_, i) => i + 1));
  const twoSeals = spirits.filter((s) => s.seals.length === 2).map((s) => s.name);
  assert.deepEqual(twoSeals, ['Paimon', 'Beleth', 'Lerajé', 'Bathim', 'Buné', 'Vepar', 'Vual', 'Seere']);
  for (const seal of spirits.flatMap((s) => s.seals)) {
    assert.ok([8, 9, 10, 11].includes(seal.pdfPage));
    for (const file of [seal.src, seal.thumb]) {
      assert.ok(fs.statSync(path.join(__dirname, '..', 'public', file)).size > 0, file);
    }
  }
});

test('every page reference points inside the Goetia catalogue', () => {
  for (const spirit of spirits) {
    assert.ok(spirit.pdfPage >= 34 && spirit.pdfPage <= 57, spirit.name);
    assert.equal(spirit.bookPage, spirit.pdfPage - 12);
  }
});

test('the Liber florum record holds facts and page references only', () => {
  assert.equal(liberFlorum.schema, 'vanta-liber-florum/v1');
  assert.match(liberFlorum.source.rights, /reproduces none of its Latin text/);
  const prayers = liberFlorum.parts.find((part) => part.id === 'prayers');
  assert.deepEqual(prayers.sections.map((s) => s.count ?? null), [7, 30, null]);
  const pages = liberFlorum.parts.map((part) => part.editionPage);
  assert.deepEqual(pages, [...pages].sort((a, b) => a - b));
  assert.ok(liberFlorum.notYetRecorded.length > 0);
});
