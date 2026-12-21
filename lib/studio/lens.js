// The hand camera's lenses, as marked on a 35 mm camera. Pure, so it is
// checked in node.

// Half the height of a 35 mm frame, in millimetres.
const HALF_FRAME = 12;
const FOCAL_LENGTHS = [24, 35, 50, 85];
// 0: no aperture at all, everything sharp.
const F_STOPS = [0, 8, 4, 2.8, 2, 1.4];
// Metres.
const NEAR_FOCUS = 0.25;
const FAR_FOCUS = 40;

// Vertical field of view in degrees.
const fieldOfView = (focalLength) => (2 * Math.atan(HALF_FRAME / focalLength) * 180) / Math.PI;

// The aperture's radius in metres at a vertical field of view in degrees.
const apertureRadius = (fStop, fov) => (fStop > 0 ? HALF_FRAME / 1000 / Math.tan((fov * Math.PI) / 360) / fStop / 2 : 0);

const stopLabel = (fStop) => (fStop ? `f/${fStop}` : "All in focus");

// The focus ring turns by ratio, as a lens's does: 0 to 100 over the range.
const ringFromDistance = (metres) => (100 * Math.log(metres / NEAR_FOCUS)) / Math.log(FAR_FOCUS / NEAR_FOCUS);
const distanceFromRing = (turn) => NEAR_FOCUS * (FAR_FOCUS / NEAR_FOCUS) ** (turn / 100);
const distanceLabel = (metres) => (metres >= FAR_FOCUS - 0.5 ? "Far" : `${metres < 10 ? metres.toFixed(2) : metres.toFixed(0)} m`);

module.exports = { FAR_FOCUS, FOCAL_LENGTHS, F_STOPS, NEAR_FOCUS, apertureRadius, distanceFromRing, distanceLabel, fieldOfView, ringFromDistance, stopLabel };
