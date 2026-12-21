// The deck's sound, mixed as A Name in October mixes it
// (games/folio/game/soundscape.gd and main.gd): the wind and the sea under
// everything, the crowd, the band's waltz as you walk toward it, the paper
// and the signal when the letter is given, and the hymn.
//
// Levels are in decibels; a bed that the phase does not name fades out at
// the same 21 dB a second the folio's mix moves at, and stops.

const KEYS = ["wind", "wash", "crowd", "waltz", "hymn", "paper", "signal"];

// Beds loop. The band's music is heard from the band, panned and by distance.
const BEDS = {
  wind: { rate: 1 },
  wash: { rate: 0.85 },
  crowd: { rate: 0.94 },
  waltz: { rate: 1, band: true },
  hymn: { rate: 1 },
};

const RATE_DB = 21;
const SILENT_DB = -80;
const GONE_DB = -60;

const gain = (db) => 10 ** (db / 20);

// The band, as heard from the deck: -6 dB within 3 m of it, falling off as
// distance doubles, to -60 dB.
const bandDb = (distance) => Math.max(GONE_DB, -6 - 20 * Math.log10(Math.max(distance, 3) / 3));

// Where the band sits left or right of the view (yaw 0 looks along -Z), at
// most 0.6 either way so it never leaves one ear.
function bandPan(yaw, from, to) {
  const dx = to[0] - from[0];
  const dz = to[1] - from[1];
  const length = Math.hypot(dx, dz);
  if (length < 1e-6) return 0;
  const right = Math.cos(yaw) * dx - Math.sin(yaw) * dz;
  return 0.6 * (right / length);
}

function bedLevels(phase, { time = 0, bandDistance = Infinity } = {}) {
  switch (phase) {
    case "walk":
      return { wind: -22, wash: -29, crowd: -28, waltz: bandDb(bandDistance) };
    case "letter":
    case "quiet":
      return { wind: -30, wash: -33 };
    case "hymn":
      return { wind: -30, wash: -33, hymn: -2, crowd: -32 - time * 0.36 };
    case "end":
      return { wind: -29, wash: -32, crowd: -36, hymn: bandDb(bandDistance) };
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

// The mixer. No AudioContext is made until `listen()`, which a page calls
// from the player's first key or touch, as browsers require.
function createMixer({ makeContext, load }) {
  let context = null;
  let master = null;
  let phase = "walk";
  let pending = [];
  let restartHymn = false;
  let muted = false;
  const buffers = new Map();
  const beds = new Map();

  const decode = async (key) => {
    try {
      buffers.set(key, await context.decodeAudioData(await load(key)));
    } catch {
      // A sound that will not load is left out.
    }
  };

  const stopBed = (key) => {
    const bed = beds.get(key);
    if (!bed) return;
    try {
      bed.source.stop();
    } catch {
      // Already stopped.
    }
    bed.source.disconnect();
    bed.gain.disconnect();
    bed.panner.disconnect();
    beds.delete(key);
  };

  const startBed = (key, db, offset) => {
    const buffer = buffers.get(key);
    if (!buffer) return;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.playbackRate.value = BEDS[key].rate;
    const level = context.createGain();
    level.gain.value = gain(db);
    const panner = context.createStereoPanner();
    source.connect(level).connect(panner).connect(master);
    source.start(0, offset % (buffer.duration || Infinity));
    beds.set(key, { source, gain: level, panner, db });
  };

  const playCue = ({ key, db, rate }) => {
    const buffer = buffers.get(key);
    if (!buffer) return;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    const level = context.createGain();
    level.gain.value = gain(db);
    source.connect(level).connect(master);
    source.onended = () => {
      source.disconnect();
      level.disconnect();
    };
    source.start(0, 0);
  };

  return {
    KEYS,
    get listening() {
      return Boolean(context);
    },
    // The AudioContext's state ("running" once the browser lets it sound),
    // or null before listening.
    get state() {
      return context ? context.state : null;
    },
    async listen() {
      if (!context) {
        context = makeContext();
        master = context.createGain();
        master.gain.value = muted ? 0 : 1;
        master.connect(context.destination);
        await Promise.all([context.resume(), ...KEYS.map(decode)]);
        return;
      }
      if (context.state !== "running") await context.resume();
    },
    enter(next) {
      phase = next;
      pending = cues(next).slice();
      if (next === "hymn") restartHymn = true;
    },
    update(dt, { time = 0, bandDistance = Infinity, pan = 0 } = {}) {
      if (!context) return;
      for (const cue of pending) playCue(cue);
      pending = [];
      if (restartHymn) {
        stopBed("hymn");
        restartHymn = false;
      }
      const targets = bedLevels(phase, { time, bandDistance });
      for (const [key, db] of Object.entries(targets)) {
        const bed = beds.get(key);
        const band = BEDS[key].band || (key === "hymn" && phase === "end");
        if (!bed) {
          startBed(key, db, key === "hymn" && phase === "hymn" ? time : 0);
          const started = beds.get(key);
          if (started) started.panner.pan.value = band ? pan : 0;
          continue;
        }
        bed.db = approach(bed.db, db, dt);
        bed.gain.gain.setTargetAtTime(gain(bed.db), context.currentTime, 0.05);
        bed.panner.pan.setTargetAtTime(band ? pan : 0, context.currentTime, 0.1);
      }
      for (const [key, bed] of beds) {
        if (key in targets) continue;
        bed.db = approach(bed.db, SILENT_DB, dt);
        if (bed.db <= GONE_DB) stopBed(key);
        else bed.gain.gain.setTargetAtTime(gain(bed.db), context.currentTime, 0.05);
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
      context?.close();
      context = null;
    },
  };
}

module.exports = { BEDS, KEYS, approach, bandDb, bandPan, bedLevels, createMixer, cues, gain };
