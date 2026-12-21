// GPU copies of three.js geometry, textures and materials, kept in step
// with their `version` counters. Nothing here decides what is drawn; it only
// makes sure what is drawn is on the GPU.
import {
  ClampToEdgeWrapping,
  MirroredRepeatWrapping,
  NearestFilter,
  NearestMipmapNearestFilter,
  SRGBColorSpace,
} from "three";
import bevelModel from "./bevel.js";
import { MATERIAL_BYTES } from "./shaders/common.js";
import skinModel from "./skin.js";

const { shadingModel } = skinModel;
const { FAR, halfFloat } = bevelModel;

// Position, normal, uv, colour, then a rounded edge's four distances
// (float16, metres) and angles (unorm8, of pi): bevel.js.
export const VERTEX_STRIDE = 48;
export const SKIN_STRIDE = 24;

export const VERTEX_LAYOUT = {
  arrayStride: VERTEX_STRIDE,
  attributes: [
    { shaderLocation: 0, offset: 0, format: "float32x3" },
    { shaderLocation: 1, offset: 12, format: "float32x3" },
    { shaderLocation: 2, offset: 24, format: "float32x2" },
    { shaderLocation: 3, offset: 32, format: "unorm8x4" },
    { shaderLocation: 6, offset: 36, format: "float16x4" },
    { shaderLocation: 7, offset: 44, format: "unorm8x4" },
  ],
};

export const SKIN_LAYOUT = {
  arrayStride: SKIN_STRIDE,
  attributes: [
    { shaderLocation: 4, offset: 0, format: "uint16x4" },
    { shaderLocation: 5, offset: 8, format: "float32x4" },
  ],
};

const TEXTURE_BITS = { map: 1, normalMap: 2, roughnessMap: 4, metalnessMap: 8, emissiveMap: 16 };
const MATERIAL_FLOATS = MATERIAL_BYTES / 4;

const align4 = (bytes) => Math.ceil(bytes / 4) * 4;

const geometryVersion = (geometry) => {
  let version = geometry.index ? geometry.index.version : 0;
  for (const name in geometry.attributes) version += geometry.attributes[name].version + 1;
  return version;
};

const isReady = (image) => {
  if (!image) return false;
  if (typeof HTMLImageElement !== "undefined" && image instanceof HTMLImageElement) return image.complete && image.naturalWidth > 0;
  if (image.data && image.width && image.height) return true;
  return (image.width ?? 0) > 0 && (image.height ?? 0) > 0;
};

const unorm8 = (x) => Math.round(Math.min(Math.max(x, 0), 1) * 255);

// The vertex stream: VERTEX_LAYOUT's bytes for `count` vertices of three.js
// attributes. Geometry without rounded edges gets distances far off and no
// angle, so nothing turns.
export function packVertices(attributes, count) {
  const { position, normal, uv, color, bevel, bend } = attributes;
  const bytes = new ArrayBuffer(count * VERTEX_STRIDE);
  const f = new Float32Array(bytes);
  const u16 = new Uint16Array(bytes);
  const u8 = new Uint8Array(bytes);
  const stride = VERTEX_STRIDE / 4;
  const far = halfFloat(FAR);
  for (let i = 0; i < count; i += 1) {
    const o = i * stride;
    f[o] = position.getX(i); f[o + 1] = position.getY(i); f[o + 2] = position.getZ(i);
    f[o + 3] = normal.getX(i); f[o + 4] = normal.getY(i); f[o + 5] = normal.getZ(i);
    if (uv) { f[o + 6] = uv.getX(i); f[o + 7] = uv.getY(i); }
    const c = o * 4 + 32;
    if (color) {
      u8[c] = unorm8(color.getX(i));
      u8[c + 1] = unorm8(color.getY(i));
      u8[c + 2] = unorm8(color.getZ(i));
      u8[c + 3] = color.itemSize > 3 ? unorm8(color.getW(i)) : 255;
    } else u8[c] = u8[c + 1] = u8[c + 2] = u8[c + 3] = 255;
    const h = (o * 4 + 36) / 2;
    if (bevel && bend) {
      u16[h] = halfFloat(bevel.getX(i)); u16[h + 1] = halfFloat(bevel.getY(i));
      u16[h + 2] = halfFloat(bevel.getZ(i)); u16[h + 3] = halfFloat(bevel.getW(i));
      const b = o * 4 + 44;
      u8[b] = unorm8(bend.getX(i) / Math.PI); u8[b + 1] = unorm8(bend.getY(i) / Math.PI);
      u8[b + 2] = unorm8(bend.getZ(i) / Math.PI); u8[b + 3] = unorm8(bend.getW(i) / Math.PI);
    } else {
      u16[h] = u16[h + 1] = u16[h + 2] = u16[h + 3] = far;
    }
  }
  return bytes;
}

const MIP_SHADER = /* wgsl */ `
struct Out { @builtin(position) position: vec4f, @location(0) uv: vec2f }
@vertex fn vs(@builtin(vertex_index) i: u32) -> Out {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  var out: Out;
  out.position = vec4f(p * 2.0 - 1.0, 0.0, 1.0);
  out.uv = vec2f(p.x, 1.0 - p.y);
  return out;
}
@group(0) @binding(0) var source: texture_2d<f32>;
@group(0) @binding(1) var linearSampler: sampler;
@fragment fn fs(in: Out) -> @location(0) vec4f {
  return textureSample(source, linearSampler, in.uv);
}
`;

// How many mip levels a texture gets: all of them, or as few as its
// userData.mips asks (an atlas whose pieces must not blend together).
export function mipLevels(texture, width, height) {
  if (texture.generateMipmaps === false) return 1;
  return Math.min(Math.floor(Math.log2(Math.max(width, height))) + 1, texture.userData?.mips ?? Infinity);
}

export class Resources {
  constructor(device, { anisotropy = 8 } = {}) {
    this.device = device;
    this.anisotropy = anisotropy;
    this.geometries = new WeakMap();
    this.textures = new WeakMap();
    this.samplers = new Map();
    this.materialIndex = new Map();
    this.materialList = [];
    this.materialBindGroups = new Map();
    this.materialData = new Float32Array(64 * MATERIAL_FLOATS);
    this.materialBuffer = null;
    this.mipPipelines = new Map();
    this.mipModule = device.createShaderModule({ code: MIP_SHADER, label: "mip" });
    this.mipSampler = device.createSampler({ minFilter: "linear", magFilter: "linear" });
    this.owned = new Set();
    const solid = (rgba, label) => {
      const texture = device.createTexture({ size: [1, 1], format: "rgba8unorm", usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST, label });
      device.queue.writeTexture({ texture }, new Uint8Array(rgba), { bytesPerRow: 4 }, [1, 1]);
      this.owned.add(texture);
      return texture.createView();
    };
    this.white = solid([255, 255, 255, 255], "white");
    this.flatNormal = solid([128, 128, 255, 255], "flat normal");
    this.materialLayout = device.createBindGroupLayout({
      label: "material",
      entries: [0, 1, 2, 3, 4].map((binding) => ({ binding, visibility: GPUShaderStage.FRAGMENT, texture: {} }))
        .concat([{ binding: 5, visibility: GPUShaderStage.FRAGMENT, sampler: {} }]),
    });
  }

  /* ------------------------------------------------------------ geometry */

  geometry(geometry) {
    const version = geometryVersion(geometry);
    let entry = this.geometries.get(geometry);
    if (entry && entry.version === version) return entry;
    if (!geometry.attributes.position) return null;
    if (!geometry.attributes.normal) geometry.computeVertexNormals();
    const { position, skinIndex, skinWeight } = geometry.attributes;
    const count = position.count;
    const bytes = packVertices(geometry.attributes, count);
    const reuse = entry && entry.vertexBytes === bytes.byteLength;
    const vertex = reuse ? entry.vertex : this.device.createBuffer({ size: bytes.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST, label: geometry.name || "geometry" });
    this.device.queue.writeBuffer(vertex, 0, bytes);

    let skin = null;
    if (skinIndex && skinWeight) {
      const skinBytes = new ArrayBuffer(count * SKIN_STRIDE);
      const joints = new Uint16Array(skinBytes);
      const weights = new Float32Array(skinBytes);
      for (let i = 0; i < count; i += 1) {
        joints[i * 12] = skinIndex.getX(i); joints[i * 12 + 1] = skinIndex.getY(i);
        joints[i * 12 + 2] = skinIndex.getZ(i); joints[i * 12 + 3] = skinIndex.getW(i);
        weights[i * 6 + 2] = skinWeight.getX(i); weights[i * 6 + 3] = skinWeight.getY(i);
        weights[i * 6 + 4] = skinWeight.getZ(i); weights[i * 6 + 5] = skinWeight.getW(i);
      }
      skin = reuse && entry.skin ? entry.skin : this.device.createBuffer({ size: skinBytes.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
      this.device.queue.writeBuffer(skin, 0, skinBytes);
    }

    let index = null;
    let indexFormat = "uint32";
    let indexCount = 0;
    if (geometry.index) {
      const source = geometry.index.array;
      indexCount = geometry.index.count;
      const wide = source instanceof Uint32Array || count > 65535;
      indexFormat = wide ? "uint32" : "uint16";
      const array = wide ? (source instanceof Uint32Array ? source : Uint32Array.from(source)) : (source instanceof Uint16Array ? source : Uint16Array.from(source));
      const size = align4(array.byteLength);
      index = reuse && entry.index && entry.indexBytes === size ? entry.index : this.device.createBuffer({ size, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
      if (array.byteLength % 4) {
        const padded = new Uint8Array(size);
        padded.set(new Uint8Array(array.buffer, array.byteOffset, array.byteLength));
        this.device.queue.writeBuffer(index, 0, padded);
      } else this.device.queue.writeBuffer(index, 0, array.buffer, array.byteOffset, array.byteLength);
    }
    if (entry && !reuse) {
      entry.vertex.destroy();
      entry.skin?.destroy();
      entry.index?.destroy();
    }
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    entry = {
      version,
      vertex,
      vertexBytes: bytes.byteLength,
      skin,
      index,
      indexBytes: index ? index.size : 0,
      indexFormat,
      count: geometry.index ? indexCount : count,
    };
    if (!this.geometries.has(geometry)) {
      geometry.addEventListener("dispose", () => this.releaseGeometry(geometry));
    }
    this.geometries.set(geometry, entry);
    return entry;
  }

  releaseGeometry(geometry) {
    const entry = this.geometries.get(geometry);
    if (!entry) return;
    entry.vertex.destroy();
    entry.skin?.destroy();
    entry.index?.destroy();
    this.geometries.delete(geometry);
  }

  /* ------------------------------------------------------------ textures */

  sampler(texture) {
    const wrap = (mode) => (mode === ClampToEdgeWrapping ? "clamp-to-edge" : mode === MirroredRepeatWrapping ? "mirror-repeat" : "repeat");
    const nearest = texture.magFilter === NearestFilter || texture.minFilter === NearestFilter || texture.minFilter === NearestMipmapNearestFilter;
    const anisotropy = nearest ? 1 : Math.max(1, Math.min(this.anisotropy, texture.anisotropy > 1 ? texture.anisotropy : this.anisotropy));
    const key = `${wrap(texture.wrapS)}:${wrap(texture.wrapT)}:${nearest}:${anisotropy}`;
    if (!this.samplers.has(key)) {
      this.samplers.set(key, this.device.createSampler({
        addressModeU: wrap(texture.wrapS),
        addressModeV: wrap(texture.wrapT),
        magFilter: nearest ? "nearest" : "linear",
        minFilter: nearest ? "nearest" : "linear",
        mipmapFilter: nearest ? "nearest" : "linear",
        maxAnisotropy: anisotropy,
      }));
    }
    return this.samplers.get(key);
  }

  // The texture's view on the GPU, or null while its image is not ready.
  texture(texture) {
    if (!texture) return null;
    let entry = this.textures.get(texture);
    if (entry && entry.version === texture.version) return entry.view;
    const image = texture.image;
    if (!isReady(image)) return entry?.view ?? null;
    const width = image.data ? image.width : image.naturalWidth || image.videoWidth || image.width;
    const height = image.data ? image.height : image.naturalHeight || image.videoHeight || image.height;
    const srgb = texture.colorSpace === SRGBColorSpace;
    const raw = Boolean(image.data);
    if (raw && !(image.data instanceof Uint8Array || image.data instanceof Uint8ClampedArray)) {
      // Float data textures are not used by materials Obscura draws.
      this.textures.set(texture, { version: texture.version, view: null });
      return null;
    }
    const format = srgb ? "rgba8unorm-srgb" : "rgba8unorm";
    const mips = mipLevels(texture, width, height);
    let gpu = entry?.gpu;
    if (!gpu || gpu.width !== width || gpu.height !== height || gpu.format !== format || gpu.mipLevelCount !== mips) {
      gpu?.destroy();
      gpu = this.device.createTexture({
        size: [width, height],
        format,
        mipLevelCount: mips,
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
        label: texture.name || "texture",
      });
    }
    if (raw) {
      const channels = image.data.length / (width * height);
      let data = image.data;
      if (channels !== 4) {
        data = new Uint8Array(width * height * 4);
        for (let i = 0; i < width * height; i += 1) {
          for (let c = 0; c < 4; c += 1) data[i * 4 + c] = c < channels ? image.data[i * channels + c] : c === 3 ? 255 : image.data[i * channels];
        }
      }
      if (texture.flipY) {
        const flipped = new Uint8Array(width * height * 4);
        for (let row = 0; row < height; row += 1) flipped.set(data.subarray((height - 1 - row) * width * 4, (height - row) * width * 4), row * width * 4);
        data = flipped;
      }
      this.device.queue.writeTexture({ texture: gpu }, data, { bytesPerRow: width * 4 }, [width, height]);
    } else {
      this.device.queue.copyExternalImageToTexture(
        { source: image, flipY: Boolean(texture.flipY) },
        { texture: gpu, premultipliedAlpha: Boolean(texture.premultiplyAlpha) },
        [width, height]
      );
    }
    if (mips > 1) this.generateMips(gpu);
    if (!entry) texture.addEventListener("dispose", () => this.releaseTexture(texture));
    entry = { version: texture.version, gpu, view: gpu.createView() };
    this.textures.set(texture, entry);
    return entry.view;
  }

  releaseTexture(texture) {
    const entry = this.textures.get(texture);
    entry?.gpu?.destroy();
    this.textures.delete(texture);
  }

  generateMips(texture) {
    let pipeline = this.mipPipelines.get(texture.format);
    if (!pipeline) {
      pipeline = this.device.createRenderPipeline({
        layout: "auto",
        vertex: { module: this.mipModule, entryPoint: "vs" },
        fragment: { module: this.mipModule, entryPoint: "fs", targets: [{ format: texture.format }] },
        primitive: { topology: "triangle-list" },
      });
      this.mipPipelines.set(texture.format, pipeline);
    }
    const encoder = this.device.createCommandEncoder({ label: "mips" });
    for (let level = 1; level < texture.mipLevelCount; level += 1) {
      const bindGroup = this.device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: texture.createView({ baseMipLevel: level - 1, mipLevelCount: 1 }) },
          { binding: 1, resource: this.mipSampler },
        ],
      });
      const pass = encoder.beginRenderPass({
        colorAttachments: [{ view: texture.createView({ baseMipLevel: level, mipLevelCount: 1 }), loadOp: "clear", storeOp: "store", clearValue: [0, 0, 0, 0] }],
      });
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, bindGroup);
      pass.draw(3);
      pass.end();
    }
    this.device.queue.submit([encoder.finish()]);
  }

  /* ----------------------------------------------------------- materials */

  // Register a material for this frame and return its index.
  material(material) {
    let index = this.materialIndex.get(material);
    if (index === undefined) {
      index = this.materialList.length;
      this.materialList.push(material);
      this.materialIndex.set(material, index);
    }
    return index;
  }

  // Write every registered material into the storage array and keep one
  // bind group of textures per material. `nits(material)` is the bridge's
  // emissive scale.
  writeMaterials(nits) {
    const count = Math.max(1, this.materialList.length);
    if (this.materialData.length < count * MATERIAL_FLOATS) {
      this.materialData = new Float32Array(Math.ceil(count * 1.5) * MATERIAL_FLOATS);
    }
    const data = this.materialData;
    const words = new Uint32Array(data.buffer);
    this.materialList.forEach((material, index) => {
      const o = index * MATERIAL_FLOATS;
      const unlit = material.isMeshBasicMaterial === true;
      const color = material.color ?? { r: 1, g: 1, b: 1 };
      data[o] = color.r; data[o + 1] = color.g; data[o + 2] = color.b; data[o + 3] = material.opacity ?? 1;
      const scale = nits(material);
      if (unlit) {
        data[o + 4] = data[o + 5] = data[o + 6] = 0;
        data[o + 7] = scale;
      } else {
        const e = material.emissive ?? { r: 0, g: 0, b: 0 };
        const k = (material.emissiveIntensity ?? 1) * scale;
        data[o + 4] = e.r * k; data[o + 5] = e.g * k; data[o + 6] = e.b * k; data[o + 7] = 0;
      }
      data[o + 8] = unlit ? 1 : material.roughness ?? 1;
      data[o + 9] = unlit ? 0 : material.metalness ?? 0;
      data[o + 10] = material.normalScale?.x ?? 1;
      data[o + 11] = material.alphaTest > 0 ? material.alphaTest : material.transparent ? 0 : 0;
      data[o + 12] = material.clearcoat ?? 0;
      data[o + 13] = material.clearcoatRoughness ?? 0;
      const sheenColor = material.sheenColor;
      data[o + 14] = material.sheen ? material.sheen : 0;
      data[o + 15] = material.sheenRoughness ?? 1;
      data[o + 16] = sheenColor?.r ?? 0; data[o + 17] = sheenColor?.g ?? 0; data[o + 18] = sheenColor?.b ?? 0;
      data[o + 19] = material.normalScale?.y ?? 1;
      const rows = (texture, at) => {
        if (texture) {
          if (texture.matrixAutoUpdate) texture.updateMatrix();
          const e = texture.matrix.elements;
          data[at] = e[0]; data[at + 1] = e[3]; data[at + 2] = e[6]; data[at + 3] = 0;
          data[at + 4] = e[1]; data[at + 5] = e[4]; data[at + 6] = e[7]; data[at + 7] = 0;
        } else {
          data.set([1, 0, 0, 0, 0, 1, 0, 0], at);
        }
      };
      rows(material.map ?? material.emissiveMap, o + 20);
      rows(material.normalMap ?? material.roughnessMap ?? material.metalnessMap, o + 28);
      let bits = 0;
      const views = {};
      for (const slot of Object.keys(TEXTURE_BITS)) {
        const view = this.texture(material[slot]);
        if (view) bits |= TEXTURE_BITS[slot];
        views[slot] = view;
      }
      words[o + 36] = bits;
      // The G-buffer's shading model: 0 lit, 1 unlit, 2 skin (skin.js).
      words[o + 37] = shadingModel(material);
      words[o + 38] = material.vertexColors ? 1 : 0;
      words[o + 39] = material.side === 2 ? 1 : 0;
      // Rounded edges (bevel.js): the fillet's radius in metres, and how
      // worn the paint is at them.
      data[o + 40] = material.userData?.bevel ?? 0;
      data[o + 41] = material.userData?.wear ?? 0;
      // A window with a room behind it (shaders/interior.js).
      data[o + 42] = material.userData?.interior ? 1 : 0;
      data[o + 43] = 0;
      this.bindMaterial(material, views);
    });
    const bytes = count * MATERIAL_BYTES;
    if (!this.materialBuffer || this.materialBuffer.size < bytes) {
      this.materialBuffer?.destroy();
      this.materialBuffer = this.device.createBuffer({ size: Math.ceil(count * 1.5) * MATERIAL_BYTES, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, label: "materials" });
      this.materialsChanged = true;
    }
    this.device.queue.writeBuffer(this.materialBuffer, 0, data.buffer, 0, bytes);
  }

  bindMaterial(material, views) {
    const sampled = material.map ?? material.normalMap ?? material.roughnessMap ?? material.emissiveMap;
    const sampler = sampled ? this.sampler(sampled) : this.sampler({ wrapS: 1000, wrapT: 1000 });
    const chosen = [views.map ?? this.white, views.normalMap ?? this.flatNormal, views.roughnessMap ?? this.white, views.metalnessMap ?? this.white, views.emissiveMap ?? this.white];
    const previous = this.materialBindGroups.get(material);
    if (previous && previous.sampler === sampler && previous.views.every((view, i) => view === chosen[i])) return;
    const bindGroup = this.device.createBindGroup({
      layout: this.materialLayout,
      entries: chosen.map((resource, binding) => ({ binding, resource })).concat([{ binding: 5, resource: sampler }]),
    });
    this.materialBindGroups.set(material, { bindGroup, sampler, views: chosen });
  }

  bindGroupFor(material) {
    return this.materialBindGroups.get(material)?.bindGroup;
  }

  dispose() {
    this.owned.forEach((texture) => texture.destroy());
    this.materialBuffer?.destroy();
  }
}
