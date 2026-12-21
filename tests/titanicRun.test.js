const assert = require("node:assert/strict");
const test = require("node:test");

const run = require("../lib/titanic/run");

const near = (actual, expected, tolerance, label) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${label ?? ""} ${actual} is not within ${tolerance} of ${expected}`);

const DT = 1 / 60;
const still = (where, extra = {}) => ({ use: false, brace: false, move: [0, 0], run: false, where, moved: 0, ...extra });

// Step `seconds` with the same input, collecting every event.
function hold(r, seconds, input, { dt = DT, world = {} } = {}) {
  const events = [];
  const frames = Math.round(seconds / dt);
  for (let i = 0; i < frames; i += 1) events.push(...run.step(r, input, dt, world));
  return events;
}

// A run with the valve already shut (and the gate open with `gate`).
function past(stage, mode = "clock") {
  const r = run.createRun({ mode });
  r.pressure = 1;
  r.marks.add("off");
  if (stage === "gate") {
    r.gate = 1;
    r.marks.add("opened");
  }
  return r;
}

const sounds = (events, key) => events.filter((e) => e.sound === key);
const notices = (events) => events.filter((e) => e.notice).map((e) => e.notice);

test("stations and start come from the Godot game", () => {
  assert.equal(run.RUN.time, 112);
  assert.equal(run.RUN.lastCall, 49);
  assert.deepEqual(run.RUN.start, { x: 2.79, z: -3.28, yaw: -0.083, pitch: 0.013 });
  assert.deepEqual(run.STATIONS, {
    wheel: [3.77, 1.2, -27.45],
    gate: [4.55, 1.1, -67.7],
    hume: [5.72, 1.43, -103.54],
    falls: [2.87, 0.57, -47.75],
  });
});

test("the valve comes first and blocks the deck at the steam", () => {
  const r = run.createRun();
  const goal = run.goal(r, [2.79, -3.28]);
  assert.equal(goal.target, "valve");
  assert.equal(goal.objective, "Stop the steam");
  assert.equal(goal.prompt, "Turn the red valve");
  assert.equal(goal.action, "");
  assert.deepEqual(run.barrier(r, [3, -40]), [3, -27.86]);
  // The port deck's width and ends.
  assert.deepEqual(run.barrier(r, [0.1, -10]), [0.47, -10]);
  assert.deepEqual(run.barrier(r, [12, -10]), [10.18, -10]);
  assert.deepEqual(run.barrier(r, [3, 0]), [3, -1.25]);
});

test("holding use at the valve shuts it in 2.14 s", () => {
  const r = run.createRun();
  const at = [3.77, -26.6];
  const events = hold(r, 2.16, still(at, { use: true }));
  assert.equal(r.pressure, 1);
  assert.deepEqual(notices(events), ["Steam isolated    /    Keep moving"]);
  const [hit] = sounds(events, "hit");
  assert.deepEqual(hit, { sound: "hit", db: -8, rate: 0.61, at: run.STATIONS.wheel });
  assert.equal(sounds(events, "crossing")[0].db, -8);
  assert.equal(run.goal(r, at).target, "gate");
  // Not shut at 2.0 s.
  const early = run.createRun();
  hold(early, 2.0, still(at, { use: true }));
  assert.ok(early.pressure < 0.999);
  // The steam no longer blocks the deck.
  assert.deepEqual(run.barrier(r, [3, -40]), [3, -40]);
});

test("the line is optional and gives 14 s", () => {
  const r = past("valve");
  const at = [2.87, -45.9];
  const goal = run.goal(r, at);
  assert.equal(goal.target, "line");
  assert.equal(goal.objective, "Free the passenger  ·  Optional");
  assert.equal(goal.prompt, "Cut the line");
  const before = r.left;
  const events = hold(r, 2.4, still(at, { use: true }));
  near(r.left, before - 2.4 + 14, 1e-6, "left");
  assert.deepEqual(notices(events), ["Line cut    /    He’s free    +14 s"]);
  assert.equal(r.saved, true);
  assert.equal(run.goal(r, at).target, "gate");
  // Away from the falls the line is not the goal.
  assert.equal(run.goal(past("valve"), [2.87, -30]).target, "gate");
});

test("free passage gives no time for the line", () => {
  const r = past("valve", "free");
  const events = hold(r, 2.4, still([2.87, -45.9], { use: true }));
  assert.equal(r.left, run.RUN.time);
  assert.deepEqual(notices(events), ["Line cut    /    He’s free"]);
});

test("the gate meter", () => {
  const r = past("valve");
  const at = [4.55, -66.2];
  run.step(r, still(at), DT);
  const goal = run.goal(r, at);
  assert.equal(goal.target, "gate");
  assert.equal(goal.objective, "Open the promenade gate");
  assert.equal(goal.prompt, "Catch the latch");
  assert.equal(goal.catching, true);
  assert.deepEqual(run.barrier(r, [3, -80]), [3, -67.21]);

  r.clock = 1.234;
  near(run.meter(r), 0.5 + 0.5 * Math.sin(3.48 * 1.234), 1e-12, "meter");

  // A miss: the needle far from the band.
  r.clock = Math.PI / 2 / 3.48; // meter 1
  const left = r.left;
  const missed = run.press(r);
  assert.deepEqual(notices(missed), ["Wait for the needle to reach the gold band"]);
  near(r.left, left - 1.25, 1e-9, "miss costs 1.25 s");
  assert.equal(r.gate, 0);
  // Within 0.24 s a press is ignored.
  r.clock = 0;
  assert.deepEqual(run.press(r), []);
  run.step(r, still(at), 0.25);
  // A catch: the needle at the band's middle.
  r.clock = 0;
  const caught = run.press(r);
  near(r.gate, 0.337, 1e-12, "one catch");
  assert.equal(sounds(caught, "signal")[0].rate, 1.25);
  run.step(r, still(at), 0.25);
  r.clock = 0;
  run.press(r);
  assert.equal(r.gearStep, 2);
  assert.equal(r.gatePush, true);
  // Then it pushes open by itself at 0.89/s.
  const events = hold(r, 0.6, still(at));
  assert.equal(r.gate, 1);
  assert.deepEqual(notices(events), ["Passage clear    /    Follow the waltz"]);
  assert.deepEqual(run.barrier(r, [3, -80]), [3, -80]);
  assert.equal(run.goal(r, at).target, "john");
});

test("holding through does not lift a timed gate", () => {
  const r = run.createRun();
  hold(r, 2.2, still([3.77, -26.6], { use: true }));
  assert.equal(r.pressure, 1);
  hold(r, 3, still([4.55, -66.2], { use: true }));
  assert.equal(r.gate, 0);
});

test("free passage lifts the gate by holding", () => {
  const r = past("valve", "free");
  const at = [4.55, -66.2];
  assert.equal(run.goal(r, at).prompt, "Lift the latch");
  assert.equal(run.goal(r, at).catching, false);
  hold(r, 1, still(at, { use: true }));
  near(r.gate, 0.53, 0.02, "0.53/s");
});

test("giving the letter", () => {
  const r = past("gate");
  const at = [5.72, -101.6];
  const goal = run.goal(r, at);
  assert.equal(goal.target, "john");
  assert.equal(goal.objective, "Find the purple scarf");
  assert.equal(goal.prompt, "Give John the letter");
  hold(r, 0.5, still(at, { use: true }));
  near(r.give, 0.5 / 0.89, 0.02, "give");
  hold(r, 0.2, still(at));
  near(r.give, 0.5 / 0.89 - 0.2 * 1.32, 0.02, "falls back");
  const events = hold(r, 1, still(at, { use: true }));
  assert.deepEqual(events.filter((e) => e.end), [{ end: "delivered" }]);
  assert.equal(r.phase, "delivered");
  // Nothing after the ending.
  assert.deepEqual(run.step(r, still(at), DT), []);
  assert.deepEqual(run.press(r), []);
});

test("the clock runs out", () => {
  const r = run.createRun();
  const events = hold(r, 113, still([2.79, -3.28]));
  assert.deepEqual(events.filter((e) => e.end), [{ end: "lost" }]);
  assert.equal(r.phase, "lost");
  assert.equal(r.left, 0);
  assert.deepEqual(run.step(r, still([2.79, -3.28]), DT), []);
});

test("last call is 49 s", () => {
  const r = run.createRun({ mode: "lastCall" });
  assert.equal(r.left, 49);
  const events = hold(r, 50, still([2.79, -3.28]));
  assert.equal(events.filter((e) => e.end === "lost").length, 1);
  assert.equal(run.createRun({ mode: "free" }).free, true);
});

test("voices by distance", () => {
  const r = past("gate", "free");
  const voices = [];
  for (let s = 3; s <= 100; s += 0.5) {
    for (const e of run.step(r, still([2.5, -s], { brace: true }), DT)) if (e.say) voices.push([e.say, s, e.words, e.seconds]);
  }
  assert.deepEqual(voices.map(([key, s]) => [key, s]), [["steward", 7], ["plea", 39], ["gate", 58], ["hurry", 74]]);
  assert.deepEqual(voices.map(([, , words, seconds]) => [words, seconds]), [
    ["Keep forward! The musicians are by the first class stairs. Mind that steam!", 6.8],
    ["Please! The line’s caught round his foot! Get it off him!", 4.1],
    ["Over here! Give me a hand with this gate!", 3.09],
    ["The fiddle player? Aye, the lad with the purple scarf. Hurry now!", 5.6],
  ]);
});

test("lurches", () => {
  const r = run.createRun();
  const at = [2.5, -12.2];
  const warned = run.step(r, still(at), DT);
  assert.deepEqual(sounds(warned, "steel"), [{ sound: "steel", db: -8, rate: 1.012 }]);
  near(r.warning, 2.62 - DT, 1e-9, "warning");
  const left = r.left;
  const thrown = hold(r, 2.7, still(at));
  assert.deepEqual(notices(thrown), ["Thrown off balance    −4 s"]);
  near(r.left, left - 2.7 - 4, 1e-6, "costs 4 s");
  // Pushed toward the rail and aft, then the push dies away.
  const braced = run.createRun();
  run.step(braced, still(at), DT);
  const steady = hold(braced, 2.7, still(at, { brace: true }));
  assert.deepEqual(notices(steady), ["Footing held"]);
  near(braced.left, run.RUN.time - 2.7 - DT, 1e-6, "no cost");

  const pushed = run.createRun();
  run.step(pushed, still(at), DT);
  hold(pushed, 2.61, still(at));
  hold(pushed, 0.02, still(at));
  assert.deepEqual(pushed.sidestep, [-2.42, 2.88]);
});

test("the lurch past 77 m puts the lights out", () => {
  const r = past("gate");
  const at = [3, -79.2];
  run.step(r, still(at, { brace: true }), DT);
  assert.equal(run.blackout(r), 0);
  hold(r, 2.62, still(at, { brace: true }));
  assert.ok(r.blackoutAt > 0);
  near(run.blackout(r), 0, 0.05, "at its start");
  const events = hold(r, 3, still(at, { brace: true }));
  near(run.blackout(r), 0.974, 1e-6, "full at 3 s");
  assert.deepEqual(notices(events).filter((n) => n.startsWith("Lights")), ["Lights out    /    Follow the sound of the strings"]);
  hold(r, 6.1, still(at, { brace: true }));
  assert.equal(run.blackout(r), 0);
  near(run.blackout(r, { calm: true }), 0, 1e-9, "calm, after");
});

test("a hit is not repeated within 1.56 s", () => {
  const r = run.createRun();
  const at = [2.5, -20];
  const world = { trunks: [{ i: 0, x: 2.5, z: -20, life: 1 }] };
  const first = hold(r, 1.5, still(at), { world });
  assert.deepEqual(notices(first), ["Loose luggage    −3 s"]);
  const again = hold(r, 0.2, still(at), { world });
  assert.deepEqual(notices(again), ["Loose luggage    −3 s"]);
  near(r.left, run.RUN.time - 1.7 - 6, 1e-6, "two hits");
});

test("loose luggage hits", () => {
  const r = run.createRun();
  const at = [2.5, -20];
  const miss = run.step(r, still(at), DT, { trunks: [{ i: 1, x: 3.5, z: -20, life: 1 }] });
  assert.deepEqual(notices(miss), []);
  const moving = run.step(r, still(at), DT, { trunks: [{ i: 1, x: 3.5, z: -20, life: 0.2 }] });
  assert.deepEqual(sounds(moving, "gear"), [{ sound: "gear", db: -18, rate: 1.31, at: [3.5, 0.3, -20] }]);
  const struck = run.step(r, still(at), DT, { trunks: [{ i: 2, x: 2.0, z: -20.5, life: 1 }] });
  assert.deepEqual(notices(struck), ["Loose luggage    −3 s"]);
  assert.deepEqual(r.sidestep, [-1.37, 1.94]);
  const landed = run.step(r, still(at), DT, { trunks: [{ i: 3, x: 0.6, z: -40, life: 3 }] });
  assert.equal(sounds(landed, "hit")[0].rate, 1.18 + 3 * 0.085);
});

test("runners", () => {
  const r = run.createRun();
  const at = [2.5, -20];
  const events = hold(r, 1, still(at), { world: { runners: [{ i: 4, x: 2.5, z: -21.5 }, { i: 5, x: 2.5, z: -30 }] } });
  assert.deepEqual(sounds(events, "boot2"), [{ sound: "boot2", db: -13, rate: 0.87, at: [2.5, 0, -21.5] }]);
});

test("the waltz is ending", () => {
  const r = run.createRun();
  r.left = 22.01;
  const late = hold(r, 0.1, still([2.79, -3.28]));
  assert.deepEqual(notices(late), ["The waltz is ending"]);
  assert.deepEqual(sounds(late, "signal"), [{ sound: "signal", db: -12, rate: 0.82 }]);
  r.left = 9.01;
  const urgent = hold(r, 0.1, still([2.79, -3.28]));
  assert.deepEqual(sounds(urgent, "signal"), [{ sound: "signal", db: -10, rate: 1.24 }]);
});

test("speeds", () => {
  const r = run.createRun();
  assert.equal(run.speedFor(r, { run: false, brace: false, move: [0, 1] }), 3.19);
  assert.equal(run.speedFor(r, { run: true, brace: false, move: [0, 1] }), 5.8);
  assert.equal(run.speedFor(r, { run: true, brace: true, move: [0, 1] }), 1.43);
  // Sprinting forward for a second: up to speed and moving along -z.
  let travelled = 0;
  for (let i = 0; i < 120; i += 1) travelled -= run.move(r, { move: [0, 1], run: true, brace: false }, DT, { yaw: 0, pitch: 0 }).dz;
  near(r.stamina, 1 - 2 * 0.112, 1e-6, "drains 0.112/s");
  assert.ok(travelled > 10 && travelled < 11.6, `travelled ${travelled}`);
  // To exhaustion and back.
  r.stamina = 0.01;
  run.move(r, { move: [0, 1], run: true, brace: false }, 0.1, { yaw: 0, pitch: 0 });
  assert.equal(r.fatigue, true);
  assert.equal(run.speedFor(r, { run: true, brace: false, move: [0, 1] }), 3.19);
  for (let i = 0; i < 20; i += 1) run.move(r, { move: [0, 0], run: false, brace: false }, 0.1, { yaw: 0, pitch: 0 });
  near(r.stamina, 2 * 0.164, 1e-6, "recovers 0.164/s");
  assert.equal(r.fatigue, true);
  run.move(r, { move: [0, 0], run: false, brace: false }, 0.2, { yaw: 0, pitch: 0 });
  assert.equal(r.fatigue, false);
});

// Walk to each station, do what it asks, and give the letter.
function scripted(dt) {
  const r = run.createRun();
  const where = [2.79, -3.28];
  const stops = [
    { at: [3.77, -26.6], done: () => r.pressure >= 1, use: true },
    { at: [4.55, -66.2], done: () => r.gate >= 1, press: true },
    { at: [5.72, -101.6], done: () => r.phase !== "play", use: true },
  ];
  let stop = 0;
  for (let frame = 0; frame < 200 / dt && r.phase === "play"; frame += 1) {
    const target = stops[stop];
    const dx = target.at[0] - where[0];
    const dz = target.at[1] - where[1];
    const d = Math.hypot(dx, dz);
    const arrived = d < 1e-6;
    if (!arrived) {
      const k = Math.min(1, (3 * dt) / d);
      where[0] += dx * k;
      where[1] += dz * k;
    }
    const input = still([...where], { use: arrived && Boolean(target.use), brace: true, moved: arrived ? 0 : Math.min(d, 3 * dt) });
    if (arrived && target.press && r.gearWait <= 0 && Math.abs(run.meter(r) - 0.5) < 0.1) run.press(r);
    run.step(r, input, dt);
    if (arrived && target.done() && stop < stops.length - 1) stop += 1;
  }
  return r;
}

test("frame-rate independence", () => {
  const fine = scripted(1 / 60);
  const coarse = scripted(0.1);
  assert.equal(fine.phase, "delivered");
  assert.equal(coarse.phase, "delivered");
  // The same milestones; two that fall within one coarse frame of each
  // other may swap places, but the stations keep their order.
  assert.deepEqual(new Set(coarse.marks), new Set(fine.marks));
  const story = (r) => [...r.marks].filter((m) => ["off", "opened", "lurch12", "lurch51.6", "lurch79", "dark"].includes(m));
  assert.deepEqual(story(coarse), story(fine));
  near(coarse.left, fine.left, 0.2, "left");
});

test("the guide", () => {
  const free = run.createRun({ mode: "free" });
  assert.equal(run.guide(run.createRun(), [2.79, -3.28], { yaw: 0, pitch: 0, dt: DT }), null);
  // Held for less than 0.24 s it does nothing.
  const view = { yaw: 0, pitch: 0 };
  const result = run.move(free, { move: [0, 0], run: false, brace: false, guide: true, where: [2.79, -3.28] }, 0.3, view);
  // Points at the course's next leg, (2.53, -12.9): a little to port of dead ahead.
  const heading = Math.atan2(-(2.53 - 2.79), 12.9 - 3.28);
  assert.ok(Math.abs(result.yaw - heading) < Math.abs(heading) + 1e-9);
  assert.ok(result.dz < 0, "moves forward");
  const steered = run.guide(free, [2.79, -3.28], { yaw: 0, pitch: 0, dt: 1 });
  assert.ok(steered && Math.abs(steered.yaw - Math.atan2(-(2.53 - 2.79), 12.9 - 3.28)) < 0.05, `yaw ${steered?.yaw}`);
});

test("camera offsets: still when calm, the list grows with the run", () => {
  const r = run.createRun();
  r.shake = 1;
  const calm = run.cameraOffsets(r, { calm: true });
  assert.equal(calm.roll, 0);
  near(calm.y, 1.626, 1e-12, "eye");
  assert.equal(calm.fov, 66);
  r.shake = 0;
  r.progress = 1;
  near(run.cameraOffsets(r).roll, -0.019 - 0.048, 1e-9, "roll");
  r.grip = true;
  near(run.cameraOffsets(r, { calm: true }).y, 1.626 - 0.18, 1e-12, "crouched to brace");
  near(run.progress(run.createRun(), 59.5), 0.5, 1e-12, "progress by distance");
});
