// Where the low sun that comes through a window stops: the first full-height
// wall each edge of the opening's light meets. Pure, so the scene's shafts of
// light and their test share it. Walls are the floor plan's boxes
// ({ x: [x0, x1], z: [z0, z1] }); `direction` is the unit vector the light
// travels along. Distances are measured along `direction`, in metres.

// The frame a window's light is described in: `origin` on the inner face
// of its wall, `along` the span, `inward` into the room.
const windowFrame = (window) =>
  window.wall === "north"
    ? { origin: [0, 0, -9], along: [1, 0, 0], inward: [0, 0, 1] }
    : { origin: [-10, 0, 0], along: [0, 0, 1], inward: [1, 0, 0] };

// Distance along a 2D ray (x, z) to the first box it enters, or Infinity.
const firstWallHit = ([px, pz], [dx, dz], walls) => {
  let nearest = Infinity;
  for (const { x, z } of walls) {
    let enter = -Infinity;
    let leave = Infinity;
    for (const [p, d, [lo, hi]] of [[px, dx, x], [pz, dz, z]]) {
      if (Math.abs(d) < 1e-9) {
        if (p < lo || p > hi) { enter = Infinity; break; }
        continue;
      }
      const a = (lo - p) / d;
      const b = (hi - p) / d;
      enter = Math.max(enter, Math.min(a, b));
      leave = Math.min(leave, Math.max(a, b));
    }
    if (enter <= leave && enter > 1e-6) nearest = Math.min(nearest, enter);
  }
  return nearest;
};

// How far the light from each end of the window's span travels before a wall
// stops it: [reach at span[0], reach at span[1]], capped at `limit`.
const shaftReach = (window, direction, walls, limit = 30) => {
  const { origin, along, inward } = windowFrame(window);
  const [dx, , dz] = direction;
  const horizontal = Math.hypot(dx, dz);
  if (horizontal < 1e-9) return [limit, limit];
  const inset = 0.02;
  return window.span.map((a, index) => {
    const edge = a + (index === 0 ? inset : -inset);
    const x = origin[0] + along[0] * edge + inward[0] * inset;
    const z = origin[2] + along[2] * edge + inward[2] * inset;
    const travel = firstWallHit([x, z], [dx / horizontal, dz / horizontal], walls);
    return Math.min(limit, (travel + inset) / horizontal);
  });
};

module.exports = { firstWallHit, shaftReach, windowFrame };
