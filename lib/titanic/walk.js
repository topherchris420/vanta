// Where a person can stand on the boat deck, worked out from the set itself:
// every triangle of the ship that reaches between the knee and the head
// marks the deck plan beneath it as blocked, and the blocked cells grow by a
// body's radius. Walking then slides along whatever it meets. Pure, so it is
// checked in node with made-up geometry.

const DEFAULTS = {
  // Metres per cell of the deck plan.
  cell: 0.1,
  // The slice of height that blocks a body standing on the deck.
  low: 0.22,
  high: 1.75,
  // A person's radius.
  radius: 0.26,
};

// A grid over `bounds` ({ minX, maxX, minZ, maxZ }) in which each byte says
// whether the cell is blocked. `meshes` is a list of { positions, indices }
// in world space (indices may be null).
function buildWalkGrid(meshes, bounds, options = {}) {
  const { cell, low, high, radius } = { ...DEFAULTS, ...options };
  const width = Math.ceil((bounds.maxX - bounds.minX) / cell);
  const depth = Math.ceil((bounds.maxZ - bounds.minZ) / cell);
  const blocked = new Uint8Array(width * depth);
  const mark = (x, z) => {
    const i = Math.floor((x - bounds.minX) / cell);
    const k = Math.floor((z - bounds.minZ) / cell);
    if (i >= 0 && i < width && k >= 0 && k < depth) blocked[k * width + i] = 1;
  };
  const a = [0, 0, 0], b = [0, 0, 0], c = [0, 0, 0];
  for (const { positions, indices } of meshes) {
    const count = indices ? indices.length : positions.length / 3;
    for (let t = 0; t + 2 < count; t += 3) {
      for (const [target, n] of [[a, 0], [b, 1], [c, 2]]) {
        const v = indices ? indices[t + n] : t + n;
        target[0] = positions[v * 3];
        target[1] = positions[v * 3 + 1];
        target[2] = positions[v * 3 + 2];
      }
      const minY = Math.min(a[1], b[1], c[1]);
      const maxY = Math.max(a[1], b[1], c[1]);
      if (maxY < low || minY > high) continue;
      if (Math.max(a[0], b[0], c[0]) < bounds.minX || Math.min(a[0], b[0], c[0]) > bounds.maxX) continue;
      if (Math.max(a[2], b[2], c[2]) < bounds.minZ || Math.min(a[2], b[2], c[2]) > bounds.maxZ) continue;
      // Sample the triangle densely enough that no cell is skipped.
      const span = Math.max(Math.hypot(a[0] - b[0], a[2] - b[2]), Math.hypot(b[0] - c[0], b[2] - c[2]), Math.hypot(c[0] - a[0], c[2] - a[2]),
        Math.abs(maxY - minY));
      const steps = Math.min(400, Math.max(1, Math.ceil(span / (cell * 0.5))));
      for (let i = 0; i <= steps; i += 1) {
        for (let j = 0; j <= steps - i; j += 1) {
          const u = i / steps, v = j / steps, w = 1 - u - v;
          const y = a[1] * w + b[1] * u + c[1] * v;
          if (y < low || y > high) continue;
          mark(a[0] * w + b[0] * u + c[0] * v, a[2] * w + b[2] * u + c[2] * v);
        }
      }
    }
  }
  // Grow the blocked cells by the radius: a disc of cells around each.
  const reach = Math.ceil(radius / cell);
  const offsets = [];
  for (let dz = -reach; dz <= reach; dz += 1) {
    for (let dx = -reach; dx <= reach; dx += 1) if (Math.hypot(dx, dz) * cell <= radius) offsets.push([dx, dz]);
  }
  const grown = new Uint8Array(width * depth);
  for (let k = 0; k < depth; k += 1) {
    for (let i = 0; i < width; i += 1) {
      if (!blocked[k * width + i]) continue;
      for (const [dx, dz] of offsets) {
        const x = i + dx, z = k + dz;
        if (x >= 0 && x < width && z >= 0 && z < depth) grown[z * width + x] = 1;
      }
    }
  }
  return { bounds, cell, width, depth, blocked: grown };
}

function isBlocked(grid, x, z) {
  const i = Math.floor((x - grid.bounds.minX) / grid.cell);
  const k = Math.floor((z - grid.bounds.minZ) / grid.cell);
  if (i < 0 || i >= grid.width || k < 0 || k >= grid.depth) return true;
  return grid.blocked[k * grid.width + i] === 1;
}

// Move from [x, z] by [dx, dz] in steps no longer than half a cell; where a
// step is blocked, keep whichever axis of it is free, so the walker slides
// along a wall or a rail.
function walk(grid, [x, z], [dx, dz]) {
  const length = Math.hypot(dx, dz);
  const steps = Math.max(1, Math.ceil(length / (grid.cell * 0.5)));
  let px = x, pz = z;
  for (let s = 0; s < steps; s += 1) {
    const sx = dx / steps, sz = dz / steps;
    if (!isBlocked(grid, px + sx, pz + sz)) {
      px += sx;
      pz += sz;
    } else if (!isBlocked(grid, px + sx, pz)) {
      px += sx;
    } else if (!isBlocked(grid, px, pz + sz)) {
      pz += sz;
    }
  }
  return [px, pz];
}

// The nearest open cell to a point, searching outward ring by ring.
function nearestOpen(grid, [x, z], maxRings = 60) {
  if (!isBlocked(grid, x, z)) return [x, z];
  for (let ring = 1; ring <= maxRings; ring += 1) {
    for (let a = 0; a < ring * 8; a += 1) {
      const angle = (a / (ring * 8)) * Math.PI * 2;
      const px = x + Math.cos(angle) * ring * grid.cell;
      const pz = z + Math.sin(angle) * ring * grid.cell;
      if (!isBlocked(grid, px, pz)) return [px, pz];
    }
  }
  return null;
}

module.exports = { DEFAULTS, buildWalkGrid, isBlocked, nearestOpen, walk };
