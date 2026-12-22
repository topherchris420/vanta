// Obscura: a WebGPU renderer for three.js scenes, written for the studio's
// Ultra tier. three.js describes the scene; Obscura draws it with its own
// passes, in nits, computes the bounced light itself, and finishes the
// picture as a camera would: anti-aliased over frames, metered, with bloom
// and light in the air.
//
//   const engine = await createObscura({ canvas, hdr, onError, gi: { probesPerFrame }, gather, film });
//   engine.setScene(scene, bridge);
//   engine.resize(width, height, pixelRatio);
//   engine.render(camera, { dt, time, night, ev, metered, still });
//   engine.dispose();
//
// `ev` is the EV100 to start from (or to hold, when `metered` is false);
// metered, the engine reads a histogram of each frame and adapts toward
// bridge.exposure(meteredEv100, state), by dt, or at once when `still`
// (frames drawn on demand, as under reduced motion).
//
// `gather: true` traces the last bounce of diffuse light for every pixel
// (shaders/gather.js) where the probes alone would blur it. `film: {}` (or
// { samples, stride }) path-traces the picture while the camera is still
// (shaders/film.js); state.film false holds it shut, and state.lens
// ({ focus, aperture }, metres) gives it depth of field.
//
// `engine.lost` resolves with a reason if the device is lost.
import { Matrix4, Vector3 } from "three";
import cameraMaths from "./camera.js";
import units from "./units.js";
import metering from "./metering.js";
import film from "./film.js";
import glare from "./glare.js";
import filmPlan from "./filmPlan.js";
import whiteBalance from "./whiteBalance.js";
import { compile, openDevice, validated } from "./device.js";
import { Resources } from "./resources.js";
import { SceneSync, defaultBridge } from "./sceneSync.js";
import { GBufferPass } from "./passes/gbuffer.js";
import { ShadowPass } from "./passes/shadow.js";
import { LightingPass } from "./passes/lighting.js";
import { SkinPass } from "./passes/skin.js";
import { OutputPass } from "./passes/output.js";
import { ForeignPass } from "./passes/foreign.js";
import { GiPass } from "./passes/gi.js";
import { TracedScene } from "./passes/tracedScene.js";
import { ReflectionPass } from "./passes/reflections.js";
import { GatherPass } from "./passes/gather.js";
import { FilmPass } from "./passes/film.js";
import { LocalTonePass } from "./passes/localTone.js";
import { TransparentPass } from "./passes/transparent.js";
import { ParticlePass } from "./passes/particles.js";
import { OutdoorsPass } from "./passes/outdoors.js";
import { VolumetricsPass } from "./passes/volumetrics.js";
import { ExposurePass } from "./passes/exposure.js";
import { TaaPass } from "./passes/taa.js";
import { BloomPass } from "./passes/bloom.js";
import { GpuTimer } from "./timer.js";
import common from "./shaders/common.js";
import gbufferProgram from "./shaders/gbuffer.js";
import shadowProgram from "./shaders/shadow.js";
import lightingProgram from "./shaders/lighting.js";
import outputProgram from "./shaders/output.js";
import probesProgram from "./shaders/probes.js";
import aoProgram from "./shaders/ao.js";
import visibilityProgram from "./shaders/visibility.js";
import reflectionsProgram from "./shaders/reflections.js";
import gatherPrograms from "./shaders/gather.js";
import filmProgram from "./shaders/film.js";
import localToneProgram from "./shaders/localTone.js";
import transparentProgram from "./shaders/transparent.js";
import particlesProgram from "./shaders/particles.js";
import volumetricsProgram from "./shaders/volumetrics.js";
import exposureProgram from "./shaders/exposure.js";
import taaProgram from "./shaders/taa.js";
import bloomProgram from "./shaders/bloom.js";
import skyProgram from "./shaders/sky.js";
import skinProgram from "./shaders/skin.js";
import outdoorsProgram from "./shaders/outdoors.js";

export { defaultBridge } from "./sceneSync.js";

// A program whose outdoors is `sky`: WGSL that defines skyRadiance(direction,
// footprint, level) as shaders/sky.js does. The studio's sky otherwise.
export function withSkyProgram(program, sky) {
  if (!sky) return program;
  if (!program.code.includes(SKY)) throw new Error("This program does not draw the sky.");
  return { ...program, code: program.code.replace(SKY, () => sky) };
}
export { validated } from "./device.js";

const { FRAME_BYTES } = common;
const { SKY } = skyProgram;
// Frames the picture keeps being drawn after the camera stops, for what
// accumulates over frames (the anti-aliasing history, the traced
// reflections) to settle.
const SETTLE_FRAMES = 24;
// The share of the picture bloom replaces, spread evenly over its first six
// scales: the light a lens and an eye scatter around what is bright. A
// bridge with glare() asks for the eye's own spread function instead
// (glare.js).
const BLOOM = 0.04;
const BLOOM_SCALES = 6;
// Stops between the exposure and its target under which it has arrived.
const EXPOSURE_SETTLED = 0.03;
// Still frames before the per-pixel bounced light starts its long memory.
const STILL_AFTER = 4;
// Frames over which it regains its memory after the light changes, from the
// share it is cut to.
const MEMORY = { frames: 60, least: 0.06 };
const { jitter, projectionFromCamera } = cameraMaths;
const { exposureFromEv100 } = units;
const { exposureStep, ev100FromLuminance } = metering;
const { glareWeights } = glare;
const { exposurePoint, lensShear } = filmPlan;
const { IDENTITY, adaptationDegree, balanceMatrix, balanceStep } = whiteBalance;
const { LEVELS: BLOOM_LEVELS } = bloomProgram;

// IEEE half to float, for reading back an rgba16float canvas format.
function halfToFloat(h) {
  const exponent = (h >> 10) & 31;
  const mantissa = h & 1023;
  const sign = h & 32768 ? -1 : 1;
  if (exponent === 0) return sign * 2 ** -14 * (mantissa / 1024);
  if (exponent === 31) return mantissa ? NaN : sign * Infinity;
  return sign * 2 ** (exponent - 15) * (1 + mantissa / 1024);
}

// outdoors: true draws a computed sky and landscape (passes/outdoors.js) for a
// bridge that answers outdoors(); `sky` is any other WGSL sky.
export async function createObscura({ canvas, hdr = false, onError, gi = {}, sky = null, outdoors = false, gather = false, film = null } = {}) {
  const gpu = await openDevice({ canvas, hdr, onError });
  const engine = new Obscura(gpu, canvas, gi, outdoors ? outdoorsProgram.OUTDOORS_SKY : sky, { gather, film, outdoors });
  try {
    await validated(gpu.device, () => engine.init());
  } catch (error) {
    engine.dispose();
    throw error;
  }
  return engine;
}

class Obscura {
  constructor(gpu, canvas, giOptions = {}, sky = null, options = {}) {
    this.options = options;
    this.gpu = gpu;
    this.giOptions = giOptions;
    // WGSL that replaces the studio's outdoors (shaders/sky.js) wherever the
    // engine looks past the scene: the camera, the probes, the reflections.
    this.skyCode = sky;
    this.device = gpu.device;
    this.canvas = canvas;
    this.frameIndex = 0;
    this.bridge = defaultBridge;
    this.scene = null;
    this.size = [0, 0];
    this.previousViewProj = null;
    this.stillFrames = 0;
    this.indirect = true;
    this.ev = null;
    this.cameraPosition = new Vector3();
    this.disposed = false;
    this.lost = this.device.lost.then((info) => (this.disposed ? null : [info.reason, info.message].filter(Boolean).join(": ") || "lost"));
  }

  async init() {
    const device = this.device;
    const withSky = (program) => withSkyProgram(program, this.skyCode);
    const [
      gbufferModule, shadowModule, lightingModule, outputModule, probesModule, aoModule, visibilityModule, reflectionsModule, transparentModule,
      particlesModule, volumetricsModule, exposureModule, taaModule, bloomModule, skinBlurModule, skinCompositeModule, localToneModule, gatherModules, filmModule, outdoorsModule,
    ] = await Promise.all([
      compile(device, gbufferProgram, "gbuffer"),
      compile(device, shadowProgram, "shadow"),
      compile(device, withSky(lightingProgram), "lighting"),
      compile(device, outputProgram, "output"),
      compile(device, withSky(probesProgram), "probes"),
      compile(device, aoProgram, "ao"),
      compile(device, visibilityProgram, "visibility"),
      compile(device, withSky(reflectionsProgram), "reflections"),
      compile(device, withSky(transparentProgram), "transparent"),
      compile(device, particlesProgram, "particles"),
      compile(device, volumetricsProgram, "volumetrics"),
      compile(device, exposureProgram, "exposure"),
      compile(device, taaProgram, "taa"),
      compile(device, bloomProgram, "bloom"),
      compile(device, skinProgram.programs[0], "skin blur"),
      compile(device, skinProgram.programs[1], "skin composite"),
      compile(device, localToneProgram, "local tone"),
      this.options.gather
        ? Promise.all([compile(device, withSky(gatherPrograms.gather), "gather"), compile(device, withSky(gatherPrograms.reuse), "gather reuse"), compile(device, gatherPrograms.accumulate, "gather accumulate"), compile(device, gatherPrograms.filter, "gather filter")])
        : null,
      this.options.film ? compile(device, withSky(filmProgram), "film") : null,
      this.options.outdoors ? compile(device, outdoorsProgram, "outdoors") : null,
    ]);
    this.resources = new Resources(device);
    this.sync = new SceneSync(device, this.resources);
    this.frameBuffer = device.createBuffer({ size: FRAME_BYTES, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, label: "frame" });
    this.frameData = new Float32Array(FRAME_BYTES / 4);
    this.frameWords = new Uint32Array(this.frameData.buffer);

    const all = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT | GPUShaderStage.COMPUTE;
    this.meshLayout = device.createBindGroupLayout({
      label: "mesh",
      entries: [
        { binding: 0, visibility: all, buffer: { type: "uniform" } },
        { binding: 1, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: "read-only-storage" } },
        { binding: 2, visibility: GPUShaderStage.VERTEX, buffer: { type: "read-only-storage" } },
        { binding: 3, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: "read-only-storage" } },
      ],
    });
    this.frameLayout = device.createBindGroupLayout({
      label: "frame",
      entries: [{ binding: 0, visibility: all, buffer: { type: "uniform" } }],
    });
    this.frameGroup = device.createBindGroup({ layout: this.frameLayout, entries: [{ binding: 0, resource: { buffer: this.frameBuffer } }] });

    this.gbuffer = new GBufferPass(device, gbufferModule, this.meshLayout, this.resources.materialLayout);
    this.shadow = new ShadowPass(device, shadowModule, this.meshLayout, this.resources.materialLayout);
    this.gi = new GiPass(device, { probes: probesModule, ao: aoModule, visibility: visibilityModule }, this.frameLayout, this.giOptions);
    this.lighting = new LightingPass(device, lightingModule, this.frameLayout, this.gi.lightingLayout);
    this.skin = new SkinPass(device, { blur: skinBlurModule, composite: skinCompositeModule }, this.frameLayout);
    this.tracedScene = new TracedScene(device);
    this.reflections = new ReflectionPass(device, reflectionsModule, this.frameLayout, this.tracedScene);
    this.gather = gatherModules
      ? new GatherPass(device, { gather: gatherModules[0], reuse: gatherModules[1], accumulate: gatherModules[2], filter: gatherModules[3] }, this.frameLayout, this.tracedScene)
      : null;
    this.film = filmModule ? new FilmPass(device, filmModule, this.frameLayout, this.tracedScene, this.options.film) : null;
    this.outdoors = outdoorsModule ? new OutdoorsPass(device, outdoorsModule, this.resources) : null;
    this.transparent = new TransparentPass(device, transparentModule, this.meshLayout, this.resources.materialLayout);
    this.particles = new ParticlePass(device, particlesModule, this.frameLayout);
    this.volumetrics = new VolumetricsPass(device, volumetricsModule, this.frameLayout);
    this.meter = new ExposurePass(device, exposureModule, this.frameLayout);
    this.taa = new TaaPass(device, taaModule, this.frameLayout);
    this.bloom = new BloomPass(device, bloomModule, this.frameLayout);
    this.timer = new GpuTimer(device, this.gpu.features.has("timestamp-query"));
    this.localTone = new LocalTonePass(device, localToneModule, this.frameLayout);
    this.output = new OutputPass(device, outputModule, this.frameLayout, this.gpu.format, this.localTone.view);
    this.foreign = new ForeignPass(device);
    this.foreignDraw = null;
    // Pipelines compile off the GPU process's main thread, so the page (and
    // the WebGL room on screen meanwhile) keeps drawing.
    await Promise.all([
      this.gbuffer.warm(), this.shadow.warm(), this.transparent.warm(),
      this.lighting.compiled, this.skin.compiled, this.output.compiled, this.gi.compiled, this.reflections.compiled,
      this.particles.compiled, this.volumetrics.compiled, this.meter.compiled, this.taa.compiled, this.bloom.compiled,
      this.localTone.compiled, this.gather?.compiled, this.film?.compiled, this.outdoors?.compiled,
    ]);
    this.resize(this.canvas.width || 1, this.canvas.height || 1, 1);
  }

  // `draw(objects, camera) -> { source, gain } | null` renders the objects
  // the bridge called foreign (only those in view) with another renderer;
  // its canvas is composited, display-referred, at `gain`.
  setForeign(draw) {
    this.foreignDraw = draw;
  }

  setScene(scene, bridge = {}) {
    this.scene = scene;
    this.bridge = { ...defaultBridge, ...bridge };
    this.shadow.signature = "";
  }

  resize(width, height, pixelRatio = 1) {
    const w = Math.max(1, Math.round(width * pixelRatio));
    const h = Math.max(1, Math.round(height * pixelRatio));
    if (w === this.size[0] && h === this.size[1]) return;
    this.size = [w, h];
    this.canvas.width = w;
    this.canvas.height = h;
    this.gbuffer.resize(w, h);
    this.skin.resize(w, h, this.gbuffer);
    this.lighting.resize(w, h, this.gbuffer, this.skin.view);
    this.gi.resize(w, h, this.gbuffer);
    this.reflections.resize(w, h, this.gbuffer);
    this.volumetrics.resize(w, h, this.gbuffer);
    this.taa.resize(w, h);
    this.bloom.resize(w, h);
    this.meter.forget();
    this.localTone.forget();
    this.gather?.resize(w, h, this.gbuffer);
    this.film?.resize(w, h, this.gbuffer, this.lighting.view);
  }

  // gi: { ready (the probes), traceable (the scene's BVH) }. state.indirect
  // false leaves the probes' diffuse light out of the picture (frame.gi.w).
  writeFrame(camera, state, sun, fit, lightCount, foreignGain = 0, gi = {}, world = null) {
    const d = this.frameData;
    const [w, h] = this.size;
    camera.updateMatrixWorld();
    const projection = projectionFromCamera({ fov: camera.fov, aspect: camera.aspect, near: camera.near, zoom: camera.zoom, view: camera.view });
    const unjittered = new Matrix4().fromArray(projection).multiply(camera.matrixWorldInverse);
    const moved = !this.previousViewProj || unjittered.elements.some((value, i) => Math.abs(value - this.previousViewProj[i]) > 1e-6);
    // Switching the diffuse bounce off or on restarts the settling as a
    // move does, so TAA's history catches up before a still room stops.
    const relit = (state.indirect !== false) !== this.indirect;
    this.indirect = state.indirect !== false;
    this.stillFrames = moved || relit ? 0 : this.stillFrames + 1;
    const lens = state.lens?.aperture > 0 ? state.lens : null;
    this.filming = Boolean(this.film && state.film !== false && gi.ready && this.film.plan({
      stillFrames: this.stillFrames,
      key: [gi.changes, gi.scene, this.indirect, lens?.focus ?? 0, lens?.aperture ?? 0],
      lens,
      moving: gi.moving,
      ms: (state.dt ?? 0) * 1000,
      frame: this.frameIndex,
    }));
    // While the film is open each frame is one point of the pixel's area and
    // of the lens; otherwise the anti-aliasing's own short sequence.
    const point = this.filming ? exposurePoint(this.frameIndex, w, h) : null;
    const [jx, jy] = state.jitter === false ? [0, 0] : point ? point.jitter : jitter(this.frameIndex, w, h);
    // With w = -z, subtracting from m[8] and m[9] moves NDC by +jx, +jy.
    const jittered = new Float32Array(projection);
    jittered[8] -= jx;
    jittered[9] -= jy;
    const position = camera.getWorldPosition(this.cameraPosition);
    const view = new Matrix4().copy(camera.matrixWorldInverse);
    if (point && lens) {
      const offset = point.lens.map((value) => value * lens.aperture);
      const [sx, sy] = lensShear(projection, offset, lens.focus);
      jittered[8] += sx;
      jittered[9] += sy;
      view.elements[12] -= offset[0];
      view.elements[13] -= offset[1];
      position.applyMatrix4(camera.matrixWorldInverse).add(new Vector3(offset[0], offset[1], 0)).applyMatrix4(camera.matrixWorld);
    }
    const viewProj = new Matrix4().fromArray(jittered).multiply(view);
    d.set(viewProj.elements, 0);
    d.set(new Matrix4().copy(viewProj).invert().elements, 16);
    d.set(this.previousViewProj ?? unjittered.elements, 32);
    d.set(unjittered.elements, 48);
    d.set(fit.matrix, 64);
    this.previousViewProj = Float32Array.from(unjittered.elements);
    let o = 80;
    const put = (...values) => {
      d.set(values, o);
      o += 4;
    };
    put(position.x, position.y, position.z, camera.near);
    put(w, h, 1 / w, 1 / h);
    put(jx, jy, this.previousJitter?.[0] ?? 0, this.previousJitter?.[1] ?? 0);
    this.previousJitter = [jx, jy];
    put(...sun.direction, Math.tan(sun.angularRadius));
    put(sun.color[0] * sun.illuminance, sun.color[1] * sun.illuminance, sun.color[2] * sun.illuminance, 0);
    // What the sky's own WGSL reads: outdoors.js's levels, or the bridge's.
    const sky = this.bridge.sky?.() ?? { day: 1, night: 1, lamps: 1, yaw: 0 };
    put(...(world ? world.sky : [sky.day, sky.night, sky.lamps, sky.yaw]));
    const previousExposure = this.exposure;
    this.exposure = exposureFromEv100(this.ev);
    put(state.time ?? 0, state.night ?? 0, this.frameIndex, this.exposure);
    this.frameWords[o] = lightCount;
    this.frameWords[o + 1] = this.frameIndex;
    this.frameWords[o + 2] = this.stillFrames >= STILL_AFTER ? 1 : 0;
    this.frameWords[o + 3] = this.gather && gi.ready ? 1 : 0;
    o += 4;
    put(fit.width, fit.height, fit.depth, fit.texel);
    put(gi.ready ? 1 : 0, state.ambient ?? 0, gi.traceable ? 1 : 0, state.indirect === false ? 0 : 1);
    const pixelAngle = (2 * Math.tan((camera.fov * Math.PI) / 360)) / h;
    put(foreignGain, pixelAngle, this.gpu.hdr ? state.headroom ?? 3 : 1, this.bloomWeights(pixelAngle, state));
    // The history's exposure is rescaled to this frame's; none yet, none kept.
    put(this.taa.valid && previousExposure ? this.exposure / previousExposure : 0, this.bloomThreshold ?? 0, this.memory(gi.changes), 0);
    this.device.queue.writeBuffer(this.frameBuffer, 0, d);
  }

  // How much of what the per-pixel bounced light remembers it may keep, for
  // a while after the light changed.
  memory(changes) {
    if (changes !== this.lightChanges) {
      this.lightChanges = changes;
      this.lightChangedAt = this.frameIndex;
    }
    return Math.min(1, Math.max(MEMORY.least, (this.frameIndex - this.lightChangedAt) / MEMORY.frames));
  }

  render(camera, state = {}) {
    if (!this.scene || this.disposed) return { settled: true };
    return this.draw(camera, state, this.gpu.context.getCurrentTexture().createView());
  }

  // Draw one frame into an offscreen texture and read it back as RGBA8, for
  // checks and screenshots where the canvas cannot be presented. `settled`
  // as render() gives it.
  async capture(camera, state = {}) {
    const [width, height] = this.size;
    const device = this.device;
    if (!this.captureTexture || this.captureTexture.width !== width || this.captureTexture.height !== height) {
      this.captureTexture?.destroy();
      this.captureTexture = device.createTexture({ size: [width, height], format: this.gpu.format, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC, label: "capture" });
    }
    const { settled } = this.draw(camera, state, this.captureTexture.createView());
    const half = this.gpu.format === "rgba16float";
    const bytesPerPixel = half ? 8 : 4;
    const bytesPerRow = Math.ceil((width * bytesPerPixel) / 256) * 256;
    const buffer = device.createBuffer({ size: bytesPerRow * height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const encoder = device.createCommandEncoder({ label: "capture" });
    encoder.copyTextureToBuffer({ texture: this.captureTexture }, { buffer, bytesPerRow }, [width, height]);
    device.queue.submit([encoder.finish()]);
    await buffer.mapAsync(GPUMapMode.READ);
    const source = buffer.getMappedRange();
    const data = new Uint8ClampedArray(width * height * 4);
    const bgra = this.gpu.format === "bgra8unorm";
    for (let y = 0; y < height; y += 1) {
      if (half) {
        const row = new Uint16Array(source, y * bytesPerRow, width * 4);
        for (let i = 0; i < width * 4; i += 1) data[y * width * 4 + i] = halfToFloat(row[i]) * 255 + 0.5;
      } else {
        const row = new Uint8Array(source, y * bytesPerRow, width * 4);
        for (let x = 0; x < width; x += 1) {
          const o = y * width * 4 + x * 4;
          data[o] = row[x * 4 + (bgra ? 2 : 0)];
          data[o + 1] = row[x * 4 + 1];
          data[o + 2] = row[x * 4 + (bgra ? 0 : 2)];
          data[o + 3] = 255;
        }
      }
    }
    buffer.unmap();
    buffer.destroy();
    return { width, height, data, settled };
  }

  draw(camera, state, target) {
    const device = this.device;
    const bridge = this.bridge;
    this.frameIndex += 1;
    const frame = this.sync.sync(this.scene, camera, bridge);
    this.resources.writeMaterials((material) => bridge.emissive(material));

    if (this.sync.buffersChanged || this.resources.materialsChanged || !this.meshGroup) {
      this.meshGroup = device.createBindGroup({
        layout: this.meshLayout,
        entries: [
          { binding: 0, resource: { buffer: this.frameBuffer } },
          { binding: 1, resource: { buffer: this.sync.objectBuffer } },
          { binding: 2, resource: { buffer: this.sync.boneBuffer } },
          { binding: 3, resource: { buffer: this.resources.materialBuffer } },
        ],
      });
      this.sync.buffersChanged = false;
      this.resources.materialsChanged = false;
    }

    // The world outside, when the engine computes it, answers for the sun too.
    const world = this.outdoors?.update(bridge.outdoors()) ?? null;
    const sun = world?.sun ?? bridge.sun?.() ?? { direction: [0, 1, 0], color: [1, 1, 1], illuminance: 0, angularRadius: 0.0047 };
    const receivers = bridge.shadowBox?.() ?? { min: [-10, 0, -10], max: [10, 4, 10] };
    const shadowDirty = this.shadow.update(sun.direction, receivers, frame.casters, (object) => bridge.isStatic(object));
    // Nothing foreign in view: no draw, no copy.
    const layer = frame.foreign.length && this.foreignDraw ? this.foreignDraw(frame.foreign, camera) : null;
    const foreign = layer ? this.foreign.upload(layer.source) : this.foreign.blank;
    const panorama = this.outdoors ? this.outdoors.view : this.resources.texture(bridge.sky?.().panorama) ?? this.resources.white;
    this.gi.prepare(frame.statics, bridge);
    const converging = this.gi.update({
      lightBuffer: this.sync.lightBuffer,
      lightRecords: frame.lights,
      sun,
      night: state.night ?? 0,
      skylight: world?.levels,
      capsules: bridge.capsules?.() ?? null,
      shadow: this.shadow,
      panorama,
    });
    const traceable = this.gi.traceable;
    const exposureSettled = this.adaptExposure(state);
    this.output.setCamera(film.cameraUniform(bridge.camera?.() ?? null, this.ev));
    this.writeFrame(camera, state, sun, this.shadow.fit, this.sync.lightCount, layer ? layer.gain ?? 1 : 0, {
      ready: this.gi.ready, traceable, changes: this.gi.lightChanges, scene: this.gi.scenes, moving: frame.moved,
    }, world);
    this.lighting.bindScene(this.sync.lightBuffer, this.shadow, panorama);
    const traced = this.gi.sceneResources();
    this.tracedScene.bind(traced, this.sync.lightBuffer, this.shadow, panorama);
    this.transparent.bindScene(traced, this.sync.lightBuffer, this.shadow, panorama);
    const motes = this.particles.update(bridge.particles?.() ?? null, this.shadow, this.sync.lightBuffer);
    const fog = this.volumetrics.update(bridge.haze?.() ?? null, this.shadow, this.sync.lightBuffer);
    // The picture downstream: the live lighting, or what the film developed.
    const lit = this.filming ? this.film.view : this.lighting.view;
    this.taa.bind({ lit, motion: this.gbuffer.motion, depth: this.gbuffer.depth, fog });

    const encoder = device.createCommandEncoder({ label: "frame" });
    const timer = this.timer;
    timer.begin();
    const pass = (label) => timer.wrap(encoder, label);
    if (shadowDirty) this.shadow.encode(pass("shadow"), frame.casters, this.meshGroup, this.resources);
    this.gi.encodeProbes(pass("probes"), this.frameGroup);
    this.gbuffer.encode(pass("gbuffer"), frame.draws, this.meshGroup, this.resources);
    this.gi.encodeScreen(pass("screen"), this.frameGroup, this.sync.lightCount);
    if (traceable) this.reflections.encode(pass("reflections"), this.frameGroup, this.gi.parity);
    if (this.gather && this.gi.ready) this.gather.encode(pass("gather"), this.frameGroup, this.gi.parity);
    this.lighting.encode(pass("lighting"), this.frameGroup, this.gi.lightingGroup(this.reflections.views, this.gather));
    this.skin.encode(pass("skin"), this.frameGroup, this.lighting.view);
    if (this.filming) this.film.encode(pass("film"), this.frameGroup);
    const transparentDrawn = this.transparent.encode(pass("transparent"), frame.transparent, this.meshGroup, this.resources, lit, this.gbuffer.depth, this.cameraPosition);
    this.particles.encode(pass("particles"), this.frameGroup, lit, this.gbuffer.depth);
    this.volumetrics.encode(pass("volumetrics"), this.frameGroup);
    const picture = this.taa.encode(pass("taa"), this.frameGroup, this.frameIndex & 1);
    this.meter.bind(picture, this.gbuffer);
    this.meter.encode(pass("meter"), this.frameGroup);
    const bloom = this.bloom.encode(pass("bloom"), this.frameGroup, picture);
    const tone = bridge.localTone?.({ headroom: this.gpu.hdr ? state.headroom ?? 3 : 1 }) ?? null;
    if (tone) this.localTone.encode(pass("local tone"), this.frameGroup, picture, this.size);
    this.output.setDevelop(this.balance(state), tone);
    this.output.bind({ picture, bloom, foreign });
    this.output.encode(pass("output"), this.frameGroup, target);
    timer.resolve(encoder);
    device.queue.submit([encoder.finish()]);
    this.meter.collect();
    timer.collect();
    this.lastFrame = {
      draws: frame.draws.length, casters: frame.casters.length, transparent: frame.transparent.length, transparentDrawn,
      reflections: { traced: traceable, size: this.reflections.size },
      particles: motes, haze: this.volumetrics.active,
      gather: Boolean(this.gather && this.gi.ready),
      film: this.film ? { open: this.filming, samples: this.film.taken, of: this.film.samples, stride: this.film.fixedStride ?? this.film.pace.stride } : null,
      foreign: frame.foreign.length, foreignDrawn: Boolean(layer), lights: this.sync.lightCount, shadowDirty,
    };
    const developed = !this.film || state.film === false || !this.gi.ready || (this.filming && this.film.finished);
    const outside = !this.outdoors || this.outdoors.settled;
    return { settled: outside && !converging && exposureSettled && this.stillFrames >= SETTLE_FRAMES && developed, foreign: frame.foreign };
  }

  // The white balance's matrix this frame: toward neutral for the light in
  // view, as far as an eye adapts at this level (whiteBalance.js), times
  // what the bridge asks for.
  balance(state) {
    const share = this.bridge.whiteBalance?.(state) ?? 0;
    if (!(share > 0) || !this.meter.light) return IDENTITY;
    this.whitePoint = balanceStep(this.whitePoint, this.meter.light, state.dt ?? 1 / 60, state.still);
    return balanceMatrix(this.whitePoint, share * adaptationDegree(this.meter.metered ?? 0));
  }

  // The bloom levels' weights this frame (set on the bloom pass); returns
  // their total, the share of the sharp picture they spread.
  bloomWeights(pixelAngle, state) {
    const eye = this.bridge.glare?.() ?? null;
    let weights;
    if (eye) {
      const degrees = (pixelAngle * 180) / Math.PI;
      const key = `${degrees}:${eye.age}:${eye.pigmentation}:${eye.keep}:${eye.share}`;
      if (key !== this.glareKey) {
        this.glareKey = key;
        this.glare = glareWeights(degrees, BLOOM_LEVELS, { age: eye.age, pigmentation: eye.pigmentation, keep: (eye.keep ?? 0.2) / degrees, share: eye.share ?? 1 }).weights;
      }
      weights = this.glare;
      this.bloomThreshold = eye.threshold ?? 1;
    } else {
      this.bloomThreshold = 0;
      const share = (state.bloom ?? BLOOM) / BLOOM_SCALES;
      weights = Array.from({ length: BLOOM_LEVELS }, (_, i) => (i < BLOOM_SCALES ? share : 0));
    }
    this.bloom.setWeights(weights);
    return weights.reduce((a, b) => a + b, 0);
  }

  // Moves this.ev toward where the meter says it should be, or holds it at
  // state.ev when the picture is not metered. Returns whether it is there.
  adaptExposure(state) {
    const start = state.ev ?? 8;
    if (state.metered === false || !this.meter.readings) {
      this.ev = Number.isFinite(this.ev) && state.metered !== false ? this.ev : start;
      return state.metered === false;
    }
    const measured = ev100FromLuminance(this.meter.metered);
    const target = this.bridge.exposure ? this.bridge.exposure(measured, state, { highlight: this.meter.highlight }) : measured;
    // The first reading is taken as it is: the picture opens metered.
    this.ev = exposureStep(this.adapting ? this.ev : null, target, { dt: state.dt ?? 1 / 60, still: state.still });
    this.adapting = true;
    this.exposureTarget = target;
    return Math.abs(this.ev - target) < EXPOSURE_SETTLED;
  }

  stats() {
    return {
      frame: this.frameIndex, size: this.size, hdr: this.gpu.hdr, ...this.lastFrame, gi: this.gi.stats(),
      exposure: { ev: this.ev, target: this.exposureTarget ?? null, metered: this.meter.metered, readings: this.meter.readings },
      whiteBalance: { light: this.meter.light, white: this.whitePoint ?? null },
      // Milliseconds of GPU time per pass, averaged; null without timestamp queries.
      timings: this.timer.timings,
    };
  }

  // Probe counts and the mean irradiance they hold (near a point, if
  // given: { point, radius }), read back from the GPU.
  probeStats(near) {
    return this.gi.probeStats(near);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.captureTexture?.destroy();
    this.foreign?.dispose();
    this.gi?.dispose();
    this.reflections?.dispose();
    this.gather?.dispose();
    this.film?.dispose();
    this.outdoors?.dispose();
    this.localTone?.dispose();
    this.particles?.dispose();
    this.volumetrics?.dispose();
    this.meter?.dispose();
    this.taa?.dispose();
    this.bloom?.dispose();
    this.timer?.dispose();
    this.resources?.dispose();
    this.sync?.dispose();
    this.device.destroy();
  }
}
