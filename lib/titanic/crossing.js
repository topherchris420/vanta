// The crossing as a story (games/folio/game/main.gd): the brief's fly-in
// with the mission, the run along the port boat deck, the letter, the
// quiet beat, the hymn and the return to the lab with its six notes; or,
// if the hymn begins first, the run lost. Pure, so it is checked in node:
// it moves the player (an object it is given, { x, z, yaw, pitch }) on the
// walk grid, keeps the run (lib/titanic/run.js) and the crowd
// (lib/titanic/crowd.js), and tells the mixer (lib/titanic/sound.js) what
// to play. lib/titanic/game.js draws what it says.

const runLib = require("./run");
const crowdLib = require("./crowd");
const walking = require("./walk");
const { JOHN, SCENE, briefShot } = require("./band");
const { bandPan } = require("./sound");
const { lampLevel } = require("./props");

const { RUN, STATIONS, VOICES, barrier, blackout, createRun, goal, meter, move, press, signal, start, step } = runLib;
const { advanceCrowd, bodies, createCrowd, crowdWorld, shove } = crowdLib;

// The run is set at 2:03 a.m., 8580 s after the walk's 11:40 p.m.
const SKY_OFFSET = 8580;
// The brief (brief_shot): the mission, the wireless picked up, the shift
// as the link opens, and the deck.
const BRIEF = { mission: 0.68, wireless: 4.26, shift: 10.8, go: 12.97 };
// The lab (chime): the sixth's six notes, G3 C4 E4 G4 C5 D5 as ratios of
// D5; the last answers by itself at 5.02 s, and 1-6-1-2 gets a reply.
const CHIMES = { ratios: [0.33370996, 0.44544936, 0.56123102, 0.6674199, 0.89089871, 1], answer: 5.02, reply: "1612" };
const BRACE_WARNING = 2.62;

const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const lerpAngle = (a, b, t) => {
  const d = ((((b - a) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
  return a + d * t;
};
const zoneOf = (s) => (s < 44 ? "2ND CLASS" : s < 69 ? "AMIDSHIPS" : "1ST CLASS");

function createCrossing({ mixer, player, walkGrid = null, passage = "clock", best = 0, onBest = () => {}, calm = () => false } = {}) {
  const session = {
    passage,
    phase: "brief",
    time: 0,
    held: false,
    run: createRun({ mode: passage }),
    crowd: createCrowd(),
    world: null,
    best,
    johnYaw: JOHN.yaw,
    caption: null,
    tones: CHIMES.ratios.map(() => -1),
    sequence: "",
    reply: -1,
    cues: new Set(),
    voice: null,
    braceHeld: false,
  };
  // Where the crowd is now; runners step round what stands on the deck
  // (world.gd's blocks), to the nearest open place on the walk grid.
  const look = () => {
    const world = crowdWorld(session.crowd, { saved: session.run.saved, progress: session.run.progress });
    if (walkGrid) {
      for (const runner of world.runners) [runner.x, runner.z] = walking.nearestOpen(walkGrid, [runner.x, runner.z]) ?? [runner.x, runner.z];
    }
    session.world = world;
  };
  look();

  const once = (name) => {
    if (session.cues.has(name)) return false;
    session.cues.add(name);
    return true;
  };

  const caption = (key) => {
    session.caption = { words: VOICES[key].words, until: session.time + VOICES[key].seconds };
  };

  const enter = (phase) => {
    session.phase = phase;
    session.time = 0;
    session.caption = null;
    mixer.enter(phase);
  };

  const deliver = () => {
    mixer.stopAll();
    session.johnYaw = JOHN.yaw;
    enter("letter");
    const { run } = session;
    if (!run.free && (session.best <= 0 || run.elapsed < session.best)) {
      session.best = run.elapsed;
      onBest(session.best);
    }
  };

  const fail = () => {
    mixer.stopAll();
    mixer.one("steel", { db: -16, rate: 0.74 });
    enter("lost");
  };

  // What the run asks for, played.
  const perform = (events) => {
    for (const event of events) {
      if (event.sound) {
        const options = { db: event.db, rate: event.rate };
        if (event.at) options.at = event.at;
        mixer.one(event.sound, options);
      } else if (event.say) {
        session.voice?.stop();
        session.voice = mixer.say(event.say);
      } else if (event.stop) mixer.silence(event.stop);
      else if (event.end === "delivered") deliver();
      else if (event.end === "lost") fail();
    }
  };

  // The link opens on the deck (go).
  const go = () => {
    if (session.phase !== "brief") return;
    session.voice?.stop();
    session.voice = null;
    enter("run");
    perform(start(session.run, { button: "Q" }));
  };

  const back = () => {
    mixer.stopAll();
    enter("return");
    session.tones = CHIMES.ratios.map(() => -1);
    session.sequence = "";
    session.reply = -1;
    mixer.one("lab", { db: -2 });
    session.voice = mixer.say("return");
    caption("return");
  };

  const briefTick = () => {
    const t = session.time;
    if (t >= BRIEF.mission && once("mission")) {
      session.voice = mixer.say("mission");
      caption("mission");
    }
    if (t > BRIEF.wireless && once("wireless")) mixer.one("wireless", { db: -19.4, loop: true });
    if (t > BRIEF.shift && once("shift")) mixer.one("shift", { db: -9, rate: 0.81 });
    if (t > BRIEF.go) go();
  };

  const runTick = (dt, input) => {
    const { run } = session;
    const brace = Boolean(input.brace || session.braceHeld);
    const stick = input.move ?? [0, 0];
    const step_ = move(run, { move: stick, run: input.run, brace, guide: input.guide, where: [player.x, player.z] }, dt, { yaw: player.yaw, pitch: player.pitch });
    player.yaw = step_.yaw;
    player.pitch = step_.pitch;
    const from = [player.x, player.z];
    const slide = (at, by) => (walkGrid ? walking.walk(walkGrid, at, by) : [at[0] + by[0], at[1] + by[1]]);
    let at = barrier(run, slide(from, [step_.dx, step_.dz]));
    const pushed = barrier(run, shove(at, bodies(session.world)));
    at = slide(at, [pushed[0] - at[0], pushed[1] - at[1]]);
    [player.x, player.z] = at;
    advanceCrowd(session.crowd, dt, { eyeZ: player.z, saved: run.saved });
    look();
    perform(step(run, { use: input.use, brace, move: stick, run: input.run, where: at, moved: Math.hypot(at[0] - from[0], at[1] - from[1]) }, dt, session.world));
    // John turns to someone close beside him (update_ship).
    if (session.phase === "run") {
      const vx = player.x - JOHN.position[0];
      const vz = player.z - JOHN.position[2];
      if (vx * vx + vz * vz < 11) session.johnYaw = lerpAngle(session.johnYaw, Math.atan2(-vx, -vz), Math.min(1, dt * 2));
    }
  };

  Object.assign(session, {
    // Start the crossing (and rewind it): a new run, the crowd and the
    // deck as they were, the player at the forward end of the port deck.
    begin({ passage: next = session.passage } = {}) {
      mixer.stopAll();
      session.passage = next;
      session.run = createRun({ mode: next });
      session.crowd = createCrowd();
      look();
      session.cues = new Set();
      session.voice = null;
      session.johnYaw = JOHN.yaw;
      session.braceHeld = false;
      session.reply = -1;
      Object.assign(player, { x: RUN.start.x, z: RUN.start.z, yaw: RUN.start.yaw, pitch: RUN.start.pitch });
      enter("brief");
      mixer.one("crossing", { db: -3 });
    },
    skip: go,
    // For checks: go straight to a phase, as the story would enter it, at
    // `time` seconds into it.
    jump(phase, time = 0) {
      if (phase === "brief") session.begin();
      else if (phase === "run") {
        if (session.phase === "brief") go();
        else enter("run");
      } else if (phase === "letter") deliver();
      else if (phase === "lost") fail();
      else if (phase === "return") back();
      else enter(phase);
      session.time = time;
    },
    // The use key going down: the gate's latch is caught on a press.
    press() {
      if (session.phase === "run") perform(press(session.run));
    },
    brace(held) {
      session.braceHeld = Boolean(held);
    },
    // Q: the signal's tone, and the marker grows for a while.
    signal() {
      if (session.phase === "run") perform(signal(session.run));
    },
    // Return to lab, from the hymn.
    home() {
      if (session.phase === "hymn") back();
    },
    chime(i) {
      if (session.phase !== "return" || !(i >= 0 && i < CHIMES.ratios.length)) return;
      mixer.one("sixth", { db: -3.6, rate: CHIMES.ratios[i] });
      session.tones[i] = session.time;
      session.sequence = (session.sequence + String(i + 1)).slice(-4);
      if (session.sequence === CHIMES.reply) {
        session.reply = session.time;
        mixer.one("crossing", { db: -9, rate: 0.82 });
      }
    },
    // From the letter to the quiet beat on John's face.
    proceed() {
      if (session.phase === "letter") enter("quiet");
    },
    tick(dt, input = {}) {
      if (session.held) return;
      session.time += dt;
      const { phase } = session;
      if (phase === "brief" || phase === "hymn") {
        // The crowd carries on; the trunks wait for the player.
        advanceCrowd(session.crowd, dt, { eyeZ: null, saved: session.run.saved });
        look();
      }
      if (phase === "brief") briefTick();
      else if (phase === "run") runTick(dt, input);
      else if (phase === "quiet" && session.time >= SCENE.quiet) enter("hymn");
      else if (phase === "hymn" && session.time >= SCENE.hymn) back();
      else if (phase === "return" && session.time >= CHIMES.answer && once("answer")) session.chime(5);
    },
    // How the deck lamps burn: dipping under a blow, failing in the
    // blackout, fading as the hymn ends.
    lampLevel() {
      if (session.phase === "run") return lampLevel({ blackout: blackout(session.run, { calm: calm() }), shake: session.run.shake });
      if (session.phase === "hymn") return lampLevel({ ending: smoothstep(42, 62, session.time) });
      return 1;
    },
    get calm() {
      return Boolean(calm());
    },
    // The camera in the brief.
    briefShot: () => briefShot(session.time),
    // What the mixer needs this frame.
    mix() {
      const { run } = session;
      const hume = [STATIONS.hume[0], STATIONS.hume[2]];
      return {
        time: session.time,
        s: -player.z,
        progress: run.progress,
        left: run.left,
        pressure: run.pressure,
        shock: run.shock,
        bandDistance: Math.hypot(player.x - hume[0], player.z - hume[1]),
        pan: bandPan(player.yaw, [player.x, player.z], hume),
      };
    },
    // What the page shows.
    hud() {
      const { run } = session;
      const g = goal(run, [player.x, player.z]);
      const live = (line, now) => (line && line.until > now ? line : null);
      const said = live(session.caption, session.time)?.words ?? (session.phase === "run" ? live(run.subtitle, run.clock)?.words : null) ?? null;
      return {
        phase: session.phase,
        passage: session.passage,
        free: run.free,
        time: session.time,
        left: run.left,
        total: run.total,
        elapsed: run.elapsed,
        objective: g.objective,
        prompt: g.prompt,
        action: g.action,
        hold: g.hold,
        catching: g.catching,
        meter: meter(run),
        gearStep: run.gearStep,
        destination: g.destination,
        meters: g.meters,
        notice: session.phase === "run" ? live(run.notice, run.clock)?.text ?? null : null,
        subtitle: said,
        stamina: run.stamina,
        fatigue: run.fatigue,
        grip: run.grip,
        braceCue: run.warning > 0 ? run.warning / BRACE_WARNING : 0,
        zone: zoneOf(-player.z),
        s: -player.z,
        pressure: run.pressure,
        assist: run.assist,
        saved: run.saved,
        best: session.best,
        tones: session.tones.map((at) => (at < 0 ? null : session.time - at)),
        reply: session.reply < 0 ? null : session.time - session.reply,
      };
    },
  });
  return session;
}

module.exports = { BRIEF, CHIMES, SKY_OFFSET, createCrossing };
