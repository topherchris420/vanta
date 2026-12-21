const test = require("node:test");
const assert = require("node:assert/strict");
const { GODOT, MESSAGES, SOURCES, cannotDraw, chooseSource, nextSource } = require("../lib/studio/recording");

const hardware = { info: { isFallbackAdapter: false } };
const gpu = (adapter) => ({ requestAdapter: async () => adapter });

test("the recording is tried in Obscura first, then in Godot, each with its plain file", () => {
  assert.deepEqual(
    SOURCES.map(({ edition, src }) => [edition, src]),
    [
      ["obscura", "/boat-deck"],
      ["obscura", "/boat-deck.html"],
      ["godot", "/studio/folio/game"],
      ["godot", "/studio/folio/game.html"],
    ]
  );
  assert.equal(SOURCES[GODOT].src, "/studio/folio/game");
  assert.deepEqual([0, 1, 2, 3].map(nextSource), [1, 2, 3, 3]);
});

test("the messages are the Godot shell's three and one for a browser that cannot draw", () => {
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

test("without a usable adapter the Godot edition opens", async () => {
  assert.equal(await chooseSource(undefined), GODOT);
  assert.equal(await chooseSource(gpu(null)), GODOT);
  assert.equal(await chooseSource({ requestAdapter: async () => Promise.reject(new Error("blocked")) }), GODOT);
  assert.equal(await chooseSource({ requestAdapter: () => { throw new Error("blocked"); } }), GODOT);
});

test("a software adapter opens the Godot edition", async () => {
  assert.equal(await chooseSource(gpu({ info: { isFallbackAdapter: true } })), GODOT);
  assert.equal(await chooseSource(gpu({ isFallbackAdapter: true })), GODOT);
});

test("an adapter request that never settles gives way to Godot", async () => {
  assert.equal(await chooseSource({ requestAdapter: () => new Promise(() => {}) }, { timeout: 10 }), GODOT);
});

test("the desktop is told when Obscura cannot draw, but not in the middle of play", () => {
  assert.equal(cannotDraw({ phase: "fallback" }, false), true);
  assert.equal(cannotDraw({ phase: "error" }, false), true);
  assert.equal(cannotDraw({ phase: "error" }, true), false);
  for (const phase of ["idle", "loading", "engine", "ready"]) assert.equal(cannotDraw({ phase }, false), false);
});
