// The scene's fixed surfaces as triangles for the GPU tracer: world-space
// positions, nine floats a triangle, and a record of four words a triangle:
//
//   u32 albedo   sRGB 8-bit r, g, b in the low bytes, flags in the top byte
//   f32 emissive r, g, b in nits
//
// Flag bit 0: double-sided. The albedo is the material colour times the
// texture averaged over the triangle's footprint, read from a box-filtered
// pyramid of the texture in linear light, so a large wall reads its mean
// colour and a small tile its own. shaders/trace.js unpacks the same layout.
// Each triangle also keeps its material's index (`materialOf`), so a glow
// that changes later (a lamp's shade, a screen) can be written into the
// records of that material's triangles without a rebuild.
//
// For rays that need more than the mean colour (reflections, the long
// exposure), a second record of four words says where the triangle lies on
// its material's picture (layers.js):
//
//   u32 x 3  the corners' UVs, two half floats each
//   u32      the vertex colours' mean, 8-bit square roots, in the low bytes;
//            the layer in the top byte (NO_LAYER: none, use the mean colour)
//
// Flag bit 1 of the first record: the layer is what the surface gives off
// (an unlit picture, a screen), not what it reflects.

const RECORD_WORDS = 4;
const SURFACE_WORDS = 4;
const FLAG_DOUBLE_SIDED = 1;
const FLAG_GLOW_LAYER = 2;
const NO_LAYER = 255;

const srgbToLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const linearToSrgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
const fract = (x) => x - Math.floor(x);

// Levels from the image down to one texel. `image` is { width, height, data }
// with RGBA bytes, rows from the top; `flipY` as three.js uses it.
function albedoPyramid(image, srgb, flipY = false) {
  const { width, height, data } = image;
  const first = new Float32Array(width * height * 3);
  for (let i = 0; i < width * height; i += 1) {
    for (let k = 0; k < 3; k += 1) {
      const value = data[i * 4 + k] / 255;
      first[i * 3 + k] = srgb ? srgbToLinear(value) : value;
    }
  }
  let level = { width, height, data: first };
  const levels = [level];
  while (level.width > 1 || level.height > 1) {
    const w = Math.max(1, level.width >> 1);
    const h = Math.max(1, level.height >> 1);
    const next = new Float32Array(w * h * 3);
    const fx = level.width / w;
    const fy = level.height / h;
    for (let y = 0; y < h; y += 1) {
      const y0 = Math.floor(y * fy), y1 = Math.max(y0 + 1, Math.floor((y + 1) * fy));
      for (let x = 0; x < w; x += 1) {
        const x0 = Math.floor(x * fx), x1 = Math.max(x0 + 1, Math.floor((x + 1) * fx));
        const sum = [0, 0, 0];
        for (let sy = y0; sy < y1; sy += 1) {
          for (let sx = x0; sx < x1; sx += 1) {
            const o = (sy * level.width + sx) * 3;
            sum[0] += level.data[o]; sum[1] += level.data[o + 1]; sum[2] += level.data[o + 2];
          }
        }
        const n = (x1 - x0) * (y1 - y0);
        next.set([sum[0] / n, sum[1] / n, sum[2] / n], (y * w + x) * 3);
      }
    }
    level = { width: w, height: h, data: next };
    levels.push(level);
  }
  levels.flipY = flipY;
  return levels;
}

// The linear colour at (u, v), from the level whose texels are about the
// size of `footprint` (in UV units). Coordinates wrap.
function samplePyramid(pyramid, u, v, footprint) {
  const base = pyramid[0];
  const size = Math.max(base.width, base.height);
  const index = Math.min(pyramid.length - 1, Math.max(0, Math.floor(Math.log2(Math.max(footprint * size, 1)))));
  const level = pyramid[index];
  const fu = fract(u);
  const fv = pyramid.flipY ? 1 - fract(v) : fract(v);
  const x = Math.min(level.width - 1, Math.floor(fu * level.width));
  const y = Math.min(level.height - 1, Math.floor(fv * level.height));
  const o = (y * level.width + x) * 3;
  return [level.data[o], level.data[o + 1], level.data[o + 2]];
}

// An IEEE half, rounded to nearest; what overflows is clamped.
const floatView = new Float32Array(1);
const wordView = new Uint32Array(floatView.buffer);
function toHalf(value) {
  floatView[0] = Math.min(65504, Math.max(-65504, Number.isFinite(value) ? value : 0));
  const word = wordView[0];
  const sign = (word >>> 16) & 0x8000;
  const exponent = ((word >>> 23) & 255) - 112;
  const mantissa = word & 0x7fffff;
  if (exponent <= 0) {
    if (exponent < -10) return sign;
    const shifted = (mantissa | 0x800000) >>> (1 - exponent);
    return sign | ((shifted + 0x1000) >>> 13);
  }
  return sign | Math.min(0x7bff, ((exponent << 10) | (mantissa >>> 13)) + ((mantissa >>> 12) & 1));
}

const packHalves = (a, b) => (toHalf(a) | (toHalf(b) << 16)) >>> 0;

const packTint = (rgb, layer) => {
  const byte = (c) => Math.round(Math.sqrt(Math.min(1, Math.max(0, c))) * 255);
  return (byte(rgb[0]) | (byte(rgb[1]) << 8) | (byte(rgb[2]) << 16) | (layer << 24)) >>> 0;
};

const packAlbedo = (rgb, flags) => {
  const byte = (c) => Math.round(linearToSrgb(Math.min(1, Math.max(0, c))) * 255);
  return (byte(rgb[0]) | (byte(rgb[1]) << 8) | (byte(rgb[2]) << 16) | (flags << 24)) >>> 0;
};

const unpackAlbedo = (word) => [word & 255, (word >>> 8) & 255, (word >>> 16) & 255].map((b) => srgbToLinear(b / 255));

// `meshes`: [{ positions (world xyz per vertex), index?, uvs?, colors?,
// colorSize?, flip?, start?, count?, material }] where start and count are in
// indices (or vertices without an index), as three.js draw ranges are, and
// `flip` reverses the winding (a mirrored transform, or a back-side
// material). `materials`: [{ color, pyramid?, uvTransform? ([a, b, c, d, e,
// f]: u' = au + bv + c, v' = du + ev + f), vertexColors?, emissive? (nits),
// doubleSided?, layer? (its picture in the texture array), glowLayer? }].
function packTriangles(meshes, materials) {
  const spans = meshes.map((mesh) => {
    const total = mesh.index ? mesh.index.length : mesh.positions.length / 3;
    const start = mesh.start ?? 0;
    const count = Math.min(mesh.count ?? total - start, total - start);
    return { start, triangles: Math.max(0, Math.floor(count / 3)) };
  });
  const count = spans.reduce((sum, span) => sum + span.triangles, 0);
  const positions = new Float32Array(count * 9);
  const records = new Uint32Array(count * RECORD_WORDS);
  const floats = new Float32Array(records.buffer);
  const surfaces = new Uint32Array(count * SURFACE_WORDS);
  const materialOf = new Uint32Array(count);
  const uv = [0, 0, 0, 0, 0, 0];
  let t = 0;
  meshes.forEach((mesh, m) => {
    const material = materials[mesh.material] ?? {};
    const color = material.color ?? [1, 1, 1];
    const emissive = material.emissive ?? [0, 0, 0];
    const layer = mesh.uvs ? material.layer ?? NO_LAYER : NO_LAYER;
    const flags = (material.doubleSided ? FLAG_DOUBLE_SIDED : 0) | (material.glowLayer && layer !== NO_LAYER ? FLAG_GLOW_LAYER : 0);
    const [a, b, c, d, e, f] = material.uvTransform ?? [1, 0, 0, 0, 1, 0];
    const { start, triangles } = spans[m];
    const corners = mesh.flip ? [0, 2, 1] : [0, 1, 2];
    const colors = material.vertexColors && mesh.colors ? mesh.colors : null;
    const colorSize = mesh.colorSize ?? 3;
    const tint = [0, 0, 0];
    for (let i = 0; i < triangles; i += 1, t += 1) {
      tint[0] = tint[1] = tint[2] = 0;
      for (let k = 0; k < 3; k += 1) {
        const at = start + i * 3 + corners[k];
        const vertex = mesh.index ? mesh.index[at] : at;
        if (colors) {
          tint[0] += colors[vertex * colorSize] / 3;
          tint[1] += colors[vertex * colorSize + 1] / 3;
          tint[2] += colors[vertex * colorSize + 2] / 3;
        }
        positions[t * 9 + k * 3] = mesh.positions[vertex * 3];
        positions[t * 9 + k * 3 + 1] = mesh.positions[vertex * 3 + 1];
        positions[t * 9 + k * 3 + 2] = mesh.positions[vertex * 3 + 2];
        if (mesh.uvs) {
          const u0 = mesh.uvs[vertex * 2], v0 = mesh.uvs[vertex * 2 + 1];
          uv[k * 2] = a * u0 + b * v0 + c;
          uv[k * 2 + 1] = d * u0 + e * v0 + f;
        }
      }
      let albedo = color;
      if (material.pyramid && mesh.uvs) {
        const us = [uv[0], uv[2], uv[4]], vs = [uv[1], uv[3], uv[5]];
        const footprint = Math.max(Math.max(...us) - Math.min(...us), Math.max(...vs) - Math.min(...vs));
        const texel = samplePyramid(material.pyramid, (us[0] + us[1] + us[2]) / 3, (vs[0] + vs[1] + vs[2]) / 3, footprint);
        albedo = [color[0] * texel[0], color[1] * texel[1], color[2] * texel[2]];
      }
      if (colors) albedo = [albedo[0] * tint[0], albedo[1] * tint[1], albedo[2] * tint[2]];
      const o = t * RECORD_WORDS;
      materialOf[t] = mesh.material;
      records[o] = packAlbedo(albedo, flags);
      floats[o + 1] = emissive[0];
      floats[o + 2] = emissive[1];
      floats[o + 3] = emissive[2];
      // Whole repeats of the texture are dropped, so the halves keep their
      // precision where a surface tiles far from the origin.
      const shiftU = mesh.uvs ? Math.floor(Math.min(uv[0], uv[2], uv[4])) : 0;
      const shiftV = mesh.uvs ? Math.floor(Math.min(uv[1], uv[3], uv[5])) : 0;
      const q = t * SURFACE_WORDS;
      if (mesh.uvs) for (let k = 0; k < 3; k += 1) surfaces[q + k] = packHalves(uv[k * 2] - shiftU, uv[k * 2 + 1] - shiftV);
      surfaces[q + 3] = packTint(colors ? tint : [1, 1, 1], layer);
    }
  });
  return { positions, records, surfaces, materialOf, count };
}

// The triangles in `order` (the BVH's), so a leaf's range indexes them directly.
function reorderTriangles(packed, order) {
  const positions = new Float32Array(order.length * 9);
  const records = new Uint32Array(order.length * RECORD_WORDS);
  const surfaces = new Uint32Array(order.length * SURFACE_WORDS);
  const materialOf = new Uint32Array(order.length);
  for (let i = 0; i < order.length; i += 1) {
    const source = order[i];
    positions.set(packed.positions.subarray(source * 9, source * 9 + 9), i * 9);
    records.set(packed.records.subarray(source * RECORD_WORDS, source * RECORD_WORDS + RECORD_WORDS), i * RECORD_WORDS);
    surfaces.set(packed.surfaces.subarray(source * SURFACE_WORDS, source * SURFACE_WORDS + SURFACE_WORDS), i * SURFACE_WORDS);
    materialOf[i] = packed.materialOf[source];
  }
  return { positions, records, surfaces, materialOf, count: order.length };
}

// The triangles of each material, by index: groups[m] lists material m's.
function groupByMaterial(materialOf, materialCount) {
  const counts = new Uint32Array(materialCount);
  for (const m of materialOf) counts[m] += 1;
  const groups = Array.from(counts, (n) => new Uint32Array(n));
  const filled = new Uint32Array(materialCount);
  materialOf.forEach((m, t) => {
    groups[m][filled[m]] = t;
    filled[m] += 1;
  });
  return groups;
}

// Writes `emissive` (nits) into the records of `triangles`. Returns the
// range of triangles written, { first, last }, for the upload, or null.
function setEmissive(records, triangles, emissive) {
  if (!triangles.length) return null;
  const floats = new Float32Array(records.buffer, records.byteOffset, records.length);
  let first = Infinity;
  let last = -1;
  for (const t of triangles) {
    const o = t * RECORD_WORDS;
    floats[o + 1] = emissive[0];
    floats[o + 2] = emissive[1];
    floats[o + 3] = emissive[2];
    if (t < first) first = t;
    if (t > last) last = t;
  }
  return { first, last };
}

// A three.js material's colour, linear, times `userData.albedo` where a scene
// corrects a photograph for the engine that lights it. The pictures and the
// rays both read it here, so a surface bounces the colour it shows.
const albedoOf = (material) => {
  const { r, g, b } = material.color ?? { r: 1, g: 1, b: 1 };
  const [x, y, z] = material.userData?.albedo ?? [1, 1, 1];
  return [r * x, g * y, b * z];
};

module.exports = { albedoOf, RECORD_WORDS, SURFACE_WORDS, FLAG_DOUBLE_SIDED, FLAG_GLOW_LAYER, NO_LAYER, toHalf, albedoPyramid, samplePyramid, packTriangles, reorderTriangles, groupByMaterial, setEmissive, unpackAlbedo };
