// The cabins behind the ship's windows. At twenty to midnight most
// passengers were in bed: a lit window is one cabin awake, and the ship's
// side is a scatter of dark glass, drawn curtains glowing, curtains parted
// on a lit room and a few left open. Each pane gets coordinates of its own
// (metres from its lower corner, along its wall and up) and a seed; the
// G-buffer (lib/obscura/shaders/interior.js) looks through the glass into a
// room behind it, lit or dark by the seed.
// Pure, so it is checked in node.

const { INTERIOR } = require("../obscura/shaders/interior");

const CABIN = {
  // The room behind a pane, in metres (its floor `sill` below the pane's
  // lower edge, centred on the pane, `depth` deep), and the share of
  // windows in each state: the engine's, which draws them.
  room: INTERIOR.room,
  shares: INTERIOR.shares,
  // What each gives off on average, relative to drawn curtains lit from
  // behind: a parted pair is mostly curtain, an open window a lit room
  // seen at an angle, a dark room next to nothing.
  levels: { dark: 0.01, drawn: 1, parted: 0.95, open: 0.9 },
};
const STATES = ["dark", "drawn", "parted", "open"];

function windowState(seed) {
  let edge = 0;
  for (const state of STATES) {
    edge += CABIN.shares[state];
    if (seed < edge) return state;
  }
  return STATES[STATES.length - 1];
}

// What the windows give off on average, as a share of drawn curtains: the
// traced scene (bounced light) sees this, not each window.
const tracedShare = () => STATES.reduce((sum, state) => sum + CABIN.shares[state] * CABIN.levels[state], 0);

// Where a ray from the glass, inside the room's box (lo, hi), leaves it: the
// face and the distance. Room coordinates: x across the pane, y up from the
// pane's lower edge, z into the room. The reference for the WGSL.
function roomHit(origin, dir, { lo, hi }) {
  let best = Infinity;
  let face = "back";
  const names = [["left", "right"], ["floor", "ceiling"], ["back", "back"]];
  for (let k = 0; k < 3; k += 1) {
    if (dir[k] === 0) continue;
    const bound = dir[k] > 0 ? hi[k] : lo[k];
    const t = (bound - origin[k]) / dir[k];
    if (t < best) {
      best = t;
      face = names[k][dir[k] > 0 ? 1 : 0];
    }
  }
  return { face, t: best };
}

// A seed from a pane's corner, stable from build to build.
function seedOf(x, y, z) {
  let h = Math.imul(Math.round(x * 100), 73856093) ^ Math.imul(Math.round(y * 100), 19349663) ^ Math.imul(Math.round(z * 100), 83492791);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

// The panes of one window (its sashes, or the lights either side of a
// mullion) are separate pieces a few centimetres apart in the same wall:
// joined, so a window is one room, lit or dark as a whole. Each pane gets
// `window`, the box of the window it is in.
const SASH_GAP = 0.1;
function joinSashes(panes) {
  const owner = panes.map((_, i) => i);
  const find = (i) => {
    while (owner[i] !== i) {
      owner[i] = owner[owner[i]];
      i = owner[i];
    }
    return i;
  };
  // Neighbours by a grid on the floor plan, cells wider than any window.
  const cell = 2.5;
  const grid = new Map();
  const keyOf = (x, z) => `${x},${z}`;
  panes.forEach((pane, i) => {
    if (!pane.upright) return;
    const cx = Math.floor((pane.min[0] + pane.max[0]) / (2 * cell));
    const cz = Math.floor((pane.min[2] + pane.max[2]) / (2 * cell));
    pane.cell = [cx, cz];
    const key = keyOf(cx, cz);
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push(i);
  });
  const gap = (a, b, k) => Math.max(a.min[k] - b.max[k], b.min[k] - a.max[k]);
  const overlap = (a, b, k) => Math.min(a.max[k], b.max[k]) - Math.max(a.min[k], b.min[k]);
  panes.forEach((a, i) => {
    if (!a.upright) return;
    const across = a.along === 0 ? 2 : 0;
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dz = -1; dz <= 1; dz += 1) {
        for (const j of grid.get(keyOf(a.cell[0] + dx, a.cell[1] + dz)) ?? []) {
          if (j <= i) continue;
          const b = panes[j];
          if (b.along !== a.along || gap(a, b, across) > 0.02) continue;
          const side = gap(a, b, a.along) <= SASH_GAP && overlap(a, b, 1) > 0.5 * Math.min(a.height, b.height);
          const stacked = gap(a, b, 1) <= SASH_GAP && overlap(a, b, a.along) > 0.5 * Math.min(a.width, b.width);
          if (side || stacked) owner[find(j)] = find(i);
        }
      }
    }
  });
  const windows = new Map();
  panes.forEach((pane, i) => {
    const root = find(i);
    let window = windows.get(root);
    if (!window) {
      window = { min: [...pane.min], max: [...pane.max] };
      windows.set(root, window);
    }
    for (let k = 0; k < 3; k += 1) {
      window.min[k] = Math.min(window.min[k], pane.min[k]);
      window.max[k] = Math.max(window.max[k], pane.max[k]);
    }
    pane.window = window;
  });
  return [...windows.values()];
}

// Each pane (a connected piece of the windows' mesh): uvs in metres from
// its window's lower corner along its wall and up, and a colour of (seed,
// width / 4, height / 4, axis) for its window, axis 1 when the wall runs
// along x, 0.5 along z, and 0 for a pane that is not upright (a skylight),
// which has no room.
function paneUvs(geometry) {
  const position = geometry.attributes.position;
  const count = position.count;
  const index = geometry.index ? geometry.index.array : null;
  const triangles = index ? index.length / 3 : count / 3;
  const vertexOf = (t, k) => (index ? index[t * 3 + k] : t * 3 + k);
  // Vertices welded by position, joined through their triangles.
  const ids = new Map();
  const welded = new Uint32Array(count);
  for (let v = 0; v < count; v += 1) {
    const key = `${Math.round(position.getX(v) * 1e4)},${Math.round(position.getY(v) * 1e4)},${Math.round(position.getZ(v) * 1e4)}`;
    if (!ids.has(key)) ids.set(key, ids.size);
    welded[v] = ids.get(key);
  }
  const parent = Uint32Array.from({ length: ids.size }, (_, i) => i);
  const find = (i) => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  for (let t = 0; t < triangles; t += 1) {
    const a = find(welded[vertexOf(t, 0)]);
    for (let k = 1; k < 3; k += 1) {
      const b = find(welded[vertexOf(t, k)]);
      if (a !== b) parent[b] = a;
    }
  }
  const boxes = new Map();
  for (let v = 0; v < count; v += 1) {
    const root = find(welded[v]);
    let box = boxes.get(root);
    if (!box) {
      box = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
      boxes.set(root, box);
    }
    const p = [position.getX(v), position.getY(v), position.getZ(v)];
    for (let k = 0; k < 3; k += 1) {
      box.min[k] = Math.min(box.min[k], p[k]);
      box.max[k] = Math.max(box.max[k], p[k]);
    }
  }
  const shape = (box) => {
    const size = box.max.map((x, k) => x - box.min[k]);
    // Upright when its height is not its thinnest side; it lies in the wall
    // along its wider horizontal side.
    box.upright = size[1] > Math.min(size[0], size[2]);
    box.along = size[0] >= size[2] ? 0 : 2;
    box.axis = box.upright ? (box.along === 0 ? 1 : 0.5) : 0;
    box.width = size[box.along];
    box.height = size[1];
  };
  for (const box of boxes.values()) shape(box);
  const windows = joinSashes([...boxes.values()]);
  for (const box of windows) {
    shape(box);
    box.seed = seedOf(box.min[0], box.min[1], box.min[2]);
  }
  const uv = new Float32Array(count * 2);
  const color = new Float32Array(count * 4);
  for (let v = 0; v < count; v += 1) {
    const box = boxes.get(find(welded[v])).window;
    const p = [position.getX(v), position.getY(v), position.getZ(v)];
    uv[v * 2] = p[box.along] - box.min[box.along];
    uv[v * 2 + 1] = p[1] - box.min[1];
    color[v * 4] = box.seed;
    color[v * 4 + 1] = box.width / 4;
    color[v * 4 + 2] = box.height / 4;
    color[v * 4 + 3] = box.axis;
  }
  return { uv, color };
}

module.exports = { CABIN, paneUvs, roomHit, tracedShare, windowState };
