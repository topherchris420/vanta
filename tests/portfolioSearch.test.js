const assert = require("node:assert/strict");
const test = require("node:test");
const { buildDirectory, searchDirectory } = require("../lib/portfolioSearch");
const practice = require("../data/practice");
const { experiments } = require("../data/experiments");

const directory = buildDirectory(practice, experiments);
const search = query => searchDirectory(directory, query).map(entry => entry.href);

test("Explore links once to each work, open experiment and public companion", () => {
  const expected = [
    ...practice.works.map(work => "#work-" + work.id),
    ...experiments.map(item => item.href),
    "/returning-note",
  ];
  assert.deepEqual(search("  ").sort(), expected.sort());
  for (const entry of directory) {
    assert.equal(search(entry.title)[0], entry.href);
  }
});

test("Explore ranks titles first and accepts acronyms, mixed case and multiple terms", () => {
  assert.equal(search("R.A.I.N.")[0], "#work-rain");
  assert.equal(search("rain")[0], "#work-rain");
  assert.equal(search("DrR")[0], "#work-drr");
  assert.deepEqual(search("music   indigo"), ["#work-green-machine"]);
  assert.deepEqual(search("note returning"), ["/returning-note"]);
  assert.deepEqual(search("我"), []);
  assert.deepEqual(search("not-found-58269"), []);
});

test("scopes preserve search ranking and include companions with the playable pieces", () => {
  const work = searchDirectory(directory, "", "work");
  const playable = searchDirectory(directory, "", "experiments");
  assert.equal(work.length, practice.works.length);
  assert.equal(playable.length + work.length, directory.length);
  assert.deepEqual(searchDirectory(directory, "note returning", "work"), []);
  assert.equal(searchDirectory(directory, "note returning", "experiments")[0].href, "/returning-note");
  assert.equal(searchDirectory(directory, "D.R.R.", "work")[0].href, "#work-drr");
  assert.equal(searchDirectory(directory, "note returning", "all").length, 1);
  assert.ok(directory.every(entry => entry.summary.trim()));
  assert.ok(playable.every(entry => entry.href.startsWith("/")));
  assert.ok(work.every(entry => entry.href.startsWith("#work-")));
});
