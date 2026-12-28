// The one texture the gas is made of: a strip of turbulence, seamless along
// its length and drawn out in the direction the gas flows. Seeded, so the same
// strip comes out every time.
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");

const WIDTH = 512;
const HEIGHT = 128;

const hash = (x, y, seed) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};
const smooth = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const noise = (x, y, period, seed) => {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const u = smooth(x - x0);
  const v = smooth(y - y0);
  const at = (i, j) => hash(((x0 + i) % period + period) % period, y0 + j, seed);
  const top = at(0, 0) * (1 - u) + at(1, 0) * u;
  const bottom = at(0, 1) * (1 - u) + at(1, 1) * u;
  return top * (1 - v) + bottom * v;
};

const pixels = Buffer.alloc((WIDTH * 4 + 1) * HEIGHT);
for (let y = 0; y < HEIGHT; y += 1) {
  const row = y * (WIDTH * 4 + 1);
  for (let x = 0; x < WIDTH; x += 1) {
    let sum = 0;
    let weight = 0;
    // Each octave is several times finer across the flow than along it.
    for (let octave = 0; octave < 5; octave += 1) {
      const along = 3 * 2 ** octave;
      const across = 5 * 2 ** octave;
      const share = 0.62 ** octave;
      const warp = noise((x / WIDTH) * 4, (y / HEIGHT) * 3, 4, 91) - 0.5;
      const value = noise((x / WIDTH) * along, (y / HEIGHT + warp * 0.16) * across, along, 7 + octave);
      // Ridged: thin bright threads with soft gaps, not cotton wool.
      sum += (1 - Math.abs(value * 2 - 1)) ** 2 * share;
      weight += share;
    }
    // Fades out across the flow, so a strip never shows a cut edge.
    const across = Math.sin((Math.PI * (y + 0.5)) / HEIGHT);
    const value = Math.min(1, Math.max(0, (sum / weight - 0.16) * 1.75)) * across ** 0.8;
    const byte = Math.round(value * 255);
    const offset = row + 1 + x * 4;
    pixels[offset] = 255;
    pixels[offset + 1] = 255;
    pixels[offset + 2] = 255;
    pixels[offset + 3] = byte;
  }
}

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = (buffer) => {
  let c = 0xffffffff;
  for (const byte of buffer) c = crcTable[(c ^ byte) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc(body), body.length + 4);
  return out;
};
const header = Buffer.alloc(13);
header.writeUInt32BE(WIDTH, 0);
header.writeUInt32BE(HEIGHT, 4);
header.set([8, 6, 0, 0, 0], 8);

const target = path.resolve(process.argv[2] ?? path.join(__dirname, "../../public/effekseer/plasma.png"));
fs.writeFileSync(target, Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk("IHDR", header),
  chunk("IDAT", zlib.deflateSync(pixels, { level: 9 })),
  chunk("IEND", Buffer.alloc(0)),
]));
console.log(`${target}: ${fs.statSync(target).size} bytes`);
