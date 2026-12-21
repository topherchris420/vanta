// The camera's light meter. A compute pass (shaders/exposure.js) sorts the
// picture's luminance, weighted toward the centre, into a log histogram;
// here, on the CPU, its trimmed mean becomes an EV100 and the eye adapts to
// it, faster to a brighter scene than to a darker one. Pure, so it is
// checked in node.

// 256 bins of log2 luminance (nits). Bin 0 holds black and anything below
// the floor; the rest span minLog2..maxLog2 evenly, the last one holding
// everything brighter.
const HISTOGRAM = { bins: 256, minLog2: -10, maxLog2: 18 };

// The share of the picture's weight left out at each end: the darkest
// corners and the brightest few per cent (a sunlit window, a bulb).
const TRIM = { low: 0.04, high: 0.04 };

// The share of the picture's weight below the highlight the meter reports
// beside its mean (meter.highlight), for scenes that expose to keep lit
// surfaces from burning out.
const HIGHLIGHT_SHARE = 0.97;

// Centre weighting: a gaussian around the middle of the frame (sigmas in
// half widths and half heights), its centre a little below the middle where
// the floor and the furniture are, over a floor so the edges still count.
const METER = { sigmaX: 0.55, sigmaY: 0.6, centerY: -0.12, edgeWeight: 0.18 };

// Stops per second an eye follows a brighter and a darker scene.
const ADAPTATION = { brighten: 3.2, darken: 1.25 };

function binOf(luminance, histogram = HISTOGRAM) {
  if (!(luminance > 2 ** histogram.minLog2)) return 0;
  const t = (Math.log2(luminance) - histogram.minLog2) / (histogram.maxLog2 - histogram.minLog2);
  return Math.min(histogram.bins - 1, Math.max(1, Math.round(t * (histogram.bins - 2)) + 1));
}

// The luminance at a bin's centre.
function luminanceOfBin(bin, histogram = HISTOGRAM) {
  if (bin <= 0) return 2 ** histogram.minLog2;
  return 2 ** (histogram.minLog2 + ((bin - 1) / (histogram.bins - 2)) * (histogram.maxLog2 - histogram.minLog2));
}

// Geometric mean luminance of the histogram's weight between the trims,
// black (bin 0) left out; null when nothing but black was metered.
function trimmedMean(counts, { low = TRIM.low, high = TRIM.high } = {}, histogram = HISTOGRAM) {
  let total = 0;
  for (let bin = 1; bin < counts.length; bin += 1) total += counts[bin];
  if (!(total > 0)) return null;
  const from = total * low;
  const to = total * (1 - high);
  let below = 0;
  let sum = 0;
  let weight = 0;
  for (let bin = 1; bin < counts.length; bin += 1) {
    const count = counts[bin];
    if (!count) continue;
    // The part of this bin's weight inside [from, to].
    const inside = Math.min(below + count, to) - Math.max(below, from);
    if (inside > 0) {
      sum += inside * Math.log2(luminanceOfBin(bin, histogram));
      weight += inside;
    }
    below += count;
  }
  return weight > 0 ? 2 ** (sum / weight) : null;
}

// The luminance below which `share` of the histogram's weight lies, black
// (bin 0) left out; null when nothing but black was metered. At 0.97 it is
// the brightest of what fills the frame, past the bulbs and their glare.
function percentileLuminance(counts, share) {
  let total = 0;
  for (let bin = 1; bin < counts.length; bin += 1) total += counts[bin];
  if (!(total > 0)) return null;
  const at = total * share;
  let below = 0;
  for (let bin = 1; bin < counts.length; bin += 1) {
    below += counts[bin];
    if (below >= at) return luminanceOfBin(bin);
  }
  return luminanceOfBin(counts.length - 1);
}

// The exposure value (ISO 100) a reflected-light meter (K = 12.5) gives a
// scene of this average luminance.
const ev100FromLuminance = (luminance) => Math.log2((luminance * 100) / 12.5);

// One step of eye adaptation, in EV100: a brighter scene has a higher EV.
// Frame-rate independent; `instant` (a first frame, a frame on demand)
// settles at once.
function adaptEv(current, target, dt, { instant = false, brighten = ADAPTATION.brighten, darken = ADAPTATION.darken } = {}) {
  if (instant || !Number.isFinite(current) || dt === Number.POSITIVE_INFINITY) return target;
  const speed = target > current ? brighten : darken;
  const rate = 1 - Math.exp(-Math.max(0, Number.isFinite(dt) ? dt : 0) * speed);
  return current + (target - current) * rate;
}

// One frame's step of the eye toward `target` (EV100). A frame drawn on
// demand (`still`: reduced motion, or a room that only redraws when
// something changes) exposes at once, as the other tiers do; so does the
// first reading (`current` null). Otherwise it adapts by the frame's dt.
function exposureStep(current, target, { dt = 1 / 60, still = false } = {}) {
  return adaptEv(current, target, dt, { instant: still === true });
}

// The metering weight at (u, v), v down the frame.
function meterWeight(u, v, meter = METER) {
  const x = (u * 2 - 1) / meter.sigmaX;
  const y = (1 - v * 2 - meter.centerY) / meter.sigmaY;
  return meter.edgeWeight + (1 - meter.edgeWeight) * Math.exp(-0.5 * (x * x + y * y));
}

module.exports = {
  ADAPTATION,
  HIGHLIGHT_SHARE,
  HISTOGRAM,
  METER,
  TRIM,
  adaptEv,
  binOf,
  exposureStep,
  ev100FromLuminance,
  luminanceOfBin,
  meterWeight,
  percentileLuminance,
  trimmedMean,
};
