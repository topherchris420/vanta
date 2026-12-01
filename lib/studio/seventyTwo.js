// The Goetia's seventy-two spirits as seventy-two equal steps of one octave.
// The book supplies the order, the ranks and each rank's metal (book p. 46).
// The pitches and the struck-bar voices are choices made for listening.

const STEPS = 72;
const BASE_HZ = 220; // A3. Step 73 is A4, an octave up: where the circle closes.

// Mode frequencies of an ideal free-free bar, relative to its fundamental.
const BAR_RATIOS = Object.freeze([1, 2.756, 5.404, 8.933]);
const BAR_LEVELS = Object.freeze([1, 0.42, 0.2, 0.1]);

// Decays are chosen by ear, not measured. Mercury is liquid at room
// temperature, so its note swells and wavers instead of being struck.
const METALS = Object.freeze({
  gold: Object.freeze({ kind: "bar", decay: 1.9, tint: "#d3a64c" }),
  silver: Object.freeze({ kind: "bar", decay: 2.6, tint: "#c8d0d6" }),
  copper: Object.freeze({ kind: "bar", decay: 1.3, tint: "#c27b56" }),
  tin: Object.freeze({ kind: "bar", decay: 0.9, tint: "#a7afa8" }),
  lead: Object.freeze({ kind: "bar", decay: 0.22, tint: "#7c8288" }),
  mercury: Object.freeze({ kind: "liquid", decay: 1.4, tint: "#b5c5ce" }),
});

const INTERVAL = 0.36; // seconds between spirits when the circle plays

function frequency(step) {
  if (!Number.isInteger(step) || step < 1 || step > STEPS + 1) {
    throw new RangeError(`Step must be 1-${STEPS + 1}`);
  }
  return BASE_HZ * 2 ** ((step - 1) / STEPS);
}

// The partials one spirit sounds: every metal its ranks name, at equal level,
// since the book gives Earls "Copper, and Luna (Silver), alike equal".
function voice(metals, step) {
  if (!metals.length || metals.some((m) => !METALS[m])) throw new RangeError("Unknown metal");
  const f = frequency(step);
  const share = 1 / metals.length;
  return metals.flatMap((metal) => {
    const { kind, decay } = METALS[metal];
    if (kind === "liquid") {
      return [
        { metal, kind, f, level: share, attack: 0.28, decay, vibratoHz: 5.2, vibratoCents: 14 },
        { metal, kind, f: f * 2, level: share * 0.16, attack: 0.28, decay: decay * 0.7, vibratoHz: 5.2, vibratoCents: 14 },
      ];
    }
    return BAR_RATIOS.map((ratio, i) => ({
      metal, kind, f: f * ratio, level: share * BAR_LEVELS[i], attack: 0.004,
      // Higher modes die away faster, as they do in a real bar.
      decay: decay / ratio ** 0.6,
    }));
  });
}

// How long one spirit's sound lasts, for scheduling oscillator stops.
function length(partials) {
  return Math.max(...partials.map((p) => p.attack + p.decay * 1.6));
}

// Every spirit in the book's order, then the first again an octave up.
function circlePlan(spirits, interval = INTERVAL) {
  const events = spirits.map((s, i) => ({ index: i, step: s.n, t: i * interval }));
  events.push({ index: 0, step: STEPS + 1, t: spirits.length * interval + interval * 1.5 });
  return events;
}

// One rank's members, in the book's order, each at its own pitch.
function rankPlan(spirits, rank, interval = INTERVAL * 1.3) {
  return spirits
    .map((s, i) => ({ s, i }))
    .filter(({ s }) => s.ranks.includes(rank))
    .map(({ s, i }, k) => ({ index: i, step: s.n, t: k * interval }));
}

function planEnd(events, spirits) {
  return Math.max(...events.map((e) => e.t + length(voice(spirits[e.index].metals, e.step))));
}

// A medallion's tint: one metal, or equal bands of each.
function tint(metals) {
  const colours = metals.map((m) => METALS[m].tint);
  if (colours.length === 1) return colours[0];
  const band = 100 / colours.length;
  const stops = colours.flatMap((c, i) => [`${c} ${(i * band).toFixed(2)}%`, `${c} ${((i + 1) * band).toFixed(2)}%`]);
  return `linear-gradient(90deg, ${stops.join(", ")})`;
}

// Degrees clockwise from the top for spirit n, and the spirit nearest an angle.
function angle(n) {
  return ((n - 1) * 360) / STEPS;
}

function nearest(degrees) {
  const turn = ((degrees % 360) + 360) % 360;
  return (Math.round(turn / (360 / STEPS)) % STEPS) + 1;
}

// Resume is asynchronous on some browsers. Cancellation must outlive its
// promise so an earlier click cannot start sound after mute, hide or navigation.
function createResumeGate() {
  let generation = 0;
  return {
    cancel() { generation++; },
    async run(context, canStart, start, onError) {
      const ticket = ++generation;
      const current = () => ticket === generation && canStart();
      if (!current()) return;
      try {
        await context.resume();
        if (!current()) return;
        if (context.state !== "running") throw new Error("Audio not running");
        start();
      } catch {
        if (current()) onError();
      }
    },
  };
}

module.exports = {
  createResumeGate,
  STEPS, BASE_HZ, BAR_RATIOS, METALS, INTERVAL,
  frequency, voice, length, circlePlan, rankPlan, planEnd, tint, angle, nearest,
};
