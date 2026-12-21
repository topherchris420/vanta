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

test("the ship survey: only the sea and the wind (survey.gd start)", () => {
  assert.deepEqual(sound.bedLevels("survey", {}), { wind: -33, wash: -31 });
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
    constructor() { this.gain = new Param(1); this.pan = new Param(0); this.playbackRate = new Param(1); this.frequency = new Param(24000); this.Q = new Param(1); }
    connect(to) { this.to = to; return to; }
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
      createBiquadFilter: () => new Node(),
      createBufferSource: () => {
        const source = new Node();
        source.loop = false;
        source.start = (when = 0, offset = 0) => log.started.push({ key: source.buffer.key, loop: source.loop, offset, rate: source.playbackRate.value, source });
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

const RUN_SOUNDS = ["steward", "plea", "gate", "hurry", "mission", "return", "lab", "sixth", "crossing", "shift", "calls", "scream", "cry", "hit", "gear", "steel", "steam", "boot0", "boot1", "boot2", "boot3", "wireless", "pulse"];

test("the run's sounds are all in the mix", () => {
  for (const key of RUN_SOUNDS) assert.ok(sound.KEYS.includes(key), key);
  // The free walk still loads only its own.
  assert.deepEqual(sound.WALK_KEYS, ["wind", "wash", "crowd", "waltz", "hymn", "paper", "signal"]);
});

test("placed one-shots fall off with distance, as Godot's do: 4.4 m unit, -1 dB ceiling, silent past 38 m", () => {
  assert.equal(sound.placedDb(-9, 4.4), -9);
  assert.equal(sound.placedDb(3, 4.4), -1);
  near(sound.placedDb(-9, 8.8), -9 - 20 * Math.log10(2), 1e-9);
  near(sound.placedDb(-9, 8.8), -15.0206, 1e-4);
  assert.equal(sound.placedDb(-9, 40), null);
  // Closer than a unit still caps at -1 dB.
  assert.equal(sound.placedDb(-9, 0), -1);
});

test("the mixer places one-shots around the listener and skips those out of earshot", async () => {
  const { log, makeContext, load } = fakeAudio();
  const mixer = sound.createMixer({ makeContext, load });
  await mixer.listen();
  mixer.listener({ position: [0, 1.6, 0], yaw: 0 });
  mixer.one("hit", { db: -9, rate: 1.6, at: [0, 1.6, -8.8] });
  mixer.one("scream", { db: -11, at: [0, 1.6, -40] });
  const hit = log.started.find((s) => s.key === "hit");
  assert.equal(hit.rate, 1.6);
  near(hit.source.to.gain.value, sound.gain(sound.placedDb(-9, 8.8)), 1e-9);
  assert.ok(!log.started.some((s) => s.key === "scream"), "a scream 40 m off does not start");
  // To the right of the view, it pans right.
  mixer.one("gear", { db: -8, at: [5, 1.6, 0] });
  assert.ok(log.started.find((s) => s.key === "gear").source.to.to.pan.value > 0.5);
  // Unplaced, it sounds at its level, centred.
  mixer.one("crossing", { db: -3 });
  near(log.started.find((s) => s.key === "crossing").source.to.gain.value, sound.gain(-3), 1e-9);
});

test("a looping one-shot runs until it is silenced, and stopAll stops everything", async () => {
  const { log, makeContext, load } = fakeAudio();
  const mixer = sound.createMixer({ makeContext, load });
  await mixer.listen();
  mixer.one("wireless", { db: -19.4, loop: true });
  assert.ok(log.started.find((s) => s.key === "wireless").loop);
  mixer.silence("wireless");
  assert.ok(log.stopped.includes("wireless"));
  mixer.enter("brief");
  mixer.update(0.1, {});
  mixer.say("mission");
  mixer.one("steel", { db: -16, rate: 0.74 });
  mixer.stopAll();
  for (const key of ["wind", "wash", "pulse", "crowd", "waltz", "mission", "steel"]) assert.ok(log.stopped.includes(key), key);
  assert.deepEqual(mixer.playing(), {});
});

test("one voice at a time: the mission and the return a little lower, the deck's voices a little higher", async () => {
  const { log, makeContext, load } = fakeAudio();
  const mixer = sound.createMixer({ makeContext, load });
  await mixer.listen();
  mixer.say("mission");
  near(log.started.at(-1).source.to.gain.value, sound.gain(-2), 1e-9);
  assert.ok(mixer.speaking);
  mixer.say("steward");
  assert.ok(log.stopped.includes("mission"), "the first voice stops");
  near(log.started.at(-1).source.to.gain.value, sound.gain(0.3), 1e-9);
  log.started.at(-1).source.onended();
  assert.equal(mixer.speaking, false);
});

test("the brief: the sea, the wind, the pulse, the crowd and the waltz far off; lost: the hymn; the return: none", () => {
  assert.deepEqual(sound.bedLevels("brief"), { wind: -22, wash: -29, pulse: -27, crowd: -28, waltz: -29 });
  assert.deepEqual(sound.bedLevels("lost"), { hymn: -9 });
  assert.deepEqual(sound.bedLevels("return"), {});
  assert.equal(sound.bedRate("wash", "brief"), 0.82);
  assert.equal(sound.bedRate("crowd", "run"), 0.97);
  assert.equal(sound.bedRate("wash", "walk"), 0.85);
});

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

test("run beds follow forward_mix", () => {
  const levels = sound.bedLevels("run", { s: 50, progress: 0.4, left: 60, pressure: 1 });
  assert.deepEqual(Object.keys(levels).sort(), ["crowd", "pulse", "waltz", "wash", "wind"]);
  near(levels.crowd, -15.3 + 2.4 * Math.sin(0.21 * 50));
  near(levels.wind, -21.9);
  near(levels.wash, -25.4);
  near(levels.pulse, -30);
  near(levels.waltz, -18.7 + 17 * smooth(8, 98, 50));
  // Late in the run: the crowd thins past the first class entrance, the pulse quickens.
  const late = sound.bedLevels("run", { s: 102, progress: 0.9, left: 7, pressure: 1 });
  near(late.crowd, -15.3 + 2.4 * Math.sin(0.21 * 102) - 6.2);
  near(late.pulse, -30 + 13 * 0.8);
  near(late.waltz, -1.7);
});

test("a voice ducks the crowd by 5 dB and the waltz by 4.5", () => {
  const plain = sound.bedLevels("run", { s: 30, progress: 0.2, left: 90, pressure: 1 });
  const ducked = sound.bedLevels("run", { s: 30, progress: 0.2, left: 90, pressure: 1, voice: true });
  near(plain.crowd - ducked.crowd, 5);
  near(plain.waltz - ducked.waltz, 4.5);
  assert.equal(plain.wind, ducked.wind);
});

test("the steam bed sounds near the valve until it is shut", () => {
  assert.equal(sound.bedLevels("run", { s: 28, progress: 0, left: 100, pressure: 0 }).steam, -11);
  near(sound.bedLevels("run", { s: 20, progress: 0, left: 100, pressure: 0.5 }).steam, -21.5);
  assert.equal(sound.bedLevels("run", { s: 28, progress: 0, left: 100, pressure: 0.999 }).steam, undefined);
  assert.equal(sound.bedLevels("run", { s: 45, progress: 0, left: 100, pressure: 0 }).steam, undefined);
  assert.deepEqual(sound.BEDS.steam.at, [3.75, 0.8, -28.27]);
});

test("the waltz comes through the air: muffled and half-panned far off, clear near the band", () => {
  const near5 = sound.waltzAir({ distance: 5, side: 1, shock: 0 });
  near(near5.cutoff, 17160);
  near(near5.pan, 0.61);
  const far = sound.waltzAir({ distance: 120, side: -1, shock: 0 });
  near(far.cutoff, 3250);
  near(far.pan, -0.61 * 0.57);
  near(sound.waltzAir({ distance: 5, side: 0, shock: 1 }).cutoff, 17160 * 0.54);
});

test("in the run, the mixer filters the waltz and ducks under a voice", async () => {
  const { log, makeContext, load } = fakeAudio();
  const mixer = sound.createMixer({ makeContext, load });
  await mixer.listen();
  mixer.enter("brief");
  mixer.update(0.1, {});
  const started = Object.fromEntries(log.started.map((s) => [s.key, s]));
  assert.equal(started.wash.rate, 0.82);
  assert.equal(started.crowd.rate, 0.97);
  // The waltz plays through a low-pass that opens toward the band.
  const filter = started.waltz.source.to.to;
  near(filter.frequency.value, 2910);
  mixer.enter("run");
  const input = { s: 90, progress: 0.8, left: 40, pressure: 1, shock: 0, bandDistance: 5, pan: 0 };
  for (let i = 0; i < 20; i += 1) mixer.update(0.1, input);
  near(filter.frequency.value, 17160, 1);
  mixer.say("hurry");
  for (let i = 0; i < 20; i += 1) mixer.update(0.1, input);
  near(mixer.playing().crowd, Math.round(sound.bedLevels("run", { ...input, voice: true }).crowd * 10) / 10, 0.05);
  // Walking, the waltz is clear.
  mixer.stopAll();
  mixer.enter("walk");
  mixer.update(0.1, { bandDistance: 10, pan: 0 });
  assert.ok(log.started.filter((s) => s.key === "waltz").at(-1).source.to.to.frequency.value >= 20000);
});

test("the free walk loads only its own sounds", () => {
  const fs = require("node:fs");
  const game = fs.readFileSync(require.resolve("../lib/titanic/game.js"), "utf8");
  assert.match(game, /createMixer\(\{\n\s+keys: [^\n]*WALK_KEYS/);
});
