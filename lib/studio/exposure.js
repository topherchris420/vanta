// How bright the studio is drawn. The renderer works in scene light (a sunlit
// window is many times brighter than the paper on the desk), and this module
// decides how much of that light reaches the screen: a metered exposure for
// the high-dynamic-range tiers, a fixed one for the Light tier. Pure, so the
// same numbers are checked in node and written into the shaders in post.js.
//
// Exposures are kept in stops (EV): +1 doubles the picture, -1 halves it.

// The meter is a log average of luminance. Pixels darker than FLOOR count as
// FLOOR (black is not infinitely dark to an eye), and pixels brighter than
// CEILING count as CEILING, so one sunlit window cannot drag the room into
// the dark.
const METER = {
  floor: 1e-3,
  ceiling: 48,
  // Metering grid. Each cell averages a patch of the HDR buffer, then the
  // grid is reduced by 4 x 4 blocks to one value.
  width: 128,
  height: 64,
  // Centre weighting: a gaussian around the middle of the frame (sigma in
  // units of the half width and half height), raised a little towards the
  // lower half where the floor and the furniture are, over a floor weight
  // so the edges still count.
  sigmaX: 0.55,
  sigmaY: 0.6,
  centerY: -0.12,
  edgeWeight: 0.18,
};

// Mid grey lands here once adapted. A bright scene is held a little
// brighter than mid grey and a dim one a little darker, as an eye would:
// `strength` below 1 is partial adaptation, so night stays a night.
const EXPOSURE = {
  key: 0.18,
  // The luminance (log average) the room is held at without any adaptation.
  reference: 0.12,
  strength: 0.78,
  minEV: -2.5,
  maxEV: 3,
  // After dark the camera is held back a stop, and can open up less, so a
  // night reads as a night and the lamps keep their pools.
  nightBias: 1.4,
  nightMaxEV: 1.5,
  // Seconds^-1. An eye follows a brighter scene faster than a darker one.
  brighten: 3.2,
  darken: 1.25,
};

// The Light tier has no meter. Its exposure follows the day/night blend.
const FIXED_EXPOSURE = { day: 2.4, night: 2.1 };

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

// The metering weight of a pixel at (u, v) in [0, 1]^2.
const meterWeight = (u, v, meter = METER) => {
  const x = (u * 2 - 1) / meter.sigmaX;
  const y = (v * 2 - 1 - meter.centerY) / meter.sigmaY;
  return meter.edgeWeight + (1 - meter.edgeWeight) * Math.exp(-0.5 * (x * x + y * y));
};

// Log average of luminances with optional weights.
const logAverage = (luminances, weights, meter = METER) => {
  let sum = 0;
  let total = 0;
  luminances.forEach((value, index) => {
    const weight = weights ? weights[index] : 1;
    sum += weight * Math.log(clamp(value, meter.floor, meter.ceiling));
    total += weight;
  });
  return total > 0 ? Math.exp(sum / total) : meter.floor;
};

// The exposure (in stops) a scene with log-average luminance `average`
// settles at. `night` is the day/night blend, 0..1.
const targetEV = (average, night = 0, settings = EXPOSURE) => {
  const luminance = Math.max(Number.isFinite(average) ? average : 0, METER.floor);
  const t = clamp(Number.isFinite(night) ? night : 0, 0, 1);
  const ev =
    Math.log2(settings.key / settings.reference) -
    settings.strength * Math.log2(luminance / settings.reference) -
    settings.nightBias * t;
  return clamp(ev, settings.minEV, settings.maxEV + (settings.nightMaxEV - settings.maxEV) * t);
};

// How far toward the target one frame moves, given its length in seconds.
// Frame-rate independent: two half frames move as far as one whole frame.
// `instant` (reduced motion, a frame on demand, a first frame) converges at
// once.
const adaptationRate = (dt, { brightening = false, instant = false } = {}, settings = EXPOSURE) => {
  if (instant || !Number.isFinite(dt)) return 1;
  const speed = brightening ? settings.brighten : settings.darken;
  return 1 - Math.exp(-Math.max(0, dt) * speed);
};

// One step of eye adaptation. A scene getting brighter means the exposure
// falls.
const adapt = (current, target, dt, { instant = false } = {}, settings = EXPOSURE) => {
  if (!Number.isFinite(current)) return target;
  const rate = adaptationRate(dt, { brightening: target < current, instant }, settings);
  return current + (target - current) * rate;
};

// Ultra's exposure: Obscura meters the picture in EV100 (higher is a
// brighter scene, a darker picture), and the studio holds it as above:
// partial adaptation around `hold`, the EV100 the room is held at without
// any, night held back, and the camera opening at most maxEV stops by day
// and nightMaxEV after dark, closing at most -minEV.
const heldEv100 = (metered, night = 0, hold, settings = EXPOSURE) => {
  const t = clamp(Number.isFinite(night) ? night : 0, 0, 1);
  const ev = hold + settings.strength * (metered - hold) + settings.nightBias * t;
  const open = settings.maxEV + (settings.nightMaxEV - settings.maxEV) * t;
  return clamp(ev, hold - open, hold - settings.minEV);
};

// The visitor controls the iris relative to the automatic exposure. Keep
// the bias out of the meter so the eye never adapts away that choice.
const compensationEV = (stops) => clamp(Number.isFinite(stops) ? stops : 0, -3, 3);

// Ultra's EV100 with that choice applied: a stop brighter is one EV100 lower.
const compensatedEv100 = (ev100, stops) => ev100 - compensationEV(stops);

// Linear exposure for the Light tier, from the day/night blend (0..1).
const fixedExposure = (night = 0, fixed = FIXED_EXPOSURE) => {
  const t = clamp(Number.isFinite(night) ? night : 0, 0, 1);
  return fixed.day + (fixed.night - fixed.day) * t;
};

module.exports = {
  EXPOSURE,
  FIXED_EXPOSURE,
  METER,
  adapt,
  adaptationRate,
  compensatedEv100,
  compensationEV,
  fixedExposure,
  heldEv100,
  logAverage,
  meterWeight,
  targetEV,
};
