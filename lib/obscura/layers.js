// The pictures on the scene's fixed surfaces, for rays: one layer of a
// texture array for each material with a map, LAYER_SIZE texels square, with
// its mips. A lit material's layer is its map times its colour, so a ray
// reads what the surface reflects in one fetch; a glowing one's is the map
// alone, which the tracer scales against its mean (the last mip).
//
// Pure, so the filtering is checked in node: averages are taken in linear
// light and stored as sRGB bytes.

const LAYER_SIZE = 256;
const LAYER_LEVELS = Math.log2(LAYER_SIZE) + 1;
// The byte that names a layer keeps its last value for "none" (triangles.js).
const MAX_LAYERS = 160;

const TO_LINEAR = Float32Array.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});
const FROM_LINEAR = Uint8Array.from({ length: 4097 }, (_, i) => {
  const c = i / 4096;
  return Math.round((c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055) * 255);
});
const encode = (c) => FROM_LINEAR[Math.round(Math.min(1, Math.max(0, c)) * 4096)];

// `image`: { width, height, data } RGBA bytes, rows from the top. Row 0 of
// the result is v = 0, as the GPU samples it: `flipY` as three.js uses it.
// Returns the mips, largest first: [{ size, data: Uint8Array RGBA sRGB }].
function layerMips(image, { srgb = true, flipY = false, color = [1, 1, 1], size = LAYER_SIZE } = {}) {
  const { width, height, data } = image;
  let level = new Float32Array(size * size * 3);
  for (let y = 0; y < size; y += 1) {
    const row = flipY ? size - 1 - y : y;
    const y0 = Math.floor((row * height) / size);
    const y1 = Math.max(y0 + 1, Math.floor(((row + 1) * height) / size));
    for (let x = 0; x < size; x += 1) {
      const x0 = Math.floor((x * width) / size);
      const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * width) / size));
      let r = 0, g = 0, b = 0;
      for (let sy = y0; sy < y1; sy += 1) {
        for (let sx = x0; sx < x1; sx += 1) {
          const o = (sy * width + sx) * 4;
          r += srgb ? TO_LINEAR[data[o]] : data[o] / 255;
          g += srgb ? TO_LINEAR[data[o + 1]] : data[o + 1] / 255;
          b += srgb ? TO_LINEAR[data[o + 2]] : data[o + 2] / 255;
        }
      }
      const n = (x1 - x0) * (y1 - y0);
      const o = (y * size + x) * 3;
      level[o] = (r / n) * color[0];
      level[o + 1] = (g / n) * color[1];
      level[o + 2] = (b / n) * color[2];
    }
  }
  const mips = [];
  for (let s = size; ; s >>= 1) {
    const bytes = new Uint8Array(s * s * 4);
    for (let i = 0; i < s * s; i += 1) {
      bytes[i * 4] = encode(level[i * 3]);
      bytes[i * 4 + 1] = encode(level[i * 3 + 1]);
      bytes[i * 4 + 2] = encode(level[i * 3 + 2]);
      bytes[i * 4 + 3] = 255;
    }
    mips.push({ size: s, data: bytes });
    if (s === 1) return mips;
    const half = s >> 1;
    const next = new Float32Array(half * half * 3);
    for (let y = 0; y < half; y += 1) {
      for (let x = 0; x < half; x += 1) {
        const a = (y * 2 * s + x * 2) * 3;
        const b = a + s * 3;
        const o = (y * half + x) * 3;
        for (let k = 0; k < 3; k += 1) next[o + k] = (level[a + k] + level[a + 3 + k] + level[b + k] + level[b + 3 + k]) / 4;
      }
    }
    level = next;
  }
}

module.exports = { LAYER_LEVELS, LAYER_SIZE, MAX_LAYERS, layerMips };
