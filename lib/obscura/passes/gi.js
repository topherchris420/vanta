// Global illumination: the scene's fixed triangles in a BVH on the GPU, the
// probe volume that carries bounced light (shaders/probes.js), the traced
// lamp shadows (shaders/visibility.js) and the ambient occlusion
// (shaders/ao.js). The lighting pass reads all of it through `lightingGroup`,
// and the reflection and glass passes trace the same scene through
// `sceneResources`.
//
// The BVH is built on the CPU from the meshes the bridge calls static, in
// slices that yield to the page, and rebuilt when that set changes (or a
// texture it reads finishes loading). Until the first one is ready the
// lighting falls back to its flat ambient and lamps are unshadowed.
import trianglesLib from "../triangles.js";
import bvhLib from "../bvh.js";
import probesLib from "../probes.js";
import lightChangeLib from "../lightChange.js";
import layersLib from "../layers.js";
import probeProgram from "../shaders/probes.js";

const { albedoPyramid, groupByMaterial, packTriangles, reorderTriangles, setEmissive, RECORD_WORDS } = trianglesLib;
const { buildBvhSteps } = bvhLib;
const { lightChanged } = lightChangeLib;
const { LAYER_LEVELS, LAYER_SIZE, MAX_LAYERS, layerMips } = layersLib;
const { createProbeGrid, probeAtlas } = probesLib;
const { IRRADIANCE_INTERIOR, DISTANCE_INTERIOR } = probeProgram;

const SPACING = 0.5;
const RAYS = 96;
const MAX_PROBES = 32768;
const MAX_CAPSULES = 64;
const GI_BYTES = 176;
// The light a probe keeps per frame's worth of updates. Light changes the
// engine knows of (a lamp, night, the sun) lower it for a few cycles, so a
// long memory averages the rays' noise without slowing those down.
const HYSTERESIS = 0.99;
const SHARPNESS = 50;
const ENERGY = 0.95;
const NORMAL_BIAS = 0.25;
// Updates of every probe after a change before the volume settles and a
// still room stops drawing: the boost below, then enough cycles at the full
// memory to average the rays' noise.
const SETTLE_CYCLES = 20;
// After the light changes (a lamp, night, the sun), hysteresis starts this
// low and returns to its base over BOOST_CYCLES updates of every probe: a
// closed room's bounced light otherwise lingers, each bounce feeding the
// next from the last answer.
const BOOST_HYSTERESIS = 0.25;
const BOOST_CYCLES = 6;
const PYRAMID_SIZE = 128;

const BACK_SIDE = 1;
const DOUBLE_SIDE = 2;

const yieldToPage = () => new Promise((resolve) => setTimeout(resolve, 0));

function imageReady(texture) {
  const image = texture?.image;
  if (!image) return false;
  if (image.data) return true;
  if (typeof image.complete === "boolean") return image.complete && image.naturalWidth > 0;
  return (image.width ?? 0) > 0;
}

// RGBA bytes of a texture, at most `limit` on a side, or null.
function readPixels(texture, limit = PYRAMID_SIZE) {
  const image = texture.image;
  try {
    if (image.data && image.width && image.height) {
      const { width, height, data } = image;
      if (!(data instanceof Uint8Array || data instanceof Uint8ClampedArray) || data.length < width * height * 4) return null;
      const step = Math.max(1, Math.ceil(Math.max(width, height) / limit));
      const w = Math.ceil(width / step), h = Math.ceil(height / step);
      const out = new Uint8Array(w * h * 4);
      for (let y = 0; y < h; y += 1) {
        for (let x = 0; x < w; x += 1) out.set(data.subarray(((y * step) * width + x * step) * 4, ((y * step) * width + x * step) * 4 + 4), (y * w + x) * 4);
      }
      return { width: w, height: h, data: out };
    }
    const width = image.naturalWidth || image.videoWidth || image.width;
    const height = image.naturalHeight || image.videoHeight || image.height;
    if (!width || !height) return null;
    const scale = Math.min(1, limit / Math.max(width, height));
    const w = Math.max(1, Math.round(width * scale)), h = Math.max(1, Math.round(height * scale));
    const canvas = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(w, h) : Object.assign(document.createElement("canvas"), { width: w, height: h });
    const context = canvas.getContext("2d", { willReadFrequently: true });
    context.drawImage(image, 0, 0, w, h);
    return { width: w, height: h, data: context.getImageData(0, 0, w, h).data };
  } catch {
    // A cross-origin image, or one the browser will not draw: colour only.
    return null;
  }
}

const textureRows = (texture) => {
  if (!texture) return undefined;
  if (texture.matrixAutoUpdate) texture.updateMatrix();
  const e = texture.matrix.elements;
  return [e[0], e[3], e[6], e[1], e[4], e[7]];
};

const mean = (pyramid) => {
  const top = pyramid[pyramid.length - 1].data;
  return [top[0], top[1], top[2]];
};

// A random rotation (Shoemake), as a column-major 4 x 4.
function randomRotation() {
  const [u1, u2, u3] = [Math.random(), Math.random(), Math.random()];
  const a = Math.sqrt(1 - u1), b = Math.sqrt(u1);
  const [x, y, z, w] = [a * Math.sin(2 * Math.PI * u2), a * Math.cos(2 * Math.PI * u2), b * Math.sin(2 * Math.PI * u3), b * Math.cos(2 * Math.PI * u3)];
  return [
    1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0,
    2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0,
    2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0,
    0, 0, 0, 1,
  ];
}

export class GiPass {
  constructor(device, modules, frameLayout, { probesPerFrame = 2048 } = {}) {
    this.device = device;
    this.probesPerFrame = probesPerFrame;
    this.pyramids = new WeakMap();
    this.positionsCache = new WeakMap();
    this.signature = "";
    this.building = null;
    this.bvh = null;
    this.grid = null;
    this.cursor = 0;
    this.updates = 0;
    this.settleUntil = 0;
    this.lightLevels = null;
    this.parity = 0;
    this.frame = 0;

    const compute = GPUShaderStage.COMPUTE;
    const storage = (readOnly) => ({ buffer: { type: readOnly ? "read-only-storage" : "storage" } });
    const tex = (sampleType = "float") => ({ texture: { sampleType } });
    const out = { storageTexture: { access: "write-only", format: "rgba16float" } };
    const layout = (label, entries) => device.createBindGroupLayout({ label, entries: entries.map(([binding, entry]) => ({ binding, visibility: compute, ...entry })) });

    this.probeBuffers = layout("probe buffers", [
      [0, { buffer: { type: "uniform" } }],
      [1, storage(true)], [2, storage(true)], [3, storage(true)], [4, storage(true)],
      [5, storage(false)], [6, storage(false)], [7, storage(false)], [8, storage(true)],
    ]);
    this.probeSample = layout("probe sampling", [
      [0, tex()], [1, tex()], [4, { sampler: {} }], [5, tex("depth")], [6, { sampler: { type: "comparison" } }], [7, tex()],
    ]);
    this.probeWrite = layout("probe writing", [[2, out], [3, out]]);
    this.aoLayout = layout("ao", [[0, tex("depth")], [1, tex("unfilterable-float")], [2, out]]);
    this.visibilityInputs = layout("visibility inputs", [
      [0, tex()], [1, tex("unfilterable-float")], [2, tex("depth")], [3, tex("unfilterable-float")], [4, tex("unfilterable-float")], [5, out],
    ]);
    this.visibilityScene = layout("visibility scene", [
      [0, { buffer: { type: "uniform" } }],
      [1, storage(true)], [2, storage(true)], [3, storage(true)], [4, storage(true)], [5, storage(true)],
    ]);
    // What the lighting pass binds as its group 3 (6: the traced reflections;
    // 7 and 8: the per-pixel gather and its guide).
    this.lightingLayout = layout("lighting gi", [
      [0, { buffer: { type: "uniform" } }], [1, storage(true)], [2, tex()], [3, tex()], [4, tex("unfilterable-float")], [5, tex("unfilterable-float")],
      [6, tex("unfilterable-float")], [7, tex("unfilterable-float")], [8, tex("unfilterable-float")],
    ]);

    const sampling = [this.probeBuffers, this.probeSample];
    const writing = [this.probeBuffers, this.probeWrite];
    const programs = {
      trace: [modules.probes, "cs_trace", sampling],
      blendIrradiance: [modules.probes, "cs_blend_irradiance", sampling],
      blendDistance: [modules.probes, "cs_blend_distance", sampling],
      writeIrradiance: [modules.probes, "cs_write_irradiance", writing],
      writeDistance: [modules.probes, "cs_write_distance", writing],
      classify: [modules.probes, "cs_classify", sampling],
      ao: [modules.ao, "cs_ao", [this.aoLayout]],
      visibility: [modules.visibility, "cs_visibility", [this.visibilityInputs, this.visibilityScene]],
    };
    // Compiled asynchronously; the engine awaits `compiled` before the first frame.
    this.pipelines = {};
    this.compiled = Promise.all(Object.entries(programs).map(async ([name, [module, entryPoint, groups]]) => {
      this.pipelines[name] = await device.createComputePipelineAsync({
        label: entryPoint,
        layout: device.createPipelineLayout({ bindGroupLayouts: [frameLayout, ...groups] }),
        compute: { module, entryPoint },
      });
    }));

    this.uniform = device.createBuffer({ size: GI_BYTES, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, label: "gi" });
    this.uniformData = new ArrayBuffer(GI_BYTES);
    this.capsules = device.createBuffer({ size: MAX_CAPSULES * 32, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, label: "capsules" });
    this.capsuleCount = 0;
    this.linearSampler = device.createSampler({ minFilter: "linear", magFilter: "linear" });
    const empty = (label, size = 16) => device.createBuffer({ size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, label });
    // Stand-ins until the scene's BVH and the probe volume exist.
    this.blank = {
      nodes: empty("no bvh", 32),
      positions: empty("no triangles", 36),
      records: empty("no records"),
      states: empty("no probes"),
      atlas: device.createTexture({ size: [1, 1], format: "rgba16float", usage: GPUTextureUsage.TEXTURE_BINDING, label: "no atlas" }).createView(),
      surfaces: empty("no surfaces"),
      layers: device.createTexture({ size: [1, 1, 1], format: "rgba8unorm-srgb", usage: GPUTextureUsage.TEXTURE_BINDING, label: "no layers" }).createView({ dimension: "2d-array" }),
    };
  }

  // Half-resolution AO and the two visibility histories follow the picture.
  resize(width, height, gbuffer) {
    const device = this.device;
    const target = (w, h, label) => device.createTexture({
      size: [Math.max(1, w), Math.max(1, h)],
      format: "rgba16float",
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
      label,
    });
    this.aoTexture?.destroy();
    this.visibilityTextures?.forEach((texture) => texture.destroy());
    this.size = [width, height];
    this.aoSize = [Math.ceil(width / 2), Math.ceil(height / 2)];
    this.aoTexture = target(...this.aoSize, "ao");
    this.aoView = this.aoTexture.createView();
    this.visibilityTextures = [target(width, height, "visibility a"), target(width, height, "visibility b")];
    this.visibilityViews = this.visibilityTextures.map((texture) => texture.createView());
    this.aoGroup = device.createBindGroup({
      layout: this.aoLayout,
      entries: [gbuffer.depth, gbuffer.normal, this.aoView].map((resource, binding) => ({ binding, resource })),
    });
    // Frame by frame, each history is read while the other is written.
    this.visibilityGroups = [0, 1].map((parity) => device.createBindGroup({
      layout: this.visibilityInputs,
      entries: [gbuffer.albedo, gbuffer.normal, gbuffer.depth, gbuffer.motion, this.visibilityViews[1 - parity], this.visibilityViews[parity]]
        .map((resource, binding) => ({ binding, resource })),
    }));
    this.lightingGroups = null;
  }

  // Start (or restart) the BVH build when the static set changes, and
  // bring the traced scene's glows up to date.
  prepare(statics, bridge) {
    const parts = [];
    for (const draw of statics) {
      const material = draw.material;
      const maps = [material.map, material.emissiveMap].map((texture) => (texture ? (imageReady(texture) ? texture.id : "pending") : "-"));
      parts.push(`${draw.object.id}:${draw.start}:${draw.count}:${material.id}:${maps.join(",")}`);
    }
    const signature = parts.join("|");
    if (signature !== this.signature && !this.building) {
      this.signature = signature;
      const build = this.build(statics, bridge).catch((error) => {
        console.warn("Obscura could not build the GI scene", error);
      });
      this.building = build.finally(() => {
        this.building = null;
      });
    }
    this.refreshEmissive(bridge);
  }

  // The mean of the texture a material glows with: its map if unlit, its
  // emissive map if not. Read once, at the build: screens redraw theirs.
  glowAverage(material) {
    const pyramid = this.pyramid(material.isMeshBasicMaterial === true ? material.map : material.emissiveMap);
    return pyramid ? mean(pyramid) : [1, 1, 1];
  }

  // What a material gives off in the traced scene, in nits: an unlit
  // material its colour (it is black to light), a lit one its emissive.
  emissiveOf(material, bridge, average) {
    const nits = bridge.emissive(material);
    if (material.isMeshBasicMaterial === true) {
      const color = material.color ? [material.color.r, material.color.g, material.color.b] : [1, 1, 1];
      return [color[0] * average[0] * nits, color[1] * average[1] * nits, color[2] * average[2] * nits];
    }
    if (!material.emissive) return [0, 0, 0];
    // Windows whose rooms are lit or dark one by one give off, on average,
    // this share of what their material says (shaders/interior.js).
    const k = (material.emissiveIntensity ?? 1) * nits * (material.userData?.tracedShare ?? 1);
    return [material.emissive.r * average[0] * k, material.emissive.g * average[1] * k, material.emissive.b * average[2] * k];
  }

  // A glow that changed since the build (a lamp's shade lit, a screen
  // switched on) is written into its triangles' records. Only materials
  // that can glow are followed. A glow alone does not restart the settling
  // (something that pulses would keep the volume converging for ever); a
  // lamp that changes its light does, in update().
  refreshEmissive(bridge) {
    const traced = this.bvh;
    if (!traced?.glowing.length) return;
    let first = Infinity;
    let last = -1;
    for (const source of traced.glowing) {
      const emissive = this.emissiveOf(source.material, bridge, source.average);
      if (emissive.every((value, k) => Math.abs(value - source.emissive[k]) <= 1e-3 * Math.max(1, source.emissive[k]))) continue;
      source.emissive = emissive;
      const range = setEmissive(traced.cpuRecords, traced.groups[source.index], emissive);
      if (!range) continue;
      first = Math.min(first, range.first);
      last = Math.max(last, range.last);
    }
    if (last < 0) return;
    const words = RECORD_WORDS;
    this.device.queue.writeBuffer(traced.records, first * words * 4, traced.cpuRecords.buffer, traced.cpuRecords.byteOffset + first * words * 4, (last - first + 1) * words * 4);
  }

  worldPositions(object) {
    const cached = this.positionsCache.get(object);
    const matrix = object.matrixWorld.elements;
    if (cached && cached.matrix.every((value, i) => value === matrix[i])) return cached.positions;
    const attribute = object.geometry.attributes.position;
    const positions = new Float32Array(attribute.count * 3);
    for (let v = 0; v < attribute.count; v += 1) {
      const x = attribute.getX(v), y = attribute.getY(v), z = attribute.getZ(v);
      positions[v * 3] = matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12];
      positions[v * 3 + 1] = matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13];
      positions[v * 3 + 2] = matrix[2] * x + matrix[6] * y + matrix[10] * z + matrix[14];
    }
    this.positionsCache.set(object, { matrix: Float32Array.from(matrix), positions });
    return positions;
  }

  pyramid(texture) {
    if (!texture || !imageReady(texture)) return null;
    const cached = this.pyramids.get(texture);
    if (cached && cached.version === texture.version) return cached.pyramid;
    const pixels = readPixels(texture);
    const pyramid = pixels ? albedoPyramid(pixels, texture.colorSpace === "srgb", texture.flipY) : null;
    this.pyramids.set(texture, { version: texture.version, pyramid });
    return pyramid;
  }

  // The mips of one surface picture for the texture array, or null. A lit
  // material's is its map in its colour; a glow's the map alone.
  layerPicture(texture, color) {
    if (!texture || !imageReady(texture)) return null;
    const pixels = readPixels(texture, LAYER_SIZE);
    return pixels ? layerMips(pixels, { srgb: texture.colorSpace === "srgb", flipY: texture.flipY, color }) : null;
  }

  async build(statics, bridge) {
    // The pictures rays read, a layer each (layers.js); layers are shared by
    // materials with the same picture and colour.
    const pictures = [];
    const pictureIndex = new Map();
    const layerFor = (texture, color) => {
      if (!texture) return undefined;
      const key = `${texture.id}:${color.join()}`;
      if (!pictureIndex.has(key)) {
        const mips = pictures.length < MAX_LAYERS ? this.layerPicture(texture, color) : null;
        pictureIndex.set(key, mips ? pictures.push(mips) - 1 : undefined);
      }
      return pictureIndex.get(key);
    };
    const meshes = [];
    const materials = [];
    const materialIndex = new Map();
    // The materials whose glow is followed after the build: unlit ones and
    // those with an emissive colour, whatever its intensity now.
    const glowing = [];
    const bounds = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
    for (const draw of statics) {
      const { object, material } = draw;
      const geometry = object.geometry;
      if (!materialIndex.has(material)) {
        const index = materials.length;
        materialIndex.set(material, index);
        const unlit = material.isMeshBasicMaterial === true;
        const color = material.color ? [material.color.r, material.color.g, material.color.b] : [1, 1, 1];
        const pyramid = this.pyramid(material.map);
        const average = this.glowAverage(material);
        const emissive = this.emissiveOf(material, bridge, average);
        if (unlit || (material.emissive && material.emissive.r + material.emissive.g + material.emissive.b > 0)) {
          glowing.push({ material, index, emissive, average });
        }
        const reflects = !unlit && Boolean(material.map);
        const layer = reflects ? layerFor(material.map, color) : layerFor(unlit ? material.map : material.emissiveMap, [1, 1, 1]);
        materials.push({
          layer,
          glowLayer: !reflects,
          color: unlit ? [0, 0, 0] : color,
          pyramid: unlit ? null : pyramid,
          uvTransform: textureRows(material.map),
          vertexColors: material.vertexColors === true,
          emissive,
          doubleSided: material.side === DOUBLE_SIDE,
        });
      }
      const positions = this.worldPositions(object);
      for (let v = 0; v < positions.length; v += 3) {
        for (let k = 0; k < 3; k += 1) {
          if (positions[v + k] < bounds.min[k]) bounds.min[k] = positions[v + k];
          if (positions[v + k] > bounds.max[k]) bounds.max[k] = positions[v + k];
        }
      }
      const uv = geometry.attributes.uv;
      const color = geometry.attributes.color;
      const mirrored = object.matrixWorld.determinant() < 0;
      meshes.push({
        positions,
        index: geometry.index ? geometry.index.array : undefined,
        uvs: uv && !uv.isInterleavedBufferAttribute ? uv.array : undefined,
        colors: color && !color.isInterleavedBufferAttribute ? color.array : undefined,
        colorSize: color?.itemSize,
        flip: mirrored !== (material.side === BACK_SIDE),
        start: draw.start,
        count: draw.count,
        material: materialIndex.get(material),
      });
      await yieldToPage();
      if (this.disposed) return;
    }
    const packed = packTriangles(meshes, materials);
    await yieldToPage();
    const steps = buildBvhSteps(packed.positions, { leafSize: 4, bins: 16 });
    let result;
    for (;;) {
      const { value, done } = steps.next();
      if (done) {
        result = value;
        break;
      }
      await yieldToPage();
      if (this.disposed) return;
    }
    const ordered = reorderTriangles(packed, result.order);
    if (this.disposed) return;
    const layers = this.uploadLayers(pictures);

    const device = this.device;
    const upload = (data, label) => {
      const buffer = device.createBuffer({ size: Math.max(32, Math.ceil(data.byteLength / 16) * 16), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, label });
      device.queue.writeBuffer(buffer, 0, data.buffer, data.byteOffset, data.byteLength);
      return buffer;
    };
    const previous = this.bvh;
    this.scenes = (this.scenes ?? 0) + 1;
    this.bvh = {
      nodes: upload(new Uint8Array(result.nodes), "bvh nodes"),
      positions: upload(ordered.positions, "triangle positions"),
      records: upload(ordered.records, "triangle records"),
      surfaces: upload(ordered.surfaces, "triangle surfaces"),
      layersTexture: layers,
      layers: layers ? layers.createView({ dimension: "2d-array" }) : this.blank.layers,
      pictures: pictures.length,
      triangles: ordered.count,
      nodeCount: result.nodeCount,
      cpuRecords: ordered.records,
      groups: groupByMaterial(ordered.materialOf, materials.length),
      glowing,
    };
    if (previous) for (const key of ["nodes", "positions", "records", "surfaces", "layersTexture"]) previous[key]?.destroy();
    if (!this.grid) this.createGrid(bridge.giBox?.() ?? (ordered.count ? bounds : null));
    this.groupKey = null;
    this.lightingGroups = null;
    this.settleUntil = this.updates + SETTLE_CYCLES * this.cycleLength();
  }

  uploadLayers(pictures) {
    if (!pictures.length) return null;
    const texture = this.device.createTexture({
      size: [LAYER_SIZE, LAYER_SIZE, pictures.length],
      mipLevelCount: LAYER_LEVELS,
      format: "rgba8unorm-srgb",
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
      label: "surface layers",
    });
    pictures.forEach((mips, layer) => mips.forEach(({ size, data }, mipLevel) => {
      this.device.queue.writeTexture({ texture, mipLevel, origin: [0, 0, layer] }, data, { bytesPerRow: size * 4 }, [size, size]);
    }));
    return texture;
  }

  createGrid(box) {
    if (!box) return;
    const extent = [0, 1, 2].map((axis) => Math.max(box.max[axis] - box.min[axis], 1e-3));
    // Keep to MAX_PROBES by widening the spacing on a big scene.
    let spacing = SPACING;
    const count = (s) => extent.reduce((product, e) => product * Math.max(2, Math.round(e / s)), 1);
    while (count(spacing) > MAX_PROBES) spacing *= 1.25;
    const grid = createProbeGrid({ min: box.min, max: box.max, spacing: [spacing, spacing, spacing] });
    const irradiance = probeAtlas(grid, IRRADIANCE_INTERIOR);
    const distance = probeAtlas(grid, DISTANCE_INTERIOR);
    const device = this.device;
    const atlas = (layout, label) => device.createTexture({
      size: [layout.width, layout.height],
      format: "rgba16float",
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC,
      label,
    });
    const perUpdate = Math.min(this.probesPerFrame, grid.total);
    // Rays reach across the whole volume; what they miss is outside.
    const irradianceTexture = atlas(irradiance, "irradiance atlas");
    const distanceTexture = atlas(distance, "distance atlas");
    this.grid = {
      ...grid,
      irradiance,
      distance,
      perUpdate,
      longestRay: Math.hypot(...extent) + 1,
      irradianceTexture,
      distanceTexture,
      irradianceView: irradianceTexture.createView(),
      distanceView: distanceTexture.createView(),
      states: device.createBuffer({ size: grid.total * 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST, label: "probe states" }),
      rays: device.createBuffer({ size: perUpdate * RAYS * 16, usage: GPUBufferUsage.STORAGE, label: "probe rays" }),
      scratch: device.createBuffer({ size: perUpdate * (IRRADIANCE_INTERIOR ** 2 + DISTANCE_INTERIOR ** 2) * 16, usage: GPUBufferUsage.STORAGE, label: "probe scratch" }),
    };
    // A probe's hysteresis follows how often it is updated, so the volume
    // keeps the same reaction time whatever share updates each frame.
    this.hysteresis = Math.max(0.85, HYSTERESIS ** this.cycleLength());
  }

  currentHysteresis() {
    const window = BOOST_CYCLES * this.cycleLength();
    const since = this.updates - (this.boostFrom ?? -Infinity);
    if (since >= window) return this.hysteresis;
    return BOOST_HYSTERESIS + (this.hysteresis - BOOST_HYSTERESIS) * (since / window);
  }

  cycleLength() {
    return this.grid ? Math.ceil(this.grid.total / this.grid.perUpdate) : 1;
  }

  get ready() {
    return Boolean(this.bvh && this.grid && this.updates >= this.cycleLength());
  }

  // Whether rays can be traced through the scene yet.
  get traceable() {
    return Boolean(this.bvh);
  }

  // The traced scene and the probe volume, for other passes' bind groups;
  // stand-ins until they exist.
  sceneResources() {
    const scene = this.bvh ?? this.blank;
    const grid = this.grid;
    return {
      uniform: this.uniform,
      nodes: scene.nodes,
      positions: scene.positions,
      records: scene.records,
      surfaces: scene.surfaces,
      layers: scene.layers,
      capsules: this.capsules,
      states: grid ? grid.states : this.blank.states,
      irradiance: grid ? grid.irradianceView : this.blank.atlas,
      distance: grid ? grid.distanceView : this.blank.atlas,
    };
  }

  // Per frame, before encoding: capsules, the uniform, the bind groups.
  // Returns whether the volume is still converging.
  update({ lights, lightBuffer, lightRecords, sun, night, capsules, shadow, panorama }) {
    this.frame += 1;
    this.parity = this.frame & 1;
    const device = this.device;
    const capsuleFloats = capsules ? Math.min(capsules.length, MAX_CAPSULES * 8) : 0;
    if (capsuleFloats) device.queue.writeBuffer(this.capsules, 0, capsules.buffer, capsules.byteOffset, capsuleFloats * 4);
    this.capsuleCount = Math.floor(capsuleFloats / 8);

    const levels = [
      ...sun.direction.map((v) => v * 100), ...sun.color.map((v) => v * sun.illuminance), night * 100,
      ...(lightRecords ?? []).flatMap((light) => [...light.position.map((v) => v * 100), ...light.color]),
    ];
    // Measured against the light the last change left, so a slow drift still
    // counts once it adds up, and a flame's flicker does not.
    if (lightChanged(this.lightLevels, levels)) {
      this.lightLevels = levels;
      this.settleUntil = this.updates + SETTLE_CYCLES * this.cycleLength();
      this.boostFrom = this.updates;
      this.lightChanges = (this.lightChanges ?? 0) + 1;
    }

    const grid = this.grid;
    const words = new Uint32Array(this.uniformData);
    const floats = new Float32Array(this.uniformData);
    if (grid) {
      const first = this.cursor;
      const count = grid.perUpdate;
      floats.set([...grid.origin, grid.longestRay], 0);
      floats.set([...grid.spacing, NORMAL_BIAS], 4);
      words.set([...grid.counts, grid.total], 8);
      words.set([grid.irradiance.tilesPerRow, IRRADIANCE_INTERIOR, DISTANCE_INTERIOR, RAYS], 12);
      floats.set(randomRotation(), 16);
      words.set([first, count, this.capsuleCount, count * IRRADIANCE_INTERIOR ** 2], 32);
      floats.set([this.currentHysteresis(), 0, SHARPNESS, ENERGY], 36);
      floats.set([grid.irradiance.width, grid.irradiance.height, grid.distance.width, grid.distance.height], 40);
      this.update0 = { first, count };
    } else {
      words.fill(0);
      words[34] = this.capsuleCount;
    }
    device.queue.writeBuffer(this.uniform, 0, this.uniformData);

    const scene = this.bvh ?? this.blank;
    const key = [lightBuffer, scene, grid, shadow.view, panorama];
    if (!this.groupKey || key.some((value, i) => value !== this.groupKey[i])) {
      this.groupKey = key;
      const entries = (list) => list.map(([binding, resource]) => ({ binding, resource: resource.size !== undefined && resource.mapState !== undefined ? { buffer: resource } : resource }));
      this.visibilitySceneGroup = device.createBindGroup({
        layout: this.visibilityScene,
        entries: entries([[0, this.uniform], [1, scene.nodes], [2, scene.positions], [3, scene.records], [4, this.capsules], [5, lightBuffer]]),
      });
      if (grid) {
        this.probeBufferGroup = device.createBindGroup({
          layout: this.probeBuffers,
          entries: entries([
            [0, this.uniform], [1, scene.nodes], [2, scene.positions], [3, scene.records], [4, this.capsules],
            [5, grid.states], [6, grid.rays], [7, grid.scratch], [8, lightBuffer],
          ]),
        });
        this.probeSampleGroup = device.createBindGroup({
          layout: this.probeSample,
          entries: entries([[0, grid.irradianceView], [1, grid.distanceView], [4, this.linearSampler], [5, shadow.view], [6, shadow.sampler], [7, panorama]]),
        });
        this.probeWriteGroup = device.createBindGroup({
          layout: this.probeWrite,
          entries: entries([[2, grid.irradianceView], [3, grid.distanceView]]),
        });
      }
      this.lightingGroups = null;
    }
    return this.updates < this.settleUntil || this.building !== null || !this.ready;
  }

  // The probe update: trace, blend, write the atlases, move and classify.
  encodeProbes(encoder, frameGroup) {
    if (!this.bvh || !this.grid) return;
    const grid = this.grid;
    const { count } = this.update0;
    const p = this.pipelines;
    const pass = encoder.beginComputePass({ label: "probes" });
    pass.setBindGroup(0, frameGroup);
    pass.setBindGroup(1, this.probeBufferGroup);
    pass.setBindGroup(2, this.probeSampleGroup);
    pass.setPipeline(p.trace);
    pass.dispatchWorkgroups(Math.ceil((count * RAYS) / 64));
    pass.setPipeline(p.blendIrradiance);
    pass.dispatchWorkgroups(count);
    pass.setPipeline(p.blendDistance);
    pass.dispatchWorkgroups(count);
    pass.setBindGroup(2, this.probeWriteGroup);
    pass.setPipeline(p.writeIrradiance);
    pass.dispatchWorkgroups(count);
    pass.setPipeline(p.writeDistance);
    pass.dispatchWorkgroups(count);
    pass.setBindGroup(2, this.probeSampleGroup);
    pass.setPipeline(p.classify);
    pass.dispatchWorkgroups(Math.ceil(count / 64));
    pass.end();
    this.cursor = (this.cursor + count) % grid.total;
    this.updates += 1;
  }

  // Screen passes after the G-buffer: ambient occlusion, lamp visibility.
  encodeScreen(encoder, frameGroup, lightCount) {
    const pass = encoder.beginComputePass({ label: "ao and visibility" });
    pass.setBindGroup(0, frameGroup);
    pass.setPipeline(this.pipelines.ao);
    pass.setBindGroup(1, this.aoGroup);
    pass.dispatchWorkgroups(Math.ceil(this.aoSize[0] / 8), Math.ceil(this.aoSize[1] / 8));
    this.visibilityWritten = Boolean(this.bvh && lightCount > 0);
    if (this.visibilityWritten) {
      pass.setPipeline(this.pipelines.visibility);
      pass.setBindGroup(1, this.visibilityGroups[this.parity]);
      pass.setBindGroup(2, this.visibilitySceneGroup);
      pass.dispatchWorkgroups(Math.ceil(this.size[0] / 8), Math.ceil(this.size[1] / 8));
    }
    pass.end();
  }

  // The lighting pass's group 3 for this frame. reflections: the reflection
  // pass's two histories, the one written this frame by parity. gather: the
  // GatherPass, or null.
  lightingGroup(reflections, gather) {
    if (!this.lightingGroups || this.lightingReflections !== reflections || this.lightingGather !== gather?.view) {
      this.lightingReflections = reflections;
      this.lightingGather = gather?.view;
      const grid = this.grid;
      this.lightingGroups = [0, 1].map((parity) => this.device.createBindGroup({
        layout: this.lightingLayout,
        entries: [
          { buffer: this.uniform },
          { buffer: grid ? grid.states : this.blank.states },
          grid ? grid.irradianceView : this.blank.atlas,
          grid ? grid.distanceView : this.blank.atlas,
          this.aoView,
          this.visibilityViews[parity],
          reflections[parity],
          gather ? gather.view : this.blank.atlas,
          gather ? gather.guides[parity] : this.blank.atlas,
        ].map((resource, binding) => ({ binding, resource })),
      }));
    }
    return this.lightingGroups[this.parity];
  }

  stats() {
    return {
      ready: this.ready,
      building: this.building !== null,
      triangles: this.bvh?.triangles ?? 0,
      pictures: this.bvh?.pictures ?? 0,
      nodes: this.bvh?.nodeCount ?? 0,
      probes: this.grid?.total ?? 0,
      counts: this.grid?.counts ?? null,
      perUpdate: this.grid?.perUpdate ?? 0,
      updates: this.updates,
      capsules: this.capsuleCount,
    };
  }

  // Reads the probes back: how many are active, switched off, not yet
  // traced, and the mean luminance of the irradiance the active ones hold
  // (only those within `near.radius` of `near.point`, when given).
  async probeStats(near = null) {
    const grid = this.grid;
    if (!grid) return null;
    const device = this.device;
    const states = device.createBuffer({ size: grid.total * 16, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const { width, height } = grid.irradiance;
    const bytesPerRow = Math.ceil((width * 8) / 256) * 256;
    const pixels = device.createBuffer({ size: bytesPerRow * height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const encoder = device.createCommandEncoder({ label: "probe stats" });
    encoder.copyBufferToBuffer(grid.states, 0, states, 0, grid.total * 16);
    encoder.copyTextureToBuffer({ texture: grid.irradianceTexture }, { buffer: pixels, bytesPerRow }, [width, height]);
    device.queue.submit([encoder.finish()]);
    await Promise.all([states.mapAsync(GPUMapMode.READ), pixels.mapAsync(GPUMapMode.READ)]);
    const flags = new Float32Array(states.getMappedRange());
    const halves = new Uint16Array(pixels.getMappedRange());
    const half = (h) => {
      const exponent = (h >> 10) & 31;
      const mantissa = h & 1023;
      if (exponent === 0) return 2 ** -14 * (mantissa / 1024);
      if (exponent === 31) return 0;
      return 2 ** (exponent - 15) * (1 + mantissa / 1024);
    };
    let active = 0, inactive = 0, untraced = 0, sum = 0, counted = 0;
    const tile = IRRADIANCE_INTERIOR + 2;
    const [nx, , nz] = grid.counts;
    for (let i = 0; i < grid.total; i += 1) {
      const state = flags[i * 4 + 3];
      if (state === 1) active += 1;
      else if (state === 2) inactive += 1;
      else untraced += 1;
      if (state !== 1) continue;
      if (near) {
        const coord = [i % nx, Math.floor(i / (nx * nz)), Math.floor(i / nx) % nz];
        const p = coord.map((c, axis) => grid.origin[axis] + c * grid.spacing[axis] + flags[i * 4 + axis]);
        if (Math.hypot(p[0] - near.point[0], p[1] - near.point[1], p[2] - near.point[2]) > near.radius) continue;
      }
      counted += 1;
      // The tile's centre texel, a direction near the horizon.
      const [x, y] = grid.irradiance.origin(i);
      const o = (y + tile / 2) * (bytesPerRow / 2) + (x + tile / 2) * 4;
      sum += 0.2126 * half(halves[o]) + 0.7152 * half(halves[o + 1]) + 0.0722 * half(halves[o + 2]);
    }
    states.unmap();
    pixels.unmap();
    states.destroy();
    pixels.destroy();
    return { total: grid.total, active, inactive, untraced, counted, meanIrradiance: counted ? sum / counted : 0 };
  }

  dispose() {
    this.disposed = true;
    this.aoTexture?.destroy();
    this.visibilityTextures?.forEach((texture) => texture.destroy());
    if (this.bvh) for (const key of ["nodes", "positions", "records", "surfaces", "layersTexture"]) this.bvh[key]?.destroy();
    if (this.grid) {
      this.grid.irradianceTexture.destroy();
      this.grid.distanceTexture.destroy();
      for (const key of ["states", "rays", "scratch"]) this.grid[key].destroy();
    }
    this.uniform.destroy();
    this.capsules.destroy();
  }
}
