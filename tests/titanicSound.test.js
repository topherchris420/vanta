const test = require("node:test");
const assert = require("node:assert/strict");
const sound = require("../lib/titanic/sound.js");

const near = (actual, expected, tolerance = 1e-6) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} ≈ ${expected}`);

test("decibels become gains", () => {
  near(sound.gain(0), 1);
  near(sound.gain(-6), 0.501187, 1e-6);
  near(sound.gain(-20), 0.1);
});

test("the band is loud beside it and falls off with distance, to a floor", () => {
  assert.equal(sound.bandDb(0), -6);
  assert.equal(sound.bandDb(3), -6);
  near(sound.bandDb(30), -26);
  assert.equal(sound.bandDb(5000), -60);
});

test("the band pans toward the side it is on", () => {
  // Yaw 0 looks along -Z; the band straight ahead pans to the middle.
  near(sound.bandPan(0, [0, 0], [0, -10]), 0);
  assert.ok(sound.bandPan(0, [0, 0], [10, 0]) > 0.5, "band to starboard of the view pans right");
  assert.ok(sound.bandPan(0, [0, 0], [-10, 0]) < -0.5, "band to port of the view pans left");
  assert.ok(sound.bandPan(Math.PI / 2, [0, 0], [0, -10]) > 0.5, "turned to face -X, -Z is on the right");
  for (const to of [[10, 0], [-10, 0], [3, 4]]) assert.ok(Math.abs(sound.bandPan(0.3, [0, 0], to)) <= 0.6);
  assert.equal(sound.bandPan(0, [1, 1], [1, 1]), 0);
});

test("walking: the sea, the wind, the crowd, and the band's waltz by distance", () => {
  assert.deepEqual(sound.bedLevels("walk", { bandDistance: 3 }), { wind: -22, wash: -29, crowd: -28, waltz: -6 });
  assert.equal(sound.bedLevels("walk", { bandDistance: 30 }).waltz, sound.bandDb(30));
});

test("the letter and the quiet beat: the band stops, only the sea and wind", () => {
  assert.deepEqual(sound.bedLevels("letter", {}), { wind: -30, wash: -33 });
  assert.deepEqual(sound.bedLevels("quiet", {}), { wind: -30, wash: -33 });
});

test("the hymn: full, with the crowd thinning as it goes on", () => {
  assert.deepEqual(sound.bedLevels("hymn", { time: 0 }), { wind: -30, wash: -33, hymn: -2, crowd: -32 });
  near(sound.bedLevels("hymn", { time: 50 }).crowd, -50);
});

test("the end: the band plays on, heard by distance", () => {
  assert.deepEqual(sound.bedLevels("end", { bandDistance: 30 }), { wind: -29, wash: -32, crowd: -36, hymn: sound.bandDb(30) });
});

test("giving the letter sounds the paper and the signal once", () => {
  assert.deepEqual(sound.cues("letter"), [{ key: "paper", db: -6, rate: 1 }, { key: "signal", db: -14, rate: 0.89 }]);
  for (const phase of ["walk", "quiet", "hymn", "end"]) assert.deepEqual(sound.cues(phase), []);
});

test("levels move at 21 dB a second without overshooting", () => {
  near(sound.approach(-60, -20, 0.5), -49.5);
  near(sound.approach(-20, -60, 0.5), -30.5);
  assert.equal(sound.approach(-21, -20, 0.5), -20);
});

test("every sound the mix names is a file the deck serves", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  for (const key of sound.KEYS) {
    for (const ext of ["ogg", "m4a"]) {
      const file = path.join(__dirname, "..", "public", "titanic", "sound", `${key}.${ext}`);
      assert.ok(fs.existsSync(file), `${key}.${ext}`);
    }
  }
});

// A stand-in for WebAudio that records what the mixer asks of it.
function fakeAudio() {
  const log = { contexts: 0, started: [], stopped: [], state: [] };
  class Param {
    constructor(value) { this.value = value; }
    setTargetAtTime(value) { this.value = value; }
  }
  class Node {
    constructor() { this.gain = new Param(1); this.pan = new Param(0); this.playbackRate = new Param(1); }
    connect(to) { return to; }
    disconnect() {}
  }
  const makeContext = () => {
    log.contexts += 1;
    const context = {
      currentTime: 0,
      state: "suspended",
      destination: new Node(),
      createGain: () => new Node(),
      createStereoPanner: () => new Node(),
      createBufferSource: () => {
        const source = new Node();
        source.loop = false;
        source.start = (when = 0, offset = 0) => log.started.push({ key: source.buffer.key, loop: source.loop, offset, rate: source.playbackRate.value });
        source.stop = () => log.stopped.push(source.buffer.key);
        return source;
      },
      decodeAudioData: async (bytes) => ({ key: bytes.key, duration: 60 }),
      resume: async () => { context.state = "running"; log.state.push("running"); },
      suspend: async () => { context.state = "suspended"; log.state.push("suspended"); },
      close: async () => { context.state = "closed"; log.state.push("closed"); },
    };
    return context;
  };
  const load = async (key) => ({ key });
  return { log, makeContext, load };
}

test("the mixer makes no sound until the player lets it", async () => {
  const { log, makeContext, load } = fakeAudio();
  const mixer = sound.createMixer({ makeContext, load });
  mixer.enter("walk");
  mixer.update(0.1, { bandDistance: 10, pan: 0 });
  assert.equal(log.contexts, 0);
  await mixer.listen();
  mixer.update(0.1, { bandDistance: 10, pan: 0 });
  assert.deepEqual(log.started.map((s) => s.key).sort(), ["crowd", "waltz", "wash", "wind"]);
  assert.ok(log.started.every((s) => s.loop), "beds loop");
  assert.equal(log.contexts, 1);
});

test("giving the letter plays its cues once, and the band's waltz fades out", async () => {
  const { log, makeContext, load } = fakeAudio();
  const mixer = sound.createMixer({ makeContext, load });
  await mixer.listen();
  mixer.enter("walk");
  mixer.update(0.1, { bandDistance: 10, pan: 0 });
  mixer.enter("letter");
  for (let i = 0; i < 40; i += 1) mixer.update(0.1, {});
  const once = log.started.filter((s) => !s.loop).map((s) => s.key);
  assert.deepEqual(once, ["paper", "signal"]);
  assert.ok(log.stopped.includes("waltz") && log.stopped.includes("crowd"), "the band's waltz and the crowd stop");
  assert.ok(!log.stopped.includes("wind"), "the wind carries on");
});

test("the hymn starts where the story is, from its beginning on entering", async () => {
  const { log, makeContext, load } = fakeAudio();
  const mixer = sound.createMixer({ makeContext, load });
  await mixer.listen();
  mixer.enter("hymn");
  mixer.update(0.1, { time: 22 });
  const hymn = log.started.find((s) => s.key === "hymn");
  assert.equal(hymn.offset, 22);
  mixer.enter("hymn");
  mixer.update(0.1, { time: 0 });
  assert.equal(log.started.filter((s) => s.key === "hymn").at(-1).offset, 0);
  assert.ok(log.stopped.includes("hymn"), "the old hymn stops");
});

test("hiding the deck suspends the sound; disposing closes it", async () => {
  const { log, makeContext, load } = fakeAudio();
  const mixer = sound.createMixer({ makeContext, load });
  mixer.pause();
  assert.equal(log.contexts, 0, "pausing before listening makes no context");
  await mixer.listen();
  mixer.pause();
  mixer.play();
  mixer.dispose();
  assert.deepEqual(log.state, ["running", "suspended", "running", "closed"]);
});

test("the mixer reports which beds are playing, and at what level", async () => {
  const { makeContext, load } = fakeAudio();
  const mixer = sound.createMixer({ makeContext, load });
  await mixer.listen();
  mixer.enter("hymn");
  mixer.update(0.1, { time: 0 });
  assert.deepEqual(mixer.playing(), { wind: -30, wash: -33, hymn: -2, crowd: -32 });
});

test("the mixer tells whether the browser has let it sound", async () => {
  const { makeContext, load } = fakeAudio();
  const mixer = sound.createMixer({ makeContext, load });
  assert.equal(mixer.state, null);
  await mixer.listen();
  assert.equal(mixer.state, "running");
  mixer.pause();
  assert.equal(mixer.state, "suspended");
});
