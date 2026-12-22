// Where the plate stands, worked out from the layout. The page leaves empty
// slots for it (`data-plate`), CSS sizes and places them, and the plate is
// drawn into whichever slot is being looked at. Between two slots it travels.

const clamp = (value) => Math.min(1, Math.max(0, value));
const smooth = (value) => value * value * (3 - 2 * value);

// `slots` are { x, y, radius, tilt, ring, spin } in pixels and radians, with x
// and y the middle of the slot in the viewport.
const blendSlots = (slots, viewportHeight) => {
  const pose = { x: 0, y: 0, radius: 0, tilt: 0, ring: 0, spin: 0, light: 0 };
  let total = 0;
  let nearest = 0;
  slots.forEach((slot) => {
    const reach = viewportHeight / 2 + slot.radius * 0.7;
    const near = clamp(1 - Math.abs(slot.y - viewportHeight / 2) / reach);
    if (!near) return;
    const weight = near * near;
    total += weight;
    nearest = Math.max(nearest, near);
    ["x", "y", "radius", "tilt", "ring", "spin"].forEach((key) => { pose[key] += slot[key] * weight; });
  });
  if (!total) return pose;
  ["x", "y", "radius", "tilt", "ring", "spin"].forEach((key) => { pose[key] /= total; });
  pose.light = smooth(clamp(nearest / 0.42));
  return pose;
};

// Five lamps: in a row over the stage, in a ring over the finished figure, or
// one alone over the middle.
const placeLamps = (out, { ring, solo }) => {
  for (let i = 0; i < 5; i += 1) {
    const angle = (i / 5) * Math.PI * 2 + 0.3;
    const row = [(i - 2) * 0.46, (i % 2 ? -1 : 1) * 0.26, 0.34];
    const round = [Math.sin(angle) * 0.72, Math.cos(angle) * 0.72, 0.42];
    const alone = [0, 0.15, 0.62];
    for (let axis = 0; axis < 3; axis += 1) {
      const set = row[axis] + (round[axis] - row[axis]) * ring;
      out[i * 3 + axis] = set + (alone[axis] - set) * solo[i];
    }
  }
  return out;
};

const brightness = (count) => (count <= 1 ? 3.6 : count < 5 ? 2.3 : 1.55);

// Where a point on the screen falls on the plate, in plate radii, undoing the
// projection the shader makes. Null when it misses.
const pointOnPlate = (clientX, clientY, pose, turn, distance = 3.4) => {
  if (!pose.radius) return null;
  const sx = (clientX - pose.x) / pose.radius;
  const sy = (pose.y - clientY) / pose.radius;
  const c = Math.cos(pose.tilt);
  const s = Math.sin(pose.tilt);
  const depth = c - (sy * s) / distance;
  if (depth < 0.02) return null;
  const py = sy / depth;
  const px = sx * (1 + (py * s) / distance);
  if (px * px + py * py > 1.3) return null;
  return {
    x: Math.cos(turn) * px + Math.sin(turn) * py,
    y: -Math.sin(turn) * px + Math.cos(turn) * py,
  };
};

module.exports = { blendSlots, brightness, placeLamps, pointOnPlate };
