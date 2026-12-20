// Run after rendering the .scd files. Pass a reel name to pack just one.
const fs = require("node:fs");
const path = require("node:path");
const { RATE, lengths, wav, unpack } = require("../../lib/autopoiesis/reels");
const out = path.resolve(__dirname, "../../public/autopoiesis");
fs.mkdirSync(out, { recursive: true });

const only = process.argv[2];
if (only && !Object.hasOwn(lengths, only)) throw Error("Unknown reel");
for (const [name, seconds] of Object.entries(lengths)) {
  if (only && name !== only) continue;
  const wave = fs.readFileSync(path.join(__dirname, name + ".wav"));
  const start = wave.indexOf("data") + 8;
  if (start < 44 || wave.readUInt32LE(24) !== RATE || wave.readUInt16LE(22) !== 1 ||
      wave.readUInt16LE(34) !== 32 || wave.readUInt16LE(20) !== 3) {
    throw Error("Expected mono float 48 kHz from SuperCollider");
  }
  const frames = seconds.map((t) => Math.round(t * RATE));
  const file = wav(frames.reduce((x, n) => x + n, 0), 1);
  const pcm = new DataView(file.buffer);
  let dst = 44;
  frames.forEach((length, i) => {
    const origin = start + 4 * (4800 + 3 * RATE * i);
    const source = Float32Array.from({ length }, (_, j) => wave.readFloatLE(origin + j * 4));
    const peak = source.reduce((x, y) => Math.max(x, Math.abs(y)), 0);
    if (!Number.isFinite(peak) || peak < 0.002) throw Error("Empty reel cell " + i);
    source.forEach((x, j) => {
      pcm.setInt16(dst, Math.round(x * 30000 / peak * Math.min(1, (length - j) / 280)), true);
      dst += 2;
    });
  });
  unpack(file, name);
  fs.writeFileSync(path.join(out, name + ".wav"), file);
  console.log(name, frames.length, "voices,", file.length, "bytes");
}
