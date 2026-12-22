const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { MESSAGES, PLAIN, SOURCES, cannotDraw, chooseSource, nextSource } = require("../lib/studio/recording");

const hardware = { info: { isFallbackAdapter: false } };
const gpu = (adapter) => ({ requestAdapter: async () => adapter });

test("1912 only ever opens the boat deck: as it is, or in its plainer WebGL picture", () => {
  assert.deepEqual(
    SOURCES.map(({ src }) => src),
    ["/boat-deck", "/boat-deck.html", "/boat-deck?engine=webgl", "/boat-deck.html?engine=webgl"]
  );
  assert.equal(SOURCES[PLAIN].src, "/boat-deck?engine=webgl");
  assert.deepEqual([0, 1, 2, 3].map(nextSource), [1, 2, 3, 3]);
});

test("the messages: the game is up, home, left, or cannot draw", () => {
  assert.deepEqual(MESSAGES, {
    ready: "vanta:recording-ready",
    returned: "vanta:recording-returned",
    close: "vanta:close-recording",
    unsupported: "vanta:recording-unsupported",
  });
});

test("a hardware WebGPU adapter opens Obscura", async () => {
  let asked;
  const index = await chooseSource({
    requestAdapter: async (options) => {
      asked = options;
      return hardware;
    },
  });
  assert.equal(index, 0);
  assert.deepEqual(asked, { powerPreference: "high-performance" });
  // Browsers without GPUAdapterInfo say nothing of the kind.
  assert.equal(await chooseSource(gpu({})), 0);
});

test("without an adapter, or with a software one, the plainer picture opens", async () => {
  assert.equal(await chooseSource(undefined), PLAIN);
  assert.equal(await chooseSource(gpu(null)), PLAIN);
  assert.equal(await chooseSource({ requestAdapter: async () => Promise.reject(new Error("blocked")) }), PLAIN);
  assert.equal(await chooseSource({ requestAdapter: () => { throw new Error("blocked"); } }), PLAIN);
  assert.equal(await chooseSource(gpu({ info: { isFallbackAdapter: true } })), PLAIN);
  assert.equal(await chooseSource(gpu({ isFallbackAdapter: true })), PLAIN);
});

test("a graphics card busy with the studio's room is not taken for a missing one", async () => {
  assert.equal(await chooseSource({ requestAdapter: () => new Promise(() => {}) }, { timeout: 10 }), 0);
});

test("the deck asks for the plainer picture only when it stops before it starts", () => {
  assert.equal(cannotDraw({ phase: "error" }, false), true);
  assert.equal(cannotDraw({ phase: "error" }, true), false);
  // On "fallback" the deck goes on by itself, in WebGL.
  for (const phase of ["idle", "loading", "engine", "fallback", "ready"]) assert.equal(cannotDraw({ phase }, false), false);
});

test("a deck that cannot draw its plainer picture either is left to say so", () => {
  assert.match(read("components/studio/Desktop.js"), /event\.data === MESSAGES\.unsupported && source < PLAIN/);
});

const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");

test("the boat deck's static page carries the marker the desktop looks for", () => {
  const [, name] = SOURCES[0].marker.match(/^meta\[name="(.+)"\]$/);
  assert.ok(read("pages/boat-deck.js").includes(`<meta name="${name}" content="A Name in October" />`));
});

test("the boat deck answers the studio only from inside its frame", () => {
  const deck = read("components/titanic/BoatDeck.js");
  assert.match(deck, /const framed = \(\) => window\.parent !== window;/);
  assert.match(deck, /if \(framed\(\)\) window\.parent\.postMessage\(MESSAGES\[name\], window\.location\.origin\);/);
  assert.equal(deck.match(/postMessage\(/g).length, 1);
  assert.match(deck, /tellStudio\("ready"\)/);
  assert.match(deck, /kind === "run" && story\.phase === "return"\) tellStudio\("returned"\)/);
  assert.match(deck, /if \(cannotDraw\(next, started\)\) tellStudio\("unsupported"\)/);
});

test("inside the studio the way out is the game's own, on every screen", () => {
  const deck = read("components/titanic/BoatDeck.js");
  assert.match(deck, /\{framed\(\) \? \(\s*<button[^>]*onClick=\{\(\) => tellStudio\("close"\)\}>\s*Leave the game/);
  assert.match(deck, /\) : \(\s*links && \(\s*<a className=\{cx\(styles\.leave, low && styles\.low\)\} href="\/studio">/);
});

test("the way out keeps clear of the bars and stays on touch screens", () => {
  const deck = read("components/titanic/BoatDeck.js");
  const css = read("styles/BoatDeck.module.css");
  assert.match(deck, /const barred = crossingShown && \(phase === "brief" \|\| phase === "hymn"\);/);
  assert.match(deck, /cx\(styles\.leave, styles\.close, low && styles\.low, barred && styles\.barred\)/);
  assert.match(css, /\.close\.barred \{[^}]*left: 50%/);
  assert.match(css, /@media \(pointer: coarse\) \{\s*\.close\.low \{[^}]*display: block/);
});
