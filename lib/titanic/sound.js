// The deck's sound, mixed as A Name in October mixes it
// (games/folio/game/soundscape.gd and main.gd): the wind and the sea under
// everything, the crowd, the band's waltz as you walk toward it, the paper
// and the signal when the letter is given, and the hymn. In the run, also
// the voices, the sounds placed about the deck, the pulse of the clock and
// the steam from the valve.
//
// Levels are in decibels; a bed that the phase does not name fades out at
// the same 21 dB a second the folio's mix moves at, and stops.

// The free walk's sounds, and the run's.
const WALK_KEYS = ["wind", "wash", "crowd", "waltz", "hymn", "paper", "signal"];
const RUN_KEYS = [
  "steward", "plea", "gate", "hurry", "mission", "return", "lab", "sixth", "crossing", "shift", "calls", "scream",
  "cry", "hit", "gear", "steel", "steam", "boot0", "boot1", "boot2", "boot3", "wireless", "pulse",
];
const KEYS = [...WALK_KEYS, ...RUN_KEYS];

// Beds loop. The band's music is heard from the band, panned and by distance.
// In the brief and the run the sea and the crowd play at ocean()'s rates;
// the steam is heard from the valve.
const BEDS = {
  wind: { rate: 1 },
  wash: { rate: 0.85, ocean: 0.82 },
  crowd: { rate: 0.94, ocean: 0.97 },
  waltz: { rate: 1, band: true },
  hymn: { rate: 1 },
  pulse: { rate: 1 },
  steam: { rate: 0.99, start: -14, at: [3.75, 0.8, -28.27] },
};
const OCEAN = new Set(["brief", "run"]);
const bedRate = (key, phase) => (OCEAN.has(phase) && BEDS[key].ocean) || BEDS[key].rate;

const RATE_DB = 21;
const SILENT_DB = -80;
const GONE_DB = -60;

const gain = (db) => 10 ** (db / 20);
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const lerp = (a, b, t) => a + (b - a) * t;

// The band, as heard from the deck: -6 dB within 3 m of it, falling off as
// distance doubles, to -60 dB.
const bandDb = (distance) => Math.max(GONE_DB, -6 - 20 * Math.log10(Math.max(distance, 3) / 3));

// Where the band sits left or right of the view (yaw 0 looks along -Z), at
// most 0.6 either way so it never leaves one ear.
const BAND_PAN = 0.6;
function bandPan(yaw, from, to) {
  const dx = to[0] - from[0];
  const dz = to[1] - from[1];
  const length = Math.hypot(dx, dz);
  if (length < 1e-6) return 0;
  const right = Math.cos(yaw) * dx - Math.sin(yaw) * dz;
  return BAND_PAN * (right / length);
}

// A sound placed on the deck, as Godot's AudioStreamPlayer3D hears it:
// full within 4.4 m, falling 6 dB as distance doubles, never above -1 dB,
// and silent past 38 m (null).
const PLACED = { unit: 4.4, reach: 38, ceiling: -1 };
function placedDb(db, distance) {
  if (distance > PLACED.reach) return null;
  return Math.min(PLACED.ceiling, db + 20 * Math.log10(PLACED.unit / Math.max(distance, 1e-6)));
}

// The air the run's waltz comes through (the "Deck strings" bus): a low-pass
// that opens from 3250 Hz far off to 17160 Hz within 5 m of the band, and
// closes by nearly half under a blow; panned 0.61 of the way to the band's
// side, a little more than half that far off. `side` is -1 (left) to 1.
const AIR = { brief: 2910, open: 20000, rate: 21430, panRate: 6.7, q: 20 * Math.log10(0.23), flat: 20 * Math.log10(Math.SQRT1_2) };
function waltzAir({ distance = Infinity, side = 0, shock = 0 } = {}) {
  const near = 1 - smoothstep(5, 89, distance);
  return { cutoff: lerp(3250, 17160, near) * (1 - shock * 0.46), pan: 0.61 * side * (0.57 + 0.43 * near) };
}

const STEAM_DB = (pressure) => -11 - pressure * 21;

function bedLevels(phase, { time = 0, bandDistance = Infinity, s = 0, progress = 0, left = Infinity, pressure = 1, voice = false } = {}) {
  switch (phase) {
    case "walk":
      return { wind: -22, wash: -29, crowd: -28, waltz: bandDb(bandDistance) };
    case "brief":
      // ocean(): the beds start here and hold until the run.
      return { wind: -22, wash: -29, pulse: -27, crowd: -28, waltz: -29 };
    case "run": {
      // forward_mix: a voice ducks the crowd and the band.
      const duck = voice ? 5 : 0;
      const levels = {
        crowd: -15.3 + 2.4 * Math.sin(0.21 * s) - duck - 6.2 * smoothstep(79, 102, s),
        wind: -23.1 + progress * 3,
        wash: -27 + progress * 4,
        pulse: -30 + Math.max(0, 1 - left / 35) * 13,
        waltz: lerp(-18.7, -1.7, smoothstep(8, 98, s)) - duck * 0.9,
      };
      if (pressure < 0.998 && Math.abs(28 - s) < 16) levels.steam = STEAM_DB(pressure);
      return levels;
    }
    case "letter":
    case "quiet":
      return { wind: -30, wash: -33 };
    case "hymn":
      return { wind: -30, wash: -33, hymn: -2, crowd: -32 - time * 0.36 };
    case "end":
      return { wind: -29, wash: -32, crowd: -36, hymn: bandDb(bandDistance) };
    case "lost":
      return { hymn: -9 };
    // The ship survey (survey.gd start): a calm sea and the wind.
    case "survey":
      return { wind: -33, wash: -31 };
    default:
      return {};
  }
}

const CUES = { letter: [{ key: "paper", db: -6, rate: 1 }, { key: "signal", db: -14, rate: 0.89 }] };
const cues = (phase) => CUES[phase] ?? [];

function approach(current, target, dt, rate = RATE_DB) {
  const step = rate * dt;
  if (Math.abs(target - current) <= step) return target;
  return current + Math.sign(target - current) * step;
}

// The voices: the mission and the return a little under the rest.
const voiceDb = (key) => (key === "mission" || key === "return" ? -2 : 0.3);

// The mixer. No AudioContext is made until `listen()`, which a page calls
// from the player's first key or touch, as browsers require. `keys` are the
// sounds it loads (the free walk needs only its own).
function createMixer({ makeContext, load, keys = KEYS }) {
  let context = null;
  let master = null;
  let phase = "walk";
  let pending = [];
  let restartHymn = false;
  let muted = false;
  let voice = null;
  let ear = { position: [0, 0, 0], yaw: 0 };
  const air = { cutoff: AIR.open, pan: 0 };
  const buffers = new Map();
  const beds = new Map();
  const shots = new Set();
  const loops = new Map();

  const decode = async (key) => {
    try {
      buffers.set(key, await context.decodeAudioData(await load(key)));
    } catch {
      // A sound that will not load is left out.
    }
  };

  const halt = (source, nodes) => {
    try {
      source.stop();
    } catch {
      // Already stopped.
    }
    source.disconnect();
    for (const node of nodes) node.disconnect();
  };

  // Where a placed sound is heard from here: its level and its side.
  const hear = (db, at) => {
    if (!at) return { db, pan: 0 };
    const [x, y, z] = ear.position;
    const distance = Math.hypot(at[0] - x, at[1] - y, at[2] - z);
    return { db: placedDb(db, distance), pan: bandPan(ear.yaw, [x, z], [at[0], at[2]]) };
  };

  const stopBed = (key) => {
    const bed = beds.get(key);
    if (!bed) return;
    halt(bed.source, [bed.gain, bed.filter, bed.panner].filter(Boolean));
    beds.delete(key);
  };

  const shapeBed = (key, bed, band) => {
    const { db, pan } = hear(bed.db, BEDS[key].at);
    bed.gain.gain.setTargetAtTime(db === null ? 0 : gain(db), context.currentTime, 0.05);
    const side = BEDS[key].at ? pan : band ? bed.pan : 0;
    bed.panner.pan.setTargetAtTime(side, context.currentTime, 0.1);
    if (bed.filter) {
      const flowing = OCEAN.has(phase);
      bed.filter.frequency.setTargetAtTime(flowing ? air.cutoff : AIR.open, context.currentTime, 0.02);
      bed.filter.Q.value = flowing ? AIR.q : AIR.flat;
    }
  };

  const startBed = (key, db, offset, band, pan) => {
    const buffer = buffers.get(key);
    if (!buffer) return;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.playbackRate.value = bedRate(key, phase);
    const level = context.createGain();
    const panner = context.createStereoPanner();
    let filter = null;
    if (BEDS[key].band) {
      filter = context.createBiquadFilter();
      filter.type = "lowpass";
      const flowing = OCEAN.has(phase);
      filter.frequency.value = flowing ? air.cutoff : AIR.open;
      filter.Q.value = flowing ? AIR.q : AIR.flat;
      source.connect(level).connect(filter).connect(panner).connect(master);
    } else {
      source.connect(level).connect(panner).connect(master);
    }
    const start = BEDS[key].start ?? db;
    const heard = hear(start, BEDS[key].at);
    level.gain.value = heard.db === null ? 0 : gain(heard.db);
    panner.pan.value = BEDS[key].at ? heard.pan : band ? pan : 0;
    source.start(0, offset % (buffer.duration || Infinity));
    beds.set(key, { source, gain: level, panner, filter, db: start, pan });
  };

  const stopShot = (shot) => {
    if (!shot || !shots.has(shot)) return;
    shots.delete(shot);
    halt(shot.source, [shot.gain, shot.panner]);
    if (voice === shot) voice = null;
    if (loops.get(shot.key) === shot) loops.delete(shot.key);
  };

  const quiet = { stop() {} };

  // A sound once (or looping until silenced), placed on the deck when `at`
  // is given. A placed one-shot out of earshot does not start.
  const startShot = (key, { db = -9, rate = 1, at = null, loop = false } = {}) => {
    const buffer = context && buffers.get(key);
    if (!buffer) return null;
    const heard = hear(db, at);
    if (heard.db === null && !loop) return null;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = loop;
    source.playbackRate.value = rate;
    const level = context.createGain();
    level.gain.value = heard.db === null ? 0 : gain(heard.db);
    const panner = context.createStereoPanner();
    panner.pan.value = heard.pan;
    source.connect(level).connect(panner).connect(master);
    const shot = { key, source, gain: level, panner, db, at };
    source.onended = () => {
      if (!shots.has(shot)) return;
      shots.delete(shot);
      source.disconnect();
      level.disconnect();
      panner.disconnect();
      if (voice === shot) voice = null;
      if (loops.get(key) === shot) loops.delete(key);
    };
    shots.add(shot);
    source.start(0, 0);
    return shot;
  };

  const handle = (shot) => (shot ? { stop: () => stopShot(shot) } : quiet);

  return {
    KEYS: keys,
    get listening() {
      return Boolean(context);
    },
    // The AudioContext's state ("running" once the browser lets it sound),
    // or null before listening.
    get state() {
      return context ? context.state : null;
    },
    // Whether a voice is speaking.
    get speaking() {
      return Boolean(voice);
    },
    async listen() {
      if (!context) {
        context = makeContext();
        master = context.createGain();
        master.gain.value = muted ? 0 : 1;
        master.connect(context.destination);
        await Promise.all([context.resume(), ...keys.map(decode)]);
        return;
      }
      if (context.state !== "running") await context.resume();
    },
    enter(next) {
      phase = next;
      pending = cues(next).slice();
      if (next === "hymn") restartHymn = true;
      // ocean(): the band far off, muffled and centred.
      if (next === "brief") Object.assign(air, { cutoff: AIR.brief, pan: 0 });
    },
    // Where the listener is, each frame: [x, y, z] and the view's yaw.
    listener({ position, yaw = 0 }) {
      ear = { position: position.slice(0, 3), yaw };
    },
    one(key, options = {}) {
      const shot = startShot(key, options);
      if (shot && options.loop) {
        stopShot(loops.get(key));
        loops.set(key, shot);
      }
      return handle(shot);
    },
    // One voice at a time.
    say(key) {
      if (!context) return quiet;
      stopShot(voice);
      voice = startShot(key, { db: voiceDb(key) });
      return handle(voice);
    },
    // Stop a looping one-shot by name (the wireless when the link opens).
    silence(key) {
      stopShot(loops.get(key));
    },
    // Godot's stop_everything: every bed, one-shot and voice, at once.
    stopAll() {
      for (const key of [...beds.keys()]) stopBed(key);
      for (const shot of [...shots]) stopShot(shot);
      voice = null;
    },
    update(dt, { time = 0, bandDistance = Infinity, pan = 0, s = 0, progress = 0, left = Infinity, pressure = 1, shock = 0 } = {}) {
      if (!context) return;
      for (const cue of pending) startShot(cue.key, cue);
      pending = [];
      if (restartHymn) {
        stopBed("hymn");
        restartHymn = false;
      }
      if (phase === "run") {
        const want = waltzAir({ distance: bandDistance, side: pan / BAND_PAN, shock });
        air.cutoff = approach(air.cutoff, want.cutoff, dt, AIR.rate);
        air.pan += (want.pan - air.pan) * Math.min(1, dt * AIR.panRate);
      }
      const bandSide = OCEAN.has(phase) ? air.pan : pan;
      const targets = bedLevels(phase, { time, bandDistance, s, progress, left, pressure, voice: Boolean(voice) });
      for (const [key, db] of Object.entries(targets)) {
        const bed = beds.get(key);
        const band = BEDS[key].band || (key === "hymn" && phase === "end");
        if (!bed) {
          startBed(key, db, key === "hymn" && phase === "hymn" ? time : 0, band, bandSide);
          continue;
        }
        bed.db = approach(bed.db, db, dt);
        bed.pan = bandSide;
        shapeBed(key, bed, band);
      }
      for (const [key, bed] of beds) {
        if (key in targets) continue;
        bed.db = approach(bed.db, SILENT_DB, dt);
        if (bed.db <= GONE_DB) {
          stopBed(key);
          continue;
        }
        const heard = hear(bed.db, BEDS[key].at);
        bed.gain.gain.setTargetAtTime(heard.db === null ? 0 : gain(heard.db), context.currentTime, 0.05);
      }
      // Placed sounds follow the listener.
      for (const shot of shots) {
        if (!shot.at) continue;
        const heard = hear(shot.db, shot.at);
        shot.gain.gain.setTargetAtTime(heard.db === null ? 0 : gain(heard.db), context.currentTime, 0.05);
        shot.panner.pan.setTargetAtTime(heard.pan, context.currentTime, 0.1);
      }
    },
    // The beds sounding now, each at its level in decibels.
    playing() {
      return Object.fromEntries([...beds].map(([key, bed]) => [key, Math.round(bed.db * 10) / 10]));
    },
    mute(value) {
      muted = Boolean(value);
      if (master) master.gain.value = muted ? 0 : 1;
      return muted;
    },
    get muted() {
      return muted;
    },
    pause() {
      if (context && context.state === "running") context.suspend();
    },
    play() {
      if (context && context.state !== "running" && context.state !== "closed") context.resume();
    },
    dispose() {
      for (const key of [...beds.keys()]) stopBed(key);
      for (const shot of [...shots]) stopShot(shot);
      context?.close();
      context = null;
    },
  };
}

module.exports = {
  AIR,
  BEDS,
  KEYS,
  PLACED,
  RUN_KEYS,
  WALK_KEYS,
  approach,
  bandDb,
  bandPan,
  bedLevels,
  bedRate,
  createMixer,
  cues,
  gain,
  placedDb,
  voiceDb,
  waltzAir,
};
