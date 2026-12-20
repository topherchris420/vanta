// An open score. Compress a pull into two impressions (navy and vermilion).
// Only these two strengths are retrieved from the audio. The colour changes,
// missing letters and blunt edges on the return trip are part of the piece.
const { SIZE, sheet, limit, cut } = require("./difference");

const titles = ["Two left feet", "A stair for the ear", "The hinge", "Pronouns", "An open hand"];
const couplets = [
  ["i tie a thread to my mouth", "it goes out walking"],
  ["there is a stair inside your ear", "each step comes home alone"],
  ["when you turn the corner", "i feel it here"],
  ["i said my", "you heard your", "the thread said neither"],
  ["i open my hand", "and my mouth goes on ahead"],
];
const descriptions = [
  "A walker with red lenses and crossed legs carries a fine thread between open hands.",
  "A patterned staircase runs through a giant ear to a mouth. A second eye hangs in the air.",
  "Two profiles form the sides of a cello. A chequered bow crosses both mouths.",
  "A strip of woven black and white cloth breaks at a yellow curve. The words run in different directions.",
  "A hand reaches out of a red cuff to catch the strings of a crescent moon.",
];

function readPrint({ data, width, height }) {
  const ink = sheet();
  const w = width / SIZE, h = height / SIZE;
  for (let x = 0; x < SIZE; x++) {
    const line = cut(ink, x);
    for (let y = 0; y < SIZE; y++) {
      let b = 0, r = 0, n = 0;
      for (let v = Math.floor(h * y); v < Math.floor((y + 1) * h); v++) {
        for (let u = Math.floor(w * x); u < Math.floor((x + 1) * w); u++) {
          const j = 4 * (v * width + u);
          const navy = limit((238 - data[j]) / 212);
          const vermilion = limit((231 - data[j+1]) / 182);
          const yellow = limit((205 - data[j+2]) / 171);
          b += navy;
          r += limit((1 - navy) * (vermilion * 0.72 + yellow * 0.28) + navy * limit((114 - data[j+2]) / 80));
          n++;
        }
      }
      line[y * 2] = b / n;
      line[y * 2 + 1] = r / n;
    }
  }
  return ink;
}

// One eyelet. Left and right determine which side of the fold puckers.
// Measured energy in the preceding beat changes the direction of the mark.
const home = { x: 0.5, y: 0.5 };
function indent(line, x, point = home, impulse = 0) {
  const out = new Float32Array(line.length);
  const pressure = point.drawn ? 1 : 2 * Math.hypot(point.x - 0.5, point.y - 0.5);
  const amount = limit(pressure) * 0.73;
  const a = (x + 0.5) / SIZE;
  const fold = point.drawn ? point.y : limit(point.y + (point.x - 0.5) * (a - point.x) * 0.98
    + 0.052 * Math.sin(10 * a + impulse * 2), 0.018, 0.982);
  const step = Math.round(fold * (SIZE - 1));
  const shift = Math.round((point.x - 0.5) * 18 + impulse * 3);
  for (let y = 0; y < SIZE; y++) {
    const d = y - step;
    const back = Math.round(limit(step - d + shift, 0, SIZE - 1));
    const pull = amount * limit(1 - Math.abs(d) / 22);
    const stitch = limit((2.4 - Math.abs(d)) * pressure * 1.55);
    const warp = Math.round(limit(y + shift * (d > 0 ? 1 : -1) * 0.35, 0, SIZE - 1));
    for (let k = 0; k < 2; k++) {
      const tone = line[warp * 2 + k] * (1 - pull) + line[back * 2 + 1 - k] * pull;
      out[y * 2 + k] = tone * (1 - stitch) + (k === 1 ? 1 : 0) * stitch;
    }
  }
  return { line: out, fold, pressure: limit(pressure), shift };
}

// Return a little of the preceding page in reverse time. This calls for
// an actual reading of the stereo difference of the previous performance.
function borrow(line, earlier, amount) {
  if (!earlier || !amount) return line;
  const out = new Float32Array(line.length);
  for (let y = 0; y < SIZE; y++) {
    const flipped = 2 * (SIZE - y - 1);
    out[2 * y] = line[2 * y] * (1 - amount) + earlier[flipped + 1] * amount;
    out[2 * y + 1] = line[2 * y + 1] * (1 - amount) + earlier[flipped] * amount;
  }
  return out;
}

function pigment(b, r) {
  // Both inks give a dark overprint. The red plate is yellow at half pressure.
  const g = limit((r - 0.43) / 0.52);
  const bright = limit(1 - Math.abs(0.39 - r) / 0.36);
  return [
    247 - 223 * b + 6 * bright - 12 * g,
    232 - 179 * b - (1 - b) * (35 * bright + 174 * g) - 30 * b * g,
    202 - 65 * b - (1 - b) * Math.min(166, r * 387) - 97 * b * r,
  ];
}

// A second block, cut to show what can be heard. Use the same drawing
// for a live overprint and for a page wholly reconstructed from a file.
function strike(g, line, x, width, offset = 0) {
  const dx = width / SIZE;
  const rgb = c => "rgb(" + c.map(Math.round).join(",") + ")";
  for (let y = 0; y < SIZE; y++) {
    const b = limit(line[2*y]), r = limit(line[2*y+1]);
    const color = pigment(b, r);
    const u = offset + x * dx, v = y * dx;
    const t = Math.sin(x*123.1 + y*301.34);
    g.fillStyle = rgb(color);
    g.fillRect(u-0.2, v-0.2, dx+0.6, dx+0.6);
    const skew = (x+y) % 2 ? 1 : -1;
    g.fillStyle = rgb(color.map((c,i) => c * (0.83 + 0.12*t) + (i === 2 ? 7 : 0)));
    g.beginPath();
    g.moveTo(u, v + dx * (skew > 0 ? 0 : 0.87));
    g.lineTo(u + dx, v + dx * (skew > 0 ? 0.51 : 0.37));
    g.lineTo(u + dx, v + dx * (skew > 0 ? 0.86 : 0.02));
    g.closePath(); g.fill();
    g.fillStyle = "rgba(255,244,219," + (0.14 + 0.09*t) + ")";
    g.fillRect(u + dx * (0.63 + 0.32*t), v + dx * 0.12, dx * 0.088, dx * (0.48 + 0.29*t));
  }
}
function impression(canvas, ink, size = 1200, end = SIZE) {
  canvas.width = size; canvas.height = size;
  const g = canvas.getContext("2d");
  g.fillStyle = "#f4e5c5";
  g.fillRect(0,0,size,size);
  for (let x=0; x<end; x++) strike(g,cut(ink,x),x,size);
}

module.exports = { titles, couplets, descriptions, readPrint, home, indent, borrow, strike, impression };
