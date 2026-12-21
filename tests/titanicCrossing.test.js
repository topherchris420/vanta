const assert = require("node:assert/strict");
const test = require("node:test");

const crossing = require("../lib/titanic/crossing");
const { RUN, STATIONS, VOICES } = require("../lib/titanic/run");
const { JOHN, SCENE } = require("../lib/titanic/band");

const near = (actual, expected, tolerance, label) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${label ?? ""} ${actual} is not within ${tolerance} of ${expected}`);

// A stand-in for lib/titanic/sound.js's mixer that records what it is asked.
function fakeMixer() {
  const calls = [];
  const handle = (name) => ({ stop: () => calls.push(["stopped", name]) });
  return {
    calls,
    named: (name) => calls.filter((call) => call[0] === name),
    enter: (phase) => calls.push(["enter", phase]),
    one: (key, options = {}) => {
      calls.push(["one", key, options]);
      return handle(key);
    },
    say: (key) => {
      calls.push(["say", key]);
      return handle(key);
    },
    silence: (key) => calls.push(["silence", key]),
    stopAll: () => calls.push(["stopAll"]),
  };
}

const still = { move: [0, 0] };
const play = (session, seconds, input = still, dt = 1 / 60) => {
  for (let t = 0; t < seconds - 1e-9; t += dt) session.tick(dt, input);
};

function started(options = {}) {
  const mixer = fakeMixer();
  const player = { x: 0, z: 0, yaw: 0, pitch: 0 };
  const session = crossing.createCrossing({ mixer, player, ...options });
  session.begin({ passage: options.passage ?? "clock" });
  return { mixer, player, session };
}

test("the sky in the run stands at 02:03, 8580 s after the walk's 11:40 p.m.", () => {
  assert.equal(crossing.SKY_OFFSET, 8580);
});

test("beginning: the brief, the player at the forward end of the port deck, the ocean and the crossing", () => {
  const { mixer, player, session } = started();
  assert.equal(session.phase, "brief");
  assert.equal(session.time, 0);
  assert.deepEqual([player.x, player.z, player.yaw, player.pitch], [RUN.start.x, RUN.start.z, RUN.start.yaw, RUN.start.pitch]);
  assert.deepEqual(mixer.calls.slice(0, 3), [["stopAll"], ["enter", "brief"], ["one", "crossing", { db: -3 }]]);
  assert.equal(session.run.left, 112);
});

test("the brief: the mission at 0.68 s, the wireless at 4.26, the shift at 10.8, the deck at 12.97", () => {
  const { mixer, session } = started();
  play(session, 0.7);
  assert.deepEqual(mixer.named("say"), [["say", "mission"]]);
  assert.equal(session.hud().subtitle, VOICES.mission.words);
  play(session, 3.6);
  assert.deepEqual(mixer.named("one").at(-1), ["one", "wireless", { db: -19.4, loop: true }]);
  play(session, 6.6);
  assert.deepEqual(mixer.named("one").at(-1), ["one", "shift", { db: -9, rate: 0.81 }]);
  assert.equal(session.phase, "brief");
  play(session, 2.2);
  assert.equal(session.phase, "run");
  assert.ok(mixer.calls.some((call) => call[0] === "stopped" && call[1] === "mission"), "the mission voice stops");
  assert.deepEqual(mixer.named("silence"), [["silence", "wireless"]]);
  assert.ok(mixer.calls.some((call) => call[0] === "one" && call[1] === "calls" && call[2].at), "the deck's calls, placed");
  assert.match(session.hud().notice, /PORT SIDE/);
  assert.equal(mixer.named("enter").at(-1)[1], "run");
  // Once each.
  assert.equal(mixer.named("say").length, 1);
});

test("skipping the brief goes straight to the deck, once", () => {
  const { mixer, session } = started();
  session.skip();
  assert.equal(session.phase, "run");
  session.skip();
  assert.equal(mixer.named("enter").filter((call) => call[1] === "run").length, 1);
});

test("the brief lasts the same at 10 frames a second as at 60", () => {
  const a = started().session;
  const b = started().session;
  let ta = 0;
  while (a.phase === "brief") {
    a.tick(0.1, still);
    ta += 0.1;
  }
  let tb = 0;
  while (b.phase === "brief") {
    b.tick(1 / 60, still);
    tb += 1 / 60;
  }
  near(ta, 12.97, 0.11);
  near(tb, 12.97, 0.02);
});

test("on the deck the player walks, is held short of the steam, and shuts it by holding use at the wheel", () => {
  const { player, session } = started();
  session.skip();
  player.yaw = 0;
  play(session, 12, { move: [0, 1] });
  assert.ok(player.z < RUN.start.z - 20, `walked forward to ${player.z}`);
  assert.ok(-player.z <= 27.86 + 1e-9, "the steam bars the way");
  Object.assign(player, { x: STATIONS.wheel[0] - 0.3, z: STATIONS.wheel[2] + 0.5 });
  play(session, 0.1);
  assert.equal(session.hud().action, "valve");
  play(session, 2.3, { move: [0, 0], use: true });
  assert.equal(session.run.pressure, 1);
  assert.match(session.hud().notice, /Steam isolated/);
});

test("the props, the steam and the lamps follow the run", () => {
  const { session } = started();
  session.skip();
  assert.equal(session.lampLevel(), 1);
  Object.assign(session.run, { elapsed: 80, blackoutAt: 77 });
  near(session.lampLevel(), 1 - 0.974, 1e-9);
  assert.equal(session.calm, false);
});

test("losing: the clock runs out, the steel and the hymn, once", () => {
  const { mixer, session } = started();
  session.skip();
  session.run.left = 0.05;
  play(session, 0.5);
  assert.equal(session.phase, "lost");
  assert.equal(mixer.named("enter").filter((call) => call[1] === "lost").length, 1);
  assert.deepEqual(mixer.named("one").at(-1), ["one", "steel", { db: -16, rate: 0.74 }]);
  assert.deepEqual(mixer.calls.at(-3), ["stopAll"]);
  play(session, 2);
  assert.equal(mixer.named("enter").length, 3);
});

function atJohn(session, player) {
  session.skip();
  Object.assign(session.run, { pressure: 1, gate: 1 });
  Object.assign(player, { x: STATIONS.hume[0] - 1.2, z: STATIONS.hume[2] + 1.2 });
}

test("giving John the letter ends the run once, keeps the best time, and turns him back to his seat", () => {
  let best = null;
  const { mixer, player, session } = started({ onBest: (seconds) => (best = seconds) });
  atJohn(session, player);
  play(session, 0.5);
  assert.notEqual(session.johnYaw, JOHN.yaw, "John turns to the player near him");
  play(session, 1, { move: [0, 0], use: true });
  assert.equal(session.phase, "letter");
  assert.equal(session.johnYaw, JOHN.yaw);
  near(best, session.run.elapsed, 1e-9);
  assert.equal(session.best, best);
  assert.equal(mixer.named("enter").filter((call) => call[1] === "letter").length, 1);
  assert.deepEqual(mixer.calls.at(-2), ["stopAll"]);
  play(session, 1, { move: [0, 0], use: true });
  assert.equal(session.phase, "letter");
});

test("giving and losing on the same frame is one ending: the clock is read first", () => {
  const { mixer, player, session } = started();
  atJohn(session, player);
  play(session, 0.1);
  session.run.give = 0.999;
  session.run.left = 0.001;
  session.tick(0.05, { move: [0, 0], use: true });
  assert.equal(session.phase, "lost");
  assert.equal(mixer.named("enter").filter((call) => ["lost", "letter"].includes(call[1])).length, 1);
});

test("untimed, the delivery keeps no best time", () => {
  let best = null;
  const { player, session } = started({ passage: "free", onBest: (seconds) => (best = seconds) });
  assert.equal(session.run.free, true);
  atJohn(session, player);
  play(session, 1.2, { move: [0, 0], use: true });
  assert.equal(session.phase, "letter");
  assert.equal(best, null);
});

test("after the letter: the quiet beat, the hymn with the lamps fading, then the lab", () => {
  const { mixer, player, session } = started();
  atJohn(session, player);
  play(session, 1.2, { move: [0, 0], use: true });
  session.proceed();
  assert.equal(session.phase, "quiet");
  play(session, SCENE.quiet + 0.05);
  assert.equal(session.phase, "hymn");
  play(session, 60.5, still, 0.1);
  near(session.lampLevel(), 1 - 0.61 * 0.99, 0.05);
  play(session, 1, still, 0.1);
  assert.equal(session.phase, "return");
  const i = mixer.calls.findIndex((call) => call[0] === "enter" && call[1] === "return");
  assert.deepEqual(mixer.calls.slice(i - 1, i + 3), [["stopAll"], ["enter", "return"], ["one", "lab", { db: -2 }], ["say", "return"]]);
  assert.equal(session.hud().subtitle, VOICES.return.words);
});

test("in the lab: the sixth note answers at 5.02 s; 1-6-1-2 brings a reply from the deck", () => {
  const { mixer, player, session } = started();
  atJohn(session, player);
  play(session, 1.2, { move: [0, 0], use: true });
  session.proceed();
  play(session, SCENE.quiet + SCENE.hymn + 0.2, still, 0.1);
  assert.equal(session.phase, "return");
  play(session, 5.1, still, 0.1);
  assert.deepEqual(mixer.named("one").at(-1), ["one", "sixth", { db: -3.6, rate: 1 }]);
  for (const i of [0, 5, 0]) session.chime(i);
  assert.equal(session.hud().reply, null);
  session.chime(1);
  assert.deepEqual(mixer.named("one").at(-1), ["one", "crossing", { db: -9, rate: 0.82 }]);
  assert.equal(session.hud().reply, 0);
  assert.deepEqual(mixer.named("one").filter((call) => call[1] === "sixth").map((call) => call[2].rate), [1, 0.33370996, 1, 0.33370996, 0.44544936]);
  play(session, 0.5, still, 0.1);
  near(session.hud().tones[1], 0.5, 1e-9);
  assert.equal(session.hud().tones[2], null);
});

test("chimes sound only in the lab", () => {
  const { mixer, session } = started();
  session.chime(0);
  assert.equal(mixer.named("one").filter((call) => call[1] === "sixth").length, 0);
});

test("rewinding resets the run, the crowd, the props, the lamps and the mix", () => {
  const { mixer, player, session } = started();
  session.skip();
  Object.assign(session.run, { pressure: 1, gate: 0.5, saved: true, blackoutAt: 2 });
  play(session, 3, { move: [0, 1] });
  session.run.left = 0.01;
  play(session, 0.2);
  assert.equal(session.phase, "lost");
  const before = mixer.calls.length;
  session.begin({ passage: "free" });
  assert.equal(session.phase, "brief");
  assert.equal(session.passage, "free");
  assert.equal(session.run.free, true);
  assert.equal(session.run.pressure, 0);
  assert.equal(session.run.gate, 0);
  assert.equal(session.run.saved, false);
  assert.equal(session.lampLevel(), 1);
  assert.deepEqual(session.crowd, { t: 0, trunks: [-1, -1, -1, -1, -1], freedAt: -1 });
  assert.equal(player.z, RUN.start.z);
  assert.deepEqual(mixer.calls.slice(before, before + 2), [["stopAll"], ["enter", "brief"]]);
  assert.equal(session.hud().subtitle, null);
});

test("the trunks wait for the player: the brief's camera does not set them sliding", () => {
  const { session } = started();
  play(session, 12.9, still, 0.1);
  assert.ok(session.crowd.t > 12, "the crowd's clock runs through the brief");
  assert.deepEqual(session.crowd.trunks, [-1, -1, -1, -1, -1]);
});

test("the mix follows the player toward John", () => {
  const { player, session } = started();
  session.skip();
  const mix = session.mix();
  near(mix.s, -player.z, 1e-9);
  near(mix.bandDistance, Math.hypot(player.x - STATIONS.hume[0], player.z - STATIONS.hume[2]), 1e-9);
  assert.equal(mix.pressure, 0);
  assert.equal(mix.left, 112);
});

test("runners step round what stands on the deck", () => {
  const { buildWalkGrid, isBlocked } = require("../lib/titanic/walk");
  const { DECK_BOUNDS } = { DECK_BOUNDS: { minX: 0.05, maxX: 27.95, minZ: -151.8, maxZ: -0.2 } };
  const grid = buildWalkGrid([], DECK_BOUNDS);
  // A deckhouse corner across the first runners' line, from x 2 to 4.
  for (let k = 0; k < grid.depth; k += 1) {
    for (let i = 0; i < grid.width; i += 1) {
      const x = grid.bounds.minX + (i + 0.5) * grid.cell;
      if (x > 2 && x < 4) grid.blocked[k * grid.width + i] = 1;
    }
  }
  const mixer = fakeMixer();
  const player = { x: 0, z: 0, yaw: 0, pitch: 0 };
  const session = crossing.createCrossing({ mixer, player, walkGrid: grid });
  session.begin();
  play(session, 0.5);
  for (const runner of session.world.runners) assert.equal(isBlocked(grid, runner.x, runner.z), false, `runner ${runner.i} at ${runner.x}`);
});

test("checks can jump to any phase of the crossing and hold its clock", () => {
  const { mixer, session } = started();
  session.jump("run", 3);
  assert.equal(session.phase, "run");
  assert.equal(session.time, 3);
  session.jump("lost");
  assert.equal(session.phase, "lost");
  assert.deepEqual(mixer.named("one").at(-1), ["one", "steel", { db: -16, rate: 0.74 }]);
  session.jump("return", 2);
  assert.equal(session.phase, "return");
  assert.equal(session.time, 2);
  session.held = true;
  play(session, 1);
  assert.equal(session.time, 2);
  session.jump("brief", 6);
  assert.equal(session.phase, "brief");
  assert.equal(session.time, 6);
});

test("Q on the deck sends the signal: its tone, and the marker grows for 4 s (choose assist)", () => {
  const { mixer, session } = started();
  session.signal();
  assert.equal(mixer.named("one").filter((call) => call[1] === "signal").length, 0, "nothing in the brief");
  session.skip();
  play(session, 6);
  assert.equal(session.hud().assist, 0);
  session.signal();
  assert.deepEqual(mixer.named("one").at(-1), ["one", "signal", { db: -16, rate: 1.5 }]);
  assert.equal(session.hud().assist, 4);
});

test("Return to lab leaves the hymn for the lab, and only the hymn", () => {
  const { mixer, player, session } = started();
  session.home();
  assert.equal(session.phase, "brief");
  atJohn(session, player);
  play(session, 1.2, { move: [0, 0], use: true });
  session.proceed();
  play(session, SCENE.quiet + 3, still, 0.1);
  assert.equal(session.phase, "hymn");
  session.home();
  assert.equal(session.phase, "return");
  assert.deepEqual(mixer.named("one").at(-1), ["one", "lab", { db: -2 }]);
});

test("the HUD names the stretch of deck as hud.gd does, with where the player is and the steam's pressure", () => {
  const { player, session } = started();
  session.skip();
  for (const [s, zone] of [[20, "2ND CLASS"], [50, "AMIDSHIPS"], [80, "1ST CLASS"]]) {
    player.z = -s;
    assert.equal(session.hud().zone, zone);
    assert.equal(session.hud().s, s);
  }
  session.run.pressure = 0.4;
  assert.equal(session.hud().pressure, 0.4);
});

test("the HUD's use prompt follows where the player stands, as update_goal does each frame, even with the clock held", () => {
  const { player, session } = started();
  session.skip();
  session.held = true;
  Object.assign(player, { x: 3.3, z: -26.4 });
  assert.equal(session.hud().action, "valve");
  assert.equal(session.hud().prompt, "Turn the red valve");
});
