// Euclid IV.15, made into six equal-radius steps. Coordinates are centered
// unit-circle positions with positive y down, ready for SVG or Canvas.
const RADIUS = 1;
const CENTRAL_ANGLE = 60;
const MAX_TURNS = 6;
const points = Object.freeze(Array.from({ length: MAX_TURNS }, (_, index) => {
  const angle = -Math.PI / 2 + index * Math.PI / 3;
  const roundOff = (n) => (Math.abs(n) < 1e-12 ? 0 : n);
  return Object.freeze({ x: roundOff(Math.cos(angle)), y: roundOff(Math.sin(angle)) });
}));

// turns=0 is the chosen starting puncture; turns=6 returns the compass to
// that puncture without duplicating it in the polygon. Consumers close the
// finished path only when closed is true.
function compassStudy(turns = MAX_TURNS) {
  if (!Number.isInteger(turns) || turns < 0 || turns > MAX_TURNS) {
    throw new RangeError("Compass steps must be an integer from zero to six.");
  }
  return {
    turns,
    radius: RADIUS,
    vertices: points.slice(0, turns + 1),
    activePoint: points[turns % MAX_TURNS],
    chordLength: RADIUS,
    centralAngle: CENTRAL_ANGLE,
    closed: turns === MAX_TURNS,
  };
}

module.exports = { compassStudy, MAX_TURNS };
