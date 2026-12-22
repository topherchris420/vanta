// The eye the whole chord opens.
//
// The pineal gland is named for the pine cone, and a pine cone sets each scale
// a golden angle on from the last, which is why its spirals count off
// consecutive Fibonacci numbers. Three of the chord's own notes, G, E and C,
// stand at 3 : 5 : 8, which are three of those numbers. So when all five
// sound, the sand leaves its standing waves and takes the places of a cone's
// scales, seen from above: an iris.
//
// Of 610 places the first 89 are left open. A place's distance from the middle
// goes as the root of its number, so the pupil's radius is the iris's over phi
// squared.

const PHI = (1 + Math.sqrt(5)) / 2;
const GOLDEN_ANGLE = 2 * Math.PI * (1 - 1 / PHI);
const PLACES = 610;
const PUPIL_PLACES = 89;
// The iris's radius, in plate radii: room for a rim of loose dust round it.
const IRIS = 0.93;

// Where scale `index` sits, in plate radii: 0 is the first past the pupil.
const scaleAt = (index) => {
  const place = PUPIL_PLACES + index + 0.5;
  const radius = IRIS * Math.sqrt(place / PLACES);
  const angle = place * GOLDEN_ANGLE;
  return [radius * Math.cos(angle), radius * Math.sin(angle)];
};

const SCALES = PLACES - PUPIL_PLACES;
const PUPIL = IRIS * Math.sqrt(PUPIL_PLACES / PLACES);

module.exports = { GOLDEN_ANGLE, IRIS, PHI, PLACES, PUPIL, PUPIL_PLACES, SCALES, scaleAt };
