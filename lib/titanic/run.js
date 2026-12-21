// The run along the port boat deck, as A Name in October plays it
// (games/folio/game/main.gd, world.gd and passage.gd): shut the steam off,
// perhaps free the passenger caught in the boat's falls, catch the gate's
// latch, and give John Law Hume the letter before the hymn, 112 seconds
// after the link opens. Pure: the rules take the player's input and place
// and return what happens (sounds, voices, notices, the end), so they are
// checked in node. lib/titanic/game.js moves the player and draws.
//
// Godot's (x, s) along the deck is three's (x, -s); a station's height is
// kept. Times are seconds.

const RUN = { time: 112, lastCall: 49, start: { x: 2.79, z: -3.28, yaw: -0.083, pitch: 0.013 } };

const STATIONS = {
  wheel: [3.77, 1.2, -27.45],
  gate: [4.55, 1.1, -67.7],
  hume: [5.72, 1.43, -103.54],
  falls: [2.87, 0.57, -47.75],
};

// What the run's people say (main.gd speak), and for how long.
const VOICES = {
  mission: { words: "The link is open. You have one letter, and one chance.\nFind John Law Hume, the violinist, before the band starts the hymn.", seconds: 12.1 },
  steward: { words: "Keep forward! The musicians are by the first class stairs. Mind that steam!", seconds: 6.8 },
  plea: { words: "Please! The line’s caught round his foot! Get it off him!", seconds: 4.1 },
  gate: { words: "Over here! Give me a hand with this gate!", seconds: 3.09 },
  hurry: { words: "The fiddle player? Aye, the lad with the purple scarf. Hurry now!", seconds: 5.6 },
  return: { words: "You made it back. Listen. There’s another note in the recording.", seconds: 5.54 },
};

// The course the signal follows (passage.gd COURSE), Godot (x, s).
const COURSE = [
  [2.79, 3.28], [2.53, 12.9], [3.61, 16.9], [3.58, 19.94], [2.41, 22.86], [2.35, 25.23], [3.05, 26.86], [2.78, 31.4],
  [3.58, 34.47], [3.52, 38.2], [2.64, 43.29], [2.72, 46.25], [3.63, 47.13], [3.68, 51.2], [3.86, 54.9], [3.12, 57.31],
  [2.125, 61.96], [2.14, 64.2], [3.91, 66.8], [2.97, 69.48], [3.41, 73.62], [3.44, 77.88], [2.32, 81.1], [2.21, 84.45],
  [3.86, 88.41], [3.89, 91.29], [2.67, 96.03], [2.69, 98.92], [4.1, 100.63], [4.84, 102.31],
];

const LURCHES = [12, 51.6, 79];
const SPEED = { walk: 3.19, sprint: 5.8, brace: 1.43 };
const EYE = 1.626;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const towards = (value, target, step) => (Math.abs(target - value) <= step ? target : value + Math.sign(target - value) * step);
const lerpAngle = (a, b, t) => {
  const d = ((((b - a) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
  return a + d * t;
};

function createRun({ mode = "clock" } = {}) {
  const total = mode === "lastCall" ? RUN.lastCall : RUN.time;
  return {
    mode,
    free: mode === "free",
    total,
    phase: "play",
    // The run's own clock (the gate's needle swings by it) and the time
    // since the link opened; `left` is the time before the hymn.
    clock: 0,
    elapsed: 0,
    left: total,
    pressure: 0,
    line: 0,
    gate: 0,
    gearStep: 0,
    gatePush: false,
    gearWait: 0,
    give: 0,
    saved: false,
    marks: new Set(),
    action: "",
    warning: 0,
    shake: 0,
    shock: 0,
    harmWait: 0,
    damage: 0,
    sidestep: [0, 0],
    velocity: [0, 0],
    stamina: 1,
    fatigue: false,
    running: false,
    grip: false,
    blackoutAt: -10,
    assist: 0,
    footsteps: 0,
    bounce: 0,
    stuck: 0,
    progress: 0,
    where: [RUN.start.x, RUN.start.z],
    notice: null,
    subtitle: null,
    guideHeld: 0,
    guideStep: 1,
    seed: 0x2f6e2b1,
  };
}

const mark = (run, name) => {
  if (run.marks.has(name)) return false;
  run.marks.add(name);
  return true;
};

function random(run) {
  run.seed = (Math.imul(run.seed, 1664525) + 1013904223) >>> 0;
  return run.seed / 4294967296;
}

const sound = (key, db, rate = 1, at = null) => (at ? { sound: key, db, rate, at } : { sound: key, db, rate });

function notice(run, events, text, seconds) {
  run.notice = { text, until: run.clock + seconds };
  events.push({ notice: text, seconds });
}

function say(run, events, key) {
  const voice = VOICES[key];
  run.subtitle = { key, words: voice.words, until: run.clock + voice.seconds };
  events.push({ say: key, words: voice.words, seconds: voice.seconds });
}

// What the player should do next and whether it is in reach (update_goal).
function goal(run, [x, z]) {
  const s = -z;
  let target;
  if (run.pressure < 0.999) target = "valve";
  else if (!run.saved && s > 40 && s < 51 && Math.hypot(x - STATIONS.falls[0], z - STATIONS.falls[2]) < 6.4) target = "line";
  else if (run.gate < 0.999) target = "gate";
  else target = "john";
  const text = {
    valve: ["Stop the steam", "Turn the red valve", STATIONS.wheel],
    line: ["Free the passenger  ·  Optional", "Cut the line", STATIONS.falls],
    gate: ["Open the promenade gate", run.free ? "Lift the latch" : "Catch the latch", STATIONS.gate],
    john: ["Find the purple scarf", "Give John the letter", STATIONS.hume],
  }[target];
  const [objective, prompt, destination] = text;
  const meters = Math.hypot(x - destination[0], z - destination[2]);
  const action = meters < (target === "john" ? 2.24 : 2.07) ? target : "";
  const catching = target === "gate" && action === "gate" && !run.free && !run.gatePush;
  const hold = { valve: run.pressure, gate: run.gate, line: run.line, john: run.give }[action] ?? 0;
  return { target, objective, prompt, destination, meters, action, catching, hold };
}

// Where the gate's needle is, 0 to 1; the gold band is 0.5 ± 0.196.
const meter = (run) => 0.5 + 0.5 * Math.sin(run.clock * 3.48);

// Pressing use (attempt): the gate's latch is caught on a press.
function press(run) {
  if (run.phase !== "play") return [];
  const events = [];
  const g = goal(run, run.where);
  if (g.catching && run.gearWait <= 0) {
    run.gearWait = 0.24;
    if (Math.abs(meter(run) - 0.5) <= 0.196) {
      run.gearStep += 1;
      events.push(sound("hit", -9, 1.6, STATIONS.gate), sound("signal", -12, 1 + run.gearStep * 0.25));
      run.gate = 0.337 * run.gearStep;
      if (run.gearStep >= 2) run.gatePush = true;
    } else {
      events.push(sound("hit", -9, 0.862, STATIONS.gate));
      notice(run, events, "Wait for the needle to reach the gold band", 1.32);
      run.shake = 0.24;
      if (!run.free) run.left = Math.max(0.01, run.left - 1.25);
    }
  } else if (g.catching) {
    // Too soon after the last try.
  } else if (g.action === "valve" && run.pressure < 0.999) events.push(sound("gear", -8, 1, STATIONS.wheel));
  else if (g.action === "line") events.push(sound("gear", -10, 1.71, STATIONS.falls));
  else if (g.action === "john") events.push(sound("paper", -11));
  else if (g.action === "" && run.assist <= 0) {
    run.assist = 4;
    events.push(sound("signal", -16, 1.5));
  }
  return events;
}

// The signal (choose "assist", Q): its tone, and the marker grows.
function signal(run) {
  if (run.phase !== "play") return [];
  run.assist = 4;
  return [sound("signal", -16, 1.5)];
}

// The link opens on the deck (go).
function start(run, { button = "Q" } = {}) {
  run.assist = 5.8;
  const events = [{ stop: "wireless" }, sound("shift", -9, 1.24), sound("calls", -10, 1.02, [0.44, 1, -8.47])];
  notice(run, events, run.free ? `Hold ${button} to follow the signal, or walk freely` : "PORT SIDE    /    Go forward with the sea on your left", 5);
  return events;
}

// Where the run lets a person stand (world.gd collide): the port deck
// between the rail and the deckhouses, and not past the steam or the gate
// until they are dealt with.
function barrier(run, [x, z]) {
  let s = clamp(-z, 1.25, 116.9);
  if (run.pressure < 0.998) s = Math.min(s, 27.86);
  if (run.gate < 0.997) s = Math.min(s, 67.21);
  return [clamp(x, 0.47, 10.18), -s];
}

const moveLength = (move) => Math.hypot(move?.[0] ?? 0, move?.[1] ?? 0);

function sprinting(run, input) {
  return Boolean(input.run) && !run.fatigue && moveLength(input.move) > 0.1 && !input.brace;
}

function speedFor(run, input) {
  if (input.brace) return SPEED.brace;
  return sprinting(run, input) ? SPEED.sprint : SPEED.walk;
}

function hit(run, events, cost, reason) {
  if (run.grip || run.harmWait > 0) return;
  run.shake = 1;
  run.shock = 0.94;
  run.harmWait = 1.56;
  run.damage += cost;
  if (!run.free) run.left = Math.max(0, run.left - cost);
  notice(run, events, run.free ? reason : `${reason}    −${Math.floor(cost)} s`, 1.86);
  events.push(sound("hit", -6, 0.76));
}

function lurch(run, events) {
  const s = -run.where[1];
  run.shake = run.grip ? 0.38 : 1;
  if (s > 77 && run.blackoutAt < 0) {
    run.blackoutAt = run.elapsed;
    events.push(sound("scream", -11, 0.77, [-3.8, 1, -85.4]), sound("signal", -12, 1.24));
    run.assist = 7.37;
  }
  events.push(sound("hit", -8, 0.62));
  if (run.grip) notice(run, events, "Footing held", 1.38);
  else {
    run.sidestep = [-2.42, 2.88];
    hit(run, events, 4, "Thrown off balance");
  }
}

// What happens along the deck (event_track). `world` holds what the
// crowd is doing: runners drawn near the player and the trunks that have
// started to slide.
function track(run, dt, world, events) {
  const [x, z] = run.where;
  const s = -z;
  if (s >= 6.7 && mark(run, "steward")) say(run, events, "steward");
  if (s >= 10.6 && mark(run, "valve_help")) run.assist = 2.32;
  if (s >= 24.54 && mark(run, "steel1")) events.push(sound("calls", -10, 0.81, [0.68, 1.54, -29]));
  if (s >= 32 && mark(run, "crash")) events.push(sound("scream", -12, 0.86, [3, 2.35, -39]), sound("cry", -4, 1, [4.7, 1.5, -47.8]));
  if (s >= 39 && mark(run, "plea")) {
    say(run, events, "plea");
    run.assist = 4.71;
  }
  if (s >= 58 && mark(run, "latch")) say(run, events, "gate");
  if (s >= 68.45 && mark(run, "more")) events.push(sound("scream", -14, 1, [-0.27, 1.97, -75]));
  if (s >= 74 && mark(run, "purple")) {
    say(run, events, "hurry");
    run.assist = 4.35;
  }
  if (s >= 86 && mark(run, "cry2")) events.push(sound("cry", -6, 0.92, [2, 1.34, -94]));
  if (s >= 98.4 && mark(run, "quiet")) {
    run.assist = 3;
    notice(run, events, "John Law Hume    /    Violin", 2);
  }
  if (s > 107 && mark(run, "turn")) notice(run, events, "Look back towards the first class entrance", 3.12);
  for (const k of LURCHES) {
    if (s >= k && mark(run, `lurch${k}`)) {
      events.push(sound("steel", -8, 1 + k * 0.001));
      run.warning = 2.62;
    }
  }
  if (run.warning > 0) {
    run.warning = Math.max(0, run.warning - dt);
    if (run.warning <= 0) lurch(run, events);
  }
  if (!run.free && run.left < 22 && mark(run, "late")) {
    events.push(sound("signal", -12, 0.82));
    notice(run, events, "The waltz is ending", 2);
  }
  if (!run.free && run.left < 9 && mark(run, "urgent")) events.push(sound("signal", -10, 1.24));
  for (const trunk of world.trunks ?? []) {
    if (!(trunk.life >= 0)) continue;
    const at = [trunk.x, 0.3, trunk.z];
    if (trunk.life > 2.65) {
      if (mark(run, `slid${trunk.i}`)) events.push(sound("hit", -10, 1.18 + trunk.i * 0.085, at));
      continue;
    }
    if (trunk.life < 0.55 && mark(run, `moving${trunk.i}`)) events.push(sound("gear", -18, 1.31, at));
    if (Math.abs(-trunk.z - s) < 0.62 && Math.abs(trunk.x - x) < 0.84) {
      hit(run, events, 3, "Loose luggage");
      if (!run.grip) run.sidestep = [-1.37, 1.94];
    }
  }
  if (run.elapsed > 12 && mark(run, "crowd_loop")) events.push(sound("calls", -12, 1.12, [2, 1.24, -36.6]));
  const second = Math.floor(run.elapsed);
  if (second % 17 === 12 && mark(run, `metals${second}`)) events.push(sound("steel", -16, 0.73 + (run.elapsed % 0.61)));
  for (const runner of world.runners ?? []) {
    if (Math.hypot(runner.x - x, runner.z - z) < 1.85 && mark(run, `run${runner.i}`)) {
      events.push(sound("boot2", -13, 0.87, [runner.x, 0, runner.z]));
      break;
    }
  }
}

// Holding use at a station (interact).
function interact(run, input, dt, g, events) {
  run.gearWait = Math.max(0, run.gearWait - dt);
  const use = Boolean(input.use);
  if (g.action === "valve" && use) {
    run.pressure = Math.min(1, run.pressure + dt / 2.14);
    if (run.pressure >= 0.999 && mark(run, "off")) {
      run.pressure = 1;
      events.push(sound("hit", -8, 0.61, STATIONS.wheel), sound("crossing", -8));
      run.assist = 3;
      notice(run, events, "Steam isolated    /    Keep moving", 2);
    }
  }
  if (g.action === "line" && use) {
    run.line = Math.min(1, run.line + dt / 2.38);
    if (run.line >= 0.999 && mark(run, "rescued")) {
      run.saved = true;
      if (!run.free) run.left += 14;
      events.push(sound("crossing", -7, 1.12));
      notice(run, events, run.free ? "Line cut    /    He’s free" : "Line cut    /    He’s free    +14 s", 3.2);
      run.assist = 3;
    }
  }
  if ((g.action === "gate" && run.free && use) || run.gatePush) {
    run.gate = Math.min(1, run.gate + dt * (run.free ? 0.53 : 0.89));
    if (run.gate >= 0.999 && mark(run, "opened")) {
      run.gate = 1;
      run.gatePush = false;
      events.push(sound("gear", -9, 0.85, STATIONS.gate), sound("crossing", -8, 1.28));
      run.assist = 3.5;
      notice(run, events, "Passage clear    /    Follow the waltz", 2.5);
    }
  }
  if (g.action === "john" && use) {
    run.give += dt / 0.89;
    if (run.give >= 1) {
      run.give = 1;
      run.phase = "delivered";
      events.push({ end: "delivered" });
    }
  } else if (run.give > 0) run.give = Math.max(0, run.give - dt * 1.32);
}

const progress = (run, s) => clamp(Math.max((s - 2) / 115, (1 - run.left / run.total) * 0.95), 0, 1);

// One frame of the run (gameplay). `input`: { use, brace, move, run, where,
// moved } — `where` is the player's place after this frame's walk, `moved`
// how far the walk went.
function step(run, input, dt, world = {}) {
  if (run.phase !== "play") return [];
  const events = [];
  if (input.where) run.where = [input.where[0], input.where[1]];
  run.clock += dt;
  run.elapsed += dt;
  run.assist = Math.max(0, run.assist - dt);
  run.shock = towards(run.shock, 0, dt * 1.41);
  run.shake = towards(run.shake, 0, dt * 0.89);
  if (!run.free) run.left = Math.max(0, run.left - dt);
  const s = -run.where[1];
  run.progress = progress(run, s);
  if (run.left <= 0) {
    run.phase = "lost";
    events.push({ end: "lost" });
    return events;
  }
  run.grip = Boolean(input.brace);
  run.harmWait = Math.max(0, run.harmWait - dt);
  const moved = input.moved ?? 0;
  run.footsteps += moved;
  run.bounce += moved * 3.71;
  if (run.footsteps > 0.79) {
    run.footsteps = 0;
    events.push(sound(`boot${Math.floor(random(run) * 4)}`, run.running ? -12.4 : -15, 0.91 + random(run) * 0.161));
  }
  if ((s > 116.1 || (s < 1.78 && run.elapsed > 4)) && mark(run, "boundary")) notice(run, events, "Follow the gold signal back to the band", 3);
  if (moveLength(input.move) > 0.6 && moved < dt * 0.11) {
    run.stuck += dt;
    if (run.stuck > 1.8 && run.action === "") {
      run.assist = 3;
      if (!run.notice || run.notice.until <= run.clock) notice(run, events, "Move sideways to clear the obstruction", 2);
    }
  } else run.stuck = 0;
  track(run, dt, world, events);
  const age = run.elapsed - run.blackoutAt;
  if (run.blackoutAt >= 0 && age > 1.53 && age < 9 && mark(run, "dark")) {
    notice(run, events, "Lights out    /    Follow the sound of the strings", 2.94);
    events.push(sound("wash", -18, 1.25, [-2.7, 0.8, -84.7]));
  }
  const g = goal(run, run.where);
  run.action = g.action;
  interact(run, input, dt, g, events);
  return events;
}

// The lamps' failing after the last lurch: 0 to 0.974 over nine seconds.
function blackout(run, { calm = false } = {}) {
  const age = run.elapsed - run.blackoutAt;
  if (run.blackoutAt < 0 || age >= 9) return 0;
  return smoothstep(0, 0.54, age) * (1 - smoothstep(4.92, 8.91, age)) * (calm ? 0.64 : 0.974);
}

// The signal in Untimed (passage.gd guide and track): the course's next
// legs, the heading toward a point 6 m along them and the step toward the
// next leg in the view's frame. Null outside Untimed.
function guide(run, [x, z], { yaw = 0, pitch = 0, dt = 0 } = {}) {
  if (!run.free) return null;
  const s = -z;
  const g = goal(run, [x, z]);
  let end = run.pressure < 1 ? 6 : run.gate < 1 ? 18 : COURSE.length - 1;
  if (g.action === "line") end = 11;
  let step = clamp(run.guideStep, 1, end);
  while (step > 1 && COURSE[step - 1][1] > s + 0.43) step -= 1;
  while (step < end && (COURSE[step][1] < s - 0.13 || Math.hypot(COURSE[step][0] - x, COURSE[step][1] - s) < 0.35)) step += 1;
  run.guideStep = step;
  const path = [[x, s]];
  let last = [x, s];
  let length = 0;
  for (let j = step; j <= end; j += 1) {
    length += Math.hypot(COURSE[j][0] - last[0], COURSE[j][1] - last[1]);
    path.push(COURSE[j]);
    if (length > 14) break;
    last = COURSE[j];
  }
  const destination = [g.destination[0], -g.destination[2]];
  if (length <= 14) path.push(destination);
  const sample = (at) => {
    for (let k = 1; k < path.length; k += 1) {
      const [a, b] = [path[k - 1], path[k]];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (at < l) return [a[0] + ((b[0] - a[0]) * at) / Math.max(1e-4, l), a[1] + ((b[1] - a[1]) * at) / Math.max(1e-4, l)];
      at -= l;
    }
    return path[path.length - 1];
  };
  const close = g.meters < 5.6;
  const target = close ? destination : sample(6);
  const heading = Math.atan2(-(target[0] - x), target[1] - s);
  const nextYaw = lerpAngle(yaw, heading, Math.min(1, dt * 4.2));
  const wantPitch = close ? Math.atan2(g.destination[1] - 1.6, Math.max(1.54, g.meters)) : -0.053;
  const nextPitch = pitch + (wantPitch - pitch) * Math.min(1, dt * 3.9);
  if (g.action !== "") return { move: [0, 0], yaw: nextYaw, pitch: nextPitch };
  let next = path[1] ?? destination;
  if (Math.hypot(next[0] - x, next[1] - s) < 0.38 && [6, 18, 29].includes(step)) next = destination;
  const dx = next[0] - x;
  const ds = next[1] - s;
  const l = Math.hypot(dx, ds) || 1;
  const [ux, us] = [dx / l, ds / l];
  // Into the view's frame: x to starboard of the view, y forward.
  const c = Math.cos(nextYaw), n = Math.sin(nextYaw);
  return { move: [ux * c + us * n, -ux * n + us * c], yaw: nextYaw, pitch: nextPitch };
}

// The player's step this frame (gameplay's movement): sprinting and
// stamina, bracing, the speed easing toward what the stick asks, and the
// shove of a lurch or a trunk dying away. `view` is { yaw, pitch }; returns
// the step along x and z and the view after the signal has steered it.
function move(run, input, dt, view = { yaw: 0, pitch: 0 }) {
  let { yaw, pitch } = view;
  let stick = [input.move?.[0] ?? 0, input.move?.[1] ?? 0];
  run.guideHeld = input.guide && run.free ? run.guideHeld + dt : 0;
  if (run.guideHeld > 0.24) {
    const steer = guide(run, input.where ?? run.where, { yaw, pitch, dt });
    if (steer) {
      yaw = steer.yaw;
      pitch = steer.pitch;
      if (moveLength(stick) < 0.11) stick = steer.move;
    }
  }
  const length = moveLength(stick);
  if (length > 1) stick = [stick[0] / length, stick[1] / length];
  const running = sprinting(run, { ...input, move: stick });
  if (running) {
    run.stamina -= dt * 0.112;
    if (run.stamina <= 0) {
      run.stamina = 0;
      run.fatigue = true;
    }
  } else {
    run.stamina = Math.min(1, run.stamina + dt * 0.164);
    if (run.stamina > 0.35) run.fatigue = false;
  }
  run.running = running;
  const speed = input.brace ? SPEED.brace : running ? SPEED.sprint : SPEED.walk;
  const c = Math.cos(yaw), n = Math.sin(yaw);
  const want = [(stick[0] * c - stick[1] * n) * speed, -(stick[0] * n + stick[1] * c) * speed];
  const rate = dt * (moveLength(stick) > 0.04 ? 16.2 : 24.1);
  const [vx, vz] = run.velocity;
  const dvx = want[0] - vx, dvz = want[1] - vz;
  const dv = Math.hypot(dvx, dvz);
  run.velocity = dv <= rate ? want : [vx + (dvx / dv) * rate, vz + (dvz / dv) * rate];
  const [sx, sz] = run.sidestep;
  const sl = Math.hypot(sx, sz);
  const decay = dt * 4.84;
  run.sidestep = sl <= decay ? [0, 0] : [sx - (sx / sl) * decay, sz - (sz / sl) * decay];
  return { dx: (run.velocity[0] + run.sidestep[0]) * dt, dz: (run.velocity[1] + run.sidestep[1]) * dt, yaw, pitch };
}

// The camera on the player (aim): the step's rise and fall, crouching to
// brace, the jolt of a hit, the list as the run goes on, and a wider view
// at a sprint. Reduced motion keeps only the crouch.
function cameraOffsets(run, { calm = false } = {}) {
  const crouch = run.grip ? 0.18 : 0;
  if (calm) return { y: EYE - crouch, pitch: 0, yaw: 0, roll: 0, fov: 66 };
  const t = run.clock;
  const sw = run.shake;
  const speed = Math.hypot(...run.velocity);
  const dy = 0.046 * Math.sin(run.bounce * 2) * Math.min(1, speed * 0.4);
  return {
    y: EYE + dy - crouch + sw * 0.056 * Math.sin(54 * t),
    pitch: sw * 0.018 * Math.sin(t * 41),
    yaw: sw * 0.013 * Math.cos(t * 28),
    roll: -0.019 - 0.048 * run.progress + sw * 0.033 * Math.sin(t * 21) + 0.008 * Math.sin(run.bounce),
    fov: 66 + Math.max(0, speed - 3.1) * 1.45,
  };
}

module.exports = {
  COURSE,
  RUN,
  STATIONS,
  VOICES,
  barrier,
  blackout,
  cameraOffsets,
  createRun,
  goal,
  guide,
  meter,
  move,
  press,
  progress,
  signal,
  speedFor,
  start,
  step,
};
