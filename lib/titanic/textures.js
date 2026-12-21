// Surface detail for the ship, generated rather than painted: the set's
// meshes carry flat colours, and the near view needs what a camera would
// find on them. Each kind gives three tiles: a detail map that multiplies
// the palette colour (sRGB bytes), a roughness map (green channel scales the
// material's roughness) and a tangent-space normal map. Tiles repeat in
// world metres (lib/titanic/ship.js projects the UVs), so a plank is a
// plank's width wherever it is.
//
// - deck: yellow-pine planks about 4 1/4 in. wide, laid fore and aft, with
//   black pitch in the seams, staggered butt joints, grain and scrubbing.
// - paint: enamelled steel plates about 6 ft wide, lapped and riveted, the
//   paint's slight orange peel.
// - steel: the same plating, rougher and more worn.
// - wood: varnished hardwood grain.
// - metal: polished brass and bronze, smeared where hands touch.
// - cloth: the weave of canvas and rope.
// - wool: overcoat twill, two threads over and two under, each row a
//   thread along from the last, so the ribs climb at 45 degrees.
// - curtain: what a lit cabin shows through its window, drawn curtains
//   lit from behind: the light through each fold falls with the cloth's
//   slope, and the gathers where it doubles over pass less. An emission
//   map (linear), not a detail map.
// Pure, so it is checked in node.

const TILE_METRES = {
  deck: [1.404, 5.6],
  paint: [1.83, 1.22],
  steel: [1.83, 1.22],
  wood: [0.6, 1.2],
  metal: [0.5, 0.5],
  cloth: [0.25, 0.25],
  wool: [0.02, 0.02],
  glass: [1, 1],
  glow: [1, 1],
  curtain: [0.9, 1.6],
};

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Tileable value noise on a lattice of `cells` per side.
function latticeNoise(seed, cellsX, cellsY) {
  const random = mulberry(seed);
  const values = Float32Array.from({ length: cellsX * cellsY }, random);
  const at = (i, j) => values[(((j % cellsY) + cellsY) % cellsY) * cellsX + (((i % cellsX) + cellsX) % cellsX)];
  return (u, v) => {
    const x = u * cellsX, y = v * cellsY;
    const i = Math.floor(x), j = Math.floor(y);
    let fx = x - i, fy = y - j;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    const a = at(i, j) + (at(i + 1, j) - at(i, j)) * fx;
    const b = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * fx;
    return a + (b - a) * fy;
  };
}

function fbm(seed, cellsX, cellsY, octaves = 4) {
  const layers = Array.from({ length: octaves }, (_, o) => latticeNoise(seed + o * 101, cellsX * 2 ** o, cellsY * 2 ** o));
  return (u, v) => {
    let sum = 0, amplitude = 0.5, norm = 0;
    for (const layer of layers) {
      sum += amplitude * layer(u, v);
      norm += amplitude;
      amplitude *= 0.5;
    }
    return sum / norm;
  };
}

const clamp01 = (x) => Math.max(0, Math.min(1, x));
const smooth = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

// A height field (0 to 1, wrapping) to a normal map, with `strength` metres
// of relief per unit height across a tile `metres` wide.
function normalsFrom(height, width, depth, metres, strength) {
  const out = new Uint8Array(width * depth * 4);
  const sx = width / metres[0];
  const sy = depth / metres[1];
  const h = (x, y) => height[(((y % depth) + depth) % depth) * width + (((x % width) + width) % width)];
  for (let y = 0; y < depth; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const dx = (h(x + 1, y) - h(x - 1, y)) * 0.5 * sx * strength;
      const dy = (h(x, y + 1) - h(x, y - 1)) * 0.5 * sy * strength;
      const l = Math.hypot(dx, dy, 1);
      const o = (y * width + x) * 4;
      out[o] = Math.round((-dx / l * 0.5 + 0.5) * 255);
      out[o + 1] = Math.round((-dy / l * 0.5 + 0.5) * 255);
      out[o + 2] = Math.round((1 / l * 0.5 + 0.5) * 255);
      out[o + 3] = 255;
    }
  }
  return out;
}

function grey(values, width, depth) {
  const out = new Uint8Array(width * depth * 4);
  for (let i = 0; i < width * depth; i += 1) {
    const g = Math.round(clamp01(values[i]) * 255);
    out[i * 4] = g;
    out[i * 4 + 1] = g;
    out[i * 4 + 2] = g;
    out[i * 4 + 3] = 255;
  }
  return out;
}

function deck(size) {
  const width = size, depth = size * 2;
  const metres = TILE_METRES.deck;
  const planks = 13;
  const seam = 0.0065 / (metres[0] / planks); // seam as a share of a plank
  const random = mulberry(1912);
  const tone = Array.from({ length: planks * 4 }, () => 0.87 + random() * 0.13);
  const butts = Array.from({ length: planks }, () => random());
  const grain = fbm(7, 3, 48, 4);
  const fine = latticeNoise(11, 40, 640);
  const scrub = fbm(23, 4, 8, 3);
  const detail = new Float32Array(width * depth);
  const rough = new Float32Array(width * depth);
  const height = new Float32Array(width * depth);
  for (let y = 0; y < depth; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const u = x / width, v = y / depth;
      const across = u * planks;
      const plank = Math.floor(across);
      const inPlank = across - plank;
      // One length of plank per tile, butted at a staggered place.
      const along = (v + butts[plank]) % 1;
      const piece = Math.floor(v + butts[plank]);
      const inPiece = along;
      const edge = Math.min(inPlank, 1 - inPlank);
      const butt = Math.min(inPiece, 1 - inPiece) * metres[1] / (metres[0] / planks);
      const caulk = 1 - smooth(seam * 0.5, seam * 1.4, Math.min(edge, butt * 1.0));
      const g = grain(u * 0.2 + plank * 0.37, v) * 0.6 + fine(u, v) * 0.4;
      const wood = tone[plank * 4 + (piece % 4)] * (0.86 + 0.18 * g) * (0.93 + 0.1 * scrub(u, v));
      const i = y * width + x;
      detail[i] = wood * (1 - caulk) + 0.07 * caulk;
      rough[i] = 0.86 + 0.14 * (1 - g) * (1 - caulk) + 0.14 * caulk;
      // Pitch sits a little below the boards; boards crown slightly.
      height[i] = 1 - caulk * 0.8 - (1 - Math.sin(Math.PI * inPlank)) * 0.08 + g * 0.06;
    }
  }
  return { width, depth, metres, detail: grey(detail, width, depth), roughness: grey(rough, width, depth), normal: normalsFrom(height, width, depth, metres, 0.0035) };
}

function plating(size, { worn }) {
  const width = size, depth = size;
  const metres = TILE_METRES.paint;
  const peel = latticeNoise(31, 96, 64);
  const blotch = fbm(37, 3, 2, 4);
  const detail = new Float32Array(width * depth);
  const rough = new Float32Array(width * depth);
  const height = new Float32Array(width * depth);
  const rivetPitch = 0.07;
  const rivetRadius = 0.011;
  for (let y = 0; y < depth; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const u = x / width, v = y / depth;
      const mx = u * metres[0], my = v * metres[1];
      // A plate edge at the tile's left and bottom: a lap a few millimetres
      // proud, with a row of rivets just inside it.
      const fromSeamX = Math.min(mx, metres[0] - mx);
      const fromSeamY = Math.min(my, metres[1] - my);
      const lap = (1 - smooth(0.002, 0.006, fromSeamX)) + (1 - smooth(0.002, 0.006, fromSeamY));
      const rowX = Math.abs(mx - 0.035);
      const rowY = Math.abs(my - 0.035);
      const along = (t) => Math.abs(((t / rivetPitch) % 1) - 0.5) * rivetPitch;
      const rivetA = Math.hypot(rowX, along(my));
      const rivetB = Math.hypot(rowY, along(mx));
      const rivet = Math.max(0, 1 - Math.min(rivetA, rivetB) / rivetRadius);
      const b = blotch(u, v);
      const i = y * width + x;
      const wear = worn ? 0.85 + 0.15 * b : 0.95 + 0.05 * b;
      detail[i] = wear * (1 - 0.06 * lap) * (1 - (worn ? 0.12 : 0.04) * rivet * rivet);
      rough[i] = (worn ? 0.8 : 0.88) + 0.12 * peel(u, v) + 0.1 * (1 - b);
      height[i] = peel(u, v) * 0.02 + Math.sqrt(rivet) * 0.6 + Math.min(1, lap) * 0.25;
    }
  }
  return { width, depth, metres, detail: grey(detail, width, depth), roughness: grey(rough, width, depth), normal: normalsFrom(height, width, depth, metres, 0.006) };
}

function wood(size) {
  const width = size, depth = size;
  const metres = TILE_METRES.wood;
  const grain = fbm(41, 6, 1, 5);
  const rings = latticeNoise(43, 64, 4);
  const detail = new Float32Array(width * depth);
  const rough = new Float32Array(width * depth);
  const height = new Float32Array(width * depth);
  for (let y = 0; y < depth; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const u = x / width, v = y / depth;
      const g = grain(u, v);
      const stripe = 0.5 + 0.5 * Math.sin((u * 38 + g * 9 + rings(u, v) * 2) * Math.PI);
      const i = y * width + x;
      detail[i] = 0.78 + 0.22 * stripe * (0.7 + 0.3 * g);
      rough[i] = 0.85 + 0.15 * stripe;
      height[i] = stripe * 0.08;
    }
  }
  return { width, depth, metres, detail: grey(detail, width, depth), roughness: grey(rough, width, depth), normal: normalsFrom(height, width, depth, metres, 0.0008) };
}

function metal(size) {
  const width = size, depth = size;
  const metres = TILE_METRES.metal;
  const smear = fbm(51, 4, 4, 5);
  const scratch = latticeNoise(53, 256, 8);
  const detail = new Float32Array(width * depth);
  const rough = new Float32Array(width * depth);
  const height = new Float32Array(width * depth);
  for (let y = 0; y < depth; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const u = x / width, v = y / depth;
      const s = smear(u, v);
      const i = y * width + x;
      detail[i] = 0.82 + 0.18 * s;
      rough[i] = 0.55 + 0.45 * smooth(0.3, 0.75, s) + 0.1 * scratch(u, v);
      height[i] = scratch(u, v) * 0.02;
    }
  }
  return { width, depth, metres, detail: grey(detail, width, depth), roughness: grey(rough, width, depth), normal: normalsFrom(height, width, depth, metres, 0.0005) };
}

function cloth(size) {
  const width = size, depth = size;
  const metres = TILE_METRES.cloth;
  const threads = 70;
  const slub = fbm(61, 8, 8, 3);
  const detail = new Float32Array(width * depth);
  const rough = new Float32Array(width * depth);
  const height = new Float32Array(width * depth);
  for (let y = 0; y < depth; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const u = x / width, v = y / depth;
      const warp = Math.sin(u * threads * Math.PI * 2);
      const weft = Math.sin(v * threads * Math.PI * 2);
      const over = (Math.floor(u * threads) + Math.floor(v * threads)) % 2 ? warp : weft;
      const i = y * width + x;
      const s = slub(u, v);
      detail[i] = 0.8 + 0.12 * over + 0.1 * s;
      rough[i] = 0.95;
      height[i] = 0.5 + 0.5 * over;
    }
  }
  return { width, depth, metres, detail: grey(detail, width, depth), roughness: grey(rough, width, depth), normal: normalsFrom(height, width, depth, metres, 0.0004) };
}

function wool(size) {
  const width = size, depth = size;
  const metres = TILE_METRES.wool;
  const threads = 32;
  const fuzz = latticeNoise(83, 64, 64);
  const detail = new Float32Array(width * depth);
  const rough = new Float32Array(width * depth).fill(0.95);
  const height = new Float32Array(width * depth);
  for (let y = 0; y < depth; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const u = (x / width) * threads, v = (y / depth) * threads;
      const i = y * width + x;
      const warpOver = (((Math.floor(u) - Math.floor(v)) % 4) + 4) % 4 < 2;
      // A round thread, whichever is on top; the other lies below it.
      const across = warpOver ? u % 1 : v % 1;
      height[i] = (warpOver ? 0.4 : 0) + 0.5 * Math.sin(Math.PI * across) + 0.1 * fuzz(x / width, y / depth);
      detail[i] = 0.75 + 0.25 * height[i];
    }
  }
  return { width, depth, metres, detail: grey(detail, width, depth), roughness: grey(rough, width, depth), normal: normalsFrom(height, width, depth, metres, 0.0003) };
}

function curtain(size) {
  const width = size, depth = size;
  const metres = TILE_METRES.curtain;
  const folds = 11;
  const random = mulberry(1514);
  const depthOf = Array.from({ length: folds }, () => 0.6 + random() * 0.4);
  const weave = latticeNoise(71, 180, 6);
  const sway = fbm(73, 2, 3, 3);
  const glow = new Float32Array(width * depth);
  for (let y = 0; y < depth; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const u = x / width, v = y / depth;
      // Folds hang straight and drift a little along their length.
      const across = u * folds + (sway(u, v) - 0.5) * 0.6;
      const fold = ((Math.floor(across) % folds) + folds) % folds;
      const t = across - Math.floor(across);
      // Light through a fold: brightest where the cloth faces the window,
      // darkest in the gather where two layers overlap.
      const facing = Math.sin(Math.PI * t) ** 0.6;
      const gather = 1 - 0.55 * Math.exp(-(((t - 0.02) / 0.06) ** 2)) - 0.55 * Math.exp(-(((t - 0.98) / 0.06) ** 2));
      const value = (0.3 + 0.7 * facing * depthOf[fold]) * gather * (0.94 + 0.06 * weave(u, v));
      glow[y * width + x] = value;
    }
  }
  const rgba = new Uint8Array(width * depth * 4);
  for (let i = 0; i < width * depth; i += 1) {
    const g = Math.round(clamp01(glow[i]) * 255);
    rgba.set([g, g, g, 255], i * 4);
  }
  return { width, depth, metres, emission: rgba };
}

function makeSurface(kind, size = 512) {
  switch (kind) {
    case "deck": return deck(size);
    case "paint": return plating(size, { worn: false });
    case "steel": return plating(size, { worn: true });
    case "wood": return wood(size);
    case "metal": return metal(size);
    case "cloth": return cloth(Math.min(size, 256));
    case "wool": return wool(Math.min(size, 256));
    case "curtain": return curtain(Math.min(size, 256));
    default: return null;
  }
}

module.exports = { TILE_METRES, fbm, latticeNoise, makeSurface, normalsFrom };
