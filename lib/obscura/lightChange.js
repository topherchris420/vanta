// Whether the light has changed enough for what accumulates over frames (the
// probes, the per-pixel bounced light, the long exposure) to start again.
// Pure, so it is checked in node.

// A lamp's flicker is about one per cent; a switch or a dimmer is not.
const TOLERANCE = 0.04;

// `a`, `b`: lists of levels (lux, candela, centimetres). Each pair may differ
// by the tolerance of the larger, or by `floor`, below which nothing is seen.
function lightChanged(a, b, { tolerance = TOLERANCE, floor = 0.05 } = {}) {
  if (!a || a.length !== b.length) return true;
  return b.some((value, i) => Math.abs(value - a[i]) > Math.max(floor, tolerance * Math.max(Math.abs(value), Math.abs(a[i]))));
}

module.exports = { TOLERANCE, lightChanged };
