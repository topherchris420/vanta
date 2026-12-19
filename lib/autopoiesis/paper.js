// An edition is two square images. These routines are shared, byte for byte,
// by the offline renderer and the live instrument. No canvas or audio API.
const { shapes, centres, readPaper, readFold } = require("./folds");

// Pre-cut horizontal runs. We pair each span with the exact pixels across
// the centre, so that moving a scrap twice really does put it back.
function cutPaper(size) {
  const scale = size / 1000;
  const runs = shapes.slice(0, 5).map((polygon) => {
    const strips = [];
    for (let y = 0; y < size; y++) {
      const v = (y + 0.5) / scale, crossings = [];
      for (let i = 0; i < polygon.length; i++) {
        const [x1, y1] = polygon[i], [x2, y2] = polygon[(i + 1) % polygon.length];
        if ((v < y1) === (v < y2)) continue;
        const x = x1 + (v - y1) * (x2 - x1) / (y2 - y1);
        crossings.push(Math.ceil(x * scale - 0.5));
      }
      crossings.sort((a, b) => a - b);
      for (let i = 0; i < crossings.length; i += 2) {
        strips.push([y, crossings[i], crossings[i + 1]]);
      }
    }
    return strips;
  });
  const turned = runs.map((r) => r.map(([y, a, b]) => [size - 1 - y, size - b, size - a]));
  return [...runs, ...turned.reverse()];
}

const inks = {
  vermilion: [237, 46, 22], gold: [248, 169, 21], leaf: [72, 153, 52],
  cobalt: [18, 55, 188], charcoal: [25, 24, 29], paper: [250, 244, 222],
};

function tint(sheet, index, colour, depth, stripe) {
  const { width, data } = sheet.image;
  const unit = 1000 / width;
  const [cx, cy] = centres[index];
  const { angle, offset, breadth } = stripe;
  const sin = Math.sin(angle), cos = Math.cos(angle);
  // A small splayed nib with a broken, nearly dry edge.
  for (const [y, start, end] of sheet.runs[index]) {
    const dy = (y + 0.5) * unit - cy;
    for (let x = start; x < end; x++) {
      const dx = (x + 0.5) * unit - cx;
      const v = dx * sin + dy * cos - offset;
      const distance = Math.abs(v + 4.4 * Math.sin(0.028 * (dx * cos - dy * sin)));
      if (distance > breadth) continue;
      const i = 4 * (y * width + x);
      const dot = ((Math.imul(x + y * 7, 11939) ^ Math.imul(y + 51 * x, 71011)) & 255) / 255;
      const ridges = 0.74 + 0.23 * Math.sin(3.3 * v) - 0.22 * dot;
      const mix = depth * ridges * Math.min(1, (breadth - distance) / 3);
      const ink = Math.abs(distance - breadth * 0.82) < 0.85 ? inks.paper : colour;
      for (let k = 0; k < 3; k++) data[i + k] += (ink[k] - data[i + k]) * mix;
    }
  }
  sheet.notes[index] = readFold(sheet.image, index);
  sheet.version++;
}

// Sharp attacks run from carmine to violet across the stereo field. A
// sustained tone leaves cooler ink. Silence has no pen and cannot fill a hole.
function impress(sheet, mark) {
  const { index, edge, weight, balance, beat, echo } = mark;
  if (weight < 0.015 || !sheet.notes[index]) return;
  const colour = edge > 0.66 ? (balance < -0.05 ? [149, 19, 107] : inks.vermilion)
    : edge > 0.405 ? (balance > 0.1 ? inks.gold : [7, 156, 120])
      : edge > 0.28 ? (balance > 0 ? [41, 75, 211] : [252, 216, 72]) : [11, 57, 147];
  tint(sheet, index, echo?.colour ?? colour, echo ? 0.99 : 0.87, {
    angle: (index % 2 ? -0.27 : 0.34) + balance * 0.85 + (echo ? (echo.key - 5.5) * 0.09 : 0),
    offset: (beat % 5 - 2) * 13 + 9 * (edge - 0.5),
    breadth: 3 + 12.6 * weight + (echo ? 5 + 14 * echo.focus : 0),
  });
}

// Restore only holes that actually caught attacks. The new scraps come
// from the print of VIII at the moment of return. Five short strokes keep
// the loudest unheard note in each 50 ms part of the missing quarter-second.
function inlay(sheet, portrait, attacks, palette) {
  const { width, data } = sheet.image;
  if (portrait.width !== width || portrait.height !== width || portrait.data.length !== data.length) {
    throw new Error("Fit the returning portrait to the paper");
  }
  const filled = [];
  for (let index = 0; index < sheet.notes.length; index++) {
    if (sheet.notes[index]) continue;
    const parts = Array(5).fill(null);
    for (const note of attacks) {
      if (note.index !== index) continue;
      if (!parts[note.rib] || parts[note.rib].level < note.level) parts[note.rib] = note;
    }
    if (!parts.some(Boolean)) continue;
    for (const [y, a, b] of sheet.runs[index]) {
      const begin = 4 * (y * width + a), end = 4 * (y * width + b);
      data.set(portrait.data.subarray(begin, end), begin);
    }
    parts.forEach((note, rib) => {
      if (!note) return;
      tint(sheet, index, palette[note.key], 0.96, {
        angle: (index % 2 ? -0.43 : 0.29) + (note.key - 5.5) * 0.054,
        offset: (rib - 2) * 14,
        breadth: 9 + Math.min(1, note.level * 2) * 16,
      });
    });
    if (sheet.notes[index]) filled.push(index);
  }
  return filled;
}

function makeEdition(image) {
  const size = image.width;
  if (size !== image.height || size % 2 || image.data.length !== 4 * size * size) {
    throw new Error("Expected an even, square RGBA sheet");
  }
  const runs = cutPaper(size);
  const recto = { width: size, height: size, data: image.data.slice() };
  const verso = { width: size, height: size, data: image.data.slice() };
  const reverse = new Uint32Array(verso.data.buffer);
  reverse.reverse();
  // The blind impression is visible, but falls below the ink threshold.
  for (const strips of runs) {
    for (const [y, a, b] of strips) {
      for (let x = a; x < b; x++) {
        const pos = 4 * (y * size + x);
        const tooth = ((Math.imul(x + y * size, 113) ^ Math.imul(y, 71)) & 15) - 8;
        const shadow = Math.max(0, 1 - Math.min(x - a, b - x) * 112 / size);
        const tone = tooth - 22 * shadow;
        for (let k = 0; k < 3; k++) verso.data[pos + k] = inks.paper[k] + tone;
      }
    }
  }
  const sheets = [recto, verso].map((side) => ({
    image: side, notes: readPaper(side), version: 0, runs,
  }));
  const front = new Uint32Array(recto.data.buffer);
  function pass(index, side = 0) {
    const id = side ? 9 - index : index;
    for (const [y, a, b] of runs[id]) {
      for (let i = y * size + a; i < y * size + b; i++) {
        const j = front.length - 1 - i, tmp = front[i];
        front[i] = reverse[j];
        reverse[j] = tmp;
      }
    }
    sheets[0].notes[id] = readFold(recto, id);
    sheets[1].notes[9 - id] = readFold(verso, 9 - id);
    sheets[0].version++;
    sheets[1].version++;
  }
  function rub(index, side, ink) {
    const sheet = sheets[side];
    const direction = index % 2 ? -1 : 1;
    for (const m of [-1, 0, 1]) {
      tint(sheet, index, inks[ink], 1, {
        angle: direction * (0.60 + m * 0.07), offset: m * 27, breadth: 27,
      });
    }
  }
  function receive(pixels) {
    if (pixels.width !== size || pixels.height !== size) throw new Error("Fit the returning image to the square");
    // Keep the backing store referenced by pass(). Only the B impression changes.
    verso.data.set(pixels.data);
    sheets[1].notes = readPaper(verso);
    sheets[1].version++;
  }
  return { sheets, pass, rub, receive };
}

module.exports = { makeEdition, impress, inlay, inks };
