// The scallop a recessed downlight throws down a wall it is set close to.
// Shared by the scene's wall-wash texture and its node test.
//
// The lamp is a soft-edged spot pointing straight down, `offset` metres from
// the plaster. A point on the wall `u` metres across from the lamp's axis and
// `v` metres below it is lit only inside the beam, and there its irradiance is
// the inverse square of the distance times the cosine of the grazing angle,
// offset / r. So the wash has a parabolic crown where the cone first meets
// the wall, is brightest just under it, and fades by the inverse cube down
// the plaster, never as a flat band of colour.

const smoothstep = (edge0, edge1, x) => {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

const SCALLOP = {
  // Lamp axis to wall, in metres.
  offset: 0.36,
  // Half-angles of the beam: full intensity inside, gone outside.
  inner: 0.28,
  outer: 0.44,
  // The wash is drawn on a plane this wide and tall, its top at the lamp.
  width: 2.2,
  height: 2.6,
};

const scallopIrradiance = (u, v, { offset, inner, outer } = SCALLOP) => {
  if (v <= 0) return 0;
  const r = Math.hypot(offset, u, v);
  const beam = smoothstep(Math.cos(outer), Math.cos(inner), v / r);
  return (beam * offset) / (r * r * r);
};

// Sample the wash onto a `columns` x `rows` grid covering the plane, top row
// at the lamp. Values are normalised to the brightest texel, and the last
// tenth of the plane fades out so its edges never show.
const scallopField = (columns, rows, options = SCALLOP) => {
  const { width, height } = options;
  const field = new Float32Array(columns * rows);
  let peak = 0;
  for (let row = 0; row < rows; row += 1) {
    const v = ((row + 0.5) / rows) * height;
    const foot = 1 - smoothstep(0.88, 1, (row + 0.5) / rows);
    for (let column = 0; column < columns; column += 1) {
      const u = ((column + 0.5) / columns - 0.5) * width;
      const side = 1 - smoothstep(0.9, 1, Math.abs(u) / (width / 2));
      const value = scallopIrradiance(u, v, options) * foot * side;
      field[row * columns + column] = value;
      peak = Math.max(peak, value);
    }
  }
  if (peak > 0) for (let index = 0; index < field.length; index += 1) field[index] /= peak;
  return field;
};

module.exports = { SCALLOP, scallopIrradiance, scallopField };
