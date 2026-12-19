const { encodeWav } = require("./chordEdition");
const SAMPLE_RATE = 24000;
const NEXT_AT = 0.84;
const DURATION = 2.55;
const FIRST = Object.freeze({ label: "A3", hz: 220 });
const SECOND = Object.freeze({ label: "E4", hz: 440 * 2 ** (-5 / 12) });
const EDITIONS = Object.freeze({ held: "Trace held", cleared: "Trace cleared" });

const soft = (time, end, attack, release) => Math.max(0, Math.min(1, time / attack, (end - time) / release));

function tone(hz, time, timbre) {
  const phase = 2 * Math.PI * hz * time;
  return Math.sin(phase) + timbre * Math.sin(2 * phase) + 0.035 * Math.sin(3 * phase);
}

function render({ t, held, seedOnly }) {
  // One quiet A3 oscillator, with a longer decay only if the plate retains its trace.
  const first = NEXT_AT;
  const until = held && !seedOnly ? DURATION : first + 0.027;
  const trace = 0.23 * soft(t, until, 0.016, held && !seedOnly ? 0.23 : 0.027)
    * Math.exp(-1.02 * t) * tone(FIRST.hz, t, 0.12);
  const next = t - NEXT_AT;
  const body = seedOnly || next < 0 ? 0 :
    0.21 * soft(next, 1.47, 0.016, 0.24) * Math.exp(-0.87 * next) * tone(SECOND.hz, next, 0.22);
  return { trace, body };
}

function renderSamples(edition) {
  const seedOnly = edition === "seed";
  if (!seedOnly && !Object.hasOwn(EDITIONS, edition)) throw new RangeError("Unknown Held Note edition");
  const samples = new Float32Array(Math.round((seedOnly ? 0.92 : DURATION) * SAMPLE_RATE));
  for (let i = 0; i < samples.length; i++) {
    const { trace, body } = render({ t: i / SAMPLE_RATE, held: edition === "held", seedOnly });
    samples[i] = trace + body;
  }
  return samples;
}

function recording(edition) {
  return encodeWav(renderSamples(edition), { sampleRate: SAMPLE_RATE });
}

// The print draws note envelopes as ribbons, not a waveform or a measurement.
function stripPath(part, edition) {
  const held = edition === "held";
  const seedOnly = edition === "seed";
  const points = Array.from({ length: 257 }, (_, i) => {
    const t = i * DURATION / 256;
    const gain = part === "trace"
      ? soft(t, held ? DURATION : NEXT_AT + 0.027, 0.016, held ? 0.23 : 0.027) * Math.exp(-1.02 * t)
      : seedOnly ? 0 : soft(t - NEXT_AT, 1.47, 0.016, 0.24) * Math.exp(-0.87 * (t - NEXT_AT));
    const x = 52 + 576 * i / 256;
    return [x, Math.max(0, gain) * (part === "trace" ? 77 : 74)];
  });
  const y = part === "trace" ? 194 : 222;
  const path = (list, sign) => list.map(([x, dy]) => x.toFixed(1) + " " + (y + sign * dy).toFixed(1)).join("L");
  return "M" + path(points, -1) + "L" + path([...points].reverse(), 1) + "Z";
}

function printSvg(edition) {
  if (edition !== "seed" && !Object.hasOwn(EDITIONS, edition)) throw new RangeError("Unknown Held Note print");
  const label = EDITIONS[edition] ?? "First note";
  const start = (52 + 576 * NEXT_AT / DURATION).toFixed(1);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 680 372" width="680" height="372" role="img" aria-labelledby="title description">
<title id="title">The Held Note: ${label}</title><desc id="description">An ink illustration of how the notes fade over time.</desc>
<defs><pattern id="lines" width="6" height="6" patternUnits="userSpaceOnUse"><path d="M0 6L6 0M-1 1L1 -1M5 7L7 5" stroke="#57352a" stroke-width=".75"/></pattern></defs>
<rect width="680" height="372" fill="#f4ead3"/><rect x="17" y="17" width="646" height="338" fill="none" stroke="#54483a"/>
<path d="M35 98H645M52 194H628M52 222H628M35 304H645M${start} 108V295" stroke="#807461" stroke-width="1" opacity=".65"/>
<g fill="#36362c" font-family="monospace" font-size="15"><text x="43" y="48">VANTA / STUDIO IMPRESSIONS</text><text x="43" y="327">${FIRST.label}${edition === "seed" ? "" : " / " + SECOND.label} · ${label}</text><text x="637" y="327" text-anchor="end">SOURCE / TRACE</text></g>
<text x="41" y="85" font-family="Georgia, serif" font-size="34" font-style="italic" fill="#332a25">The Held Note</text>
<path d="${stripPath("body", edition)}" fill="#426051" opacity=".82"/>
<path d="${stripPath("trace", edition)}" fill="url(#lines)" stroke="#75473a" stroke-width="1.1"/>
</svg>`;
}

module.exports = { SAMPLE_RATE, NEXT_AT, DURATION, FIRST, SECOND, EDITIONS, renderSamples, recording, printSvg };
