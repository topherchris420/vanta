// Obscura: a WebGPU renderer for three.js scenes, written for the studio's
// Ultra tier. three.js describes the scene; Obscura draws it with its own
// passes, in nits, and computes the bounced light itself.
//
//   const engine = await createObscura({ canvas, hdr, onError, gi: { probesPerFrame } });
//   engine.setScene(scene, bridge);
//   engine.resize(width, height, pixelRatio);
//   engine.render(camera, { dt, time, night });
//   engine.dispose();
//
// `engine.lost` resolves with a reason if the device is lost.
import { Matrix4, Vector3 } from "three";
import cameraMaths from "./camera.js";
import units from "./units.js";
import { compile, openDevice, validated } from "./device.js";
import { Resources } from "./resources.js";
import { SceneSync, defaultBridge } from "./sceneSync.js";
import { GBufferPass } from "./passes/gbuffer.js";
import { ShadowPass } from "./passes/shadow.js";
import { LightingPass } from "./passes/lighting.js";
import { OutputPass } from "./passes/output.js";
import { ForeignPass } from "./passes/foreign.js";
import { GiPass } from "./passes/gi.js";
import { ReflectionPass } from "./passes/reflections.js";
import { TransparentPass } from "./passes/transparent.js";
import common from "./shaders/common.js";
import gbufferProgram from "./shaders/gbuffer.js";
import shadowProgram from "./shaders/shadow.js";
import lightingProgram from "./shaders/lighting.js";
import outputProgram from "./shaders/output.js";
import probesProgram from "./shaders/probes.js";
import aoProgram from "./shaders/ao.js";
import visibilityProgram from "./shaders/visibility.js";
import reflectionsProgram from "./shaders/reflections.js";
import transparentProgram from "./shaders/transparent.js";

export { defaultBridge } from "./sceneSync.js";
export { validated } from "./device.js";

const { FRAME_BYTES } = common;
// Frames the picture keeps being drawn after the camera stops, for what
// accumulates over frames (the traced reflections) to settle.
const SETTLE_FRAMES = 12;
const { jitter, projectionFromCamera } = cameraMaths;
const { exposureFromEv100 } = units;

// IEEE half to float, for reading back an rgba16float canvas format.
function halfToFloat(h) {
  const exponent = (h >> 10) & 31;
  const mantissa = h & 1023;
  const sign = h & 32768 ? -1 : 1;
  if (exponent === 0) return sign * 2 ** -14 * (mantissa / 1024);
  if (exponent === 31) return mantissa ? NaN : sign * Infinity;
  return sign * 2 ** (exponent - 15) * (1 + mantissa / 1024);
}

export async function createObscura({ canvas, hdr = false, onError, gi = {} } = {}) {
  const gpu = await openDevice({ canvas, hdr, onError });
  const engine = new Obscura(gpu, canvas, gi);
  try {
    await validated(gpu.device, () => engine.init());
  } catch (error) {
    engine.dispose();
    throw error;
  }
  return engine;
}

class Obscura {
  constructor(gpu, canvas, giOptions = {}) {
    this.gpu = gpu;
    this.giOptions = giOptions;
    this.device = gpu.device;
    this.canvas = canvas;
    this.frameIndex = 0;
    this.bridge = defaultBridge;
    this.scene = null;
    this.size = [0, 0];
    this.previousViewProj = null;
    this.stillFrames = 0;
    this.cameraPosition = new Vector3();
    this.disposed = false;
    this.lost = this.device.lost.then((info) => (this.disposed ? null : [info.reason, info.message].filter(Boolean).join(": ") || "lost"));
  }

  async init() {
    const device = this.device;
    const [gbufferModule, shadowModule, lightingModule, outputModule, probesModule, aoModule, visibilityModule, reflectionsModule, transparentModule] = await Promise.all([
      compile(device, gbufferProgram, "gbuffer"),
      compile(device, shadowProgram, "shadow"),
      compile(device, lightingProgram, "lighting"),
      compile(device, outputProgram, "output"),
      compile(device, probesProgram, "probes"),
      compile(device, aoProgram, "ao"),
      compile(device, visibilityProgram, "visibility"),
      compile(device, reflectionsProgram, "reflections"),
      compile(device, transparentProgram, "transparent"),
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
    this.reflections = new ReflectionPass(device, reflectionsModule, this.frameLayout);
    this.transparent = new TransparentPass(device, transparentModule, this.meshLayout, this.resources.materialLayout);
    this.output = new OutputPass(device, outputModule, this.frameLayout, this.gpu.format);
    this.foreign = new ForeignPass(device);
    this.foreignDraw = null;
    // Pipelines compile off the GPU process's main thread, so the page (and
    // the WebGL room on screen meanwhile) keeps drawing.
    await Promise.all([
      this.gbuffer.warm(), this.shadow.warm(), this.transparent.warm(),
      this.lighting.compiled, this.output.compiled, this.gi.compiled, this.reflections.compiled,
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
    this.lighting.resize(w, h, this.gbuffer);
    this.gi.resize(w, h, this.gbuffer);
    this.reflections.resize(w, h, this.gbuffer);
    this.output.bind({ picture: this.lighting.view });
  }

  // gi: { ready (the probes), traceable (the scene's BVH) }.
  writeFrame(camera, state, sun, fit, lightCount, foreignGain = 0, gi = {}) {
    const d = this.frameData;
    const [w, h] = this.size;
    camera.updateMatrixWorld();
    const projection = projectionFromCamera({ fov: camera.fov, aspect: camera.aspect, near: camera.near, zoom: camera.zoom, view: camera.view });
    const unjittered = new Matrix4().fromArray(projection).multiply(camera.matrixWorldInverse);
    const [jx, jy] = state.jitter ? jitter(this.frameIndex, w, h) : [0, 0];
    // With w = -z, subtracting from m[8] and m[9] moves NDC by +jx, +jy.
    const jittered = new Float32Array(projection);
    jittered[8] -= jx;
    jittered[9] -= jy;
    const viewProj = new Matrix4().fromArray(jittered).multiply(camera.matrixWorldInverse);
    d.set(viewProj.elements, 0);
    d.set(new Matrix4().copy(viewProj).invert().elements, 16);
    d.set(this.previousViewProj ?? unjittered.elements, 32);
    d.set(unjittered.elements, 48);
    d.set(fit.matrix, 64);
    const moved = !this.previousViewProj || unjittered.elements.some((value, i) => Math.abs(value - this.previousViewProj[i]) > 1e-6);
    this.stillFrames = moved ? 0 : this.stillFrames + 1;
    this.previousViewProj = Float32Array.from(unjittered.elements);
    let o = 80;
    const put = (...values) => {
      d.set(values, o);
      o += 4;
    };
    const position = camera.getWorldPosition(this.cameraPosition);
    put(position.x, position.y, position.z, camera.near);
    put(w, h, 1 / w, 1 / h);
    put(jx, jy, this.previousJitter?.[0] ?? 0, this.previousJitter?.[1] ?? 0);
    this.previousJitter = [jx, jy];
    put(...sun.direction, Math.tan(sun.angularRadius));
    put(sun.color[0] * sun.illuminance, sun.color[1] * sun.illuminance, sun.color[2] * sun.illuminance, 0);
    const sky = this.bridge.sky?.() ?? { day: 1, night: 1, lamps: 1, yaw: 0 };
    put(sky.day, sky.night, sky.lamps, sky.yaw);
    this.exposure = exposureFromEv100(state.ev ?? 8);
    put(state.time ?? 0, state.night ?? 0, this.frameIndex, this.exposure);
    this.frameWords[o] = lightCount;
    this.frameWords[o + 1] = this.frameIndex;
    this.frameWords[o + 2] = 0;
    this.frameWords[o + 3] = 0;
    o += 4;
    put(fit.width, fit.height, fit.depth, fit.texel);
    put(gi.ready ? 1 : 0, state.ambient ?? 0, gi.traceable ? 1 : 0, 0);
    const pixelAngle = (2 * Math.tan((camera.fov * Math.PI) / 360)) / h;
    put(foreignGain, pixelAngle, this.gpu.hdr ? state.headroom ?? 3 : 1, 0);
    this.device.queue.writeBuffer(this.frameBuffer, 0, d);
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

    const sun = bridge.sun?.() ?? { direction: [0, 1, 0], color: [1, 1, 1], illuminance: 0, angularRadius: 0.0047 };
    const receivers = bridge.shadowBox?.() ?? { min: [-10, 0, -10], max: [10, 4, 10] };
    const shadowDirty = this.shadow.update(sun.direction, receivers, frame.casters, (object) => bridge.isStatic(object));
    // Nothing foreign in view: no draw, no copy.
    const layer = frame.foreign.length && this.foreignDraw ? this.foreignDraw(frame.foreign, camera) : null;
    this.output.bind({ foreign: layer ? this.foreign.upload(layer.source) : this.foreign.blank });
    const panorama = this.resources.texture(bridge.sky?.().panorama) ?? this.resources.white;
    this.gi.prepare(frame.statics, bridge);
    const converging = this.gi.update({
      lightBuffer: this.sync.lightBuffer,
      lightRecords: frame.lights,
      sun,
      night: state.night ?? 0,
      capsules: bridge.capsules?.() ?? null,
      shadow: this.shadow,
      panorama,
    });
    const traceable = this.gi.traceable;
    this.writeFrame(camera, state, sun, this.shadow.fit, this.sync.lightCount, layer ? layer.gain ?? 1 : 0, { ready: this.gi.ready, traceable });
    this.lighting.bindScene(this.sync.lightBuffer, this.shadow, panorama);
    const traced = this.gi.sceneResources();
    this.reflections.bindScene(traced, this.sync.lightBuffer, this.shadow, panorama);
    this.transparent.bindScene(traced, this.sync.lightBuffer, this.shadow, panorama);

    const encoder = device.createCommandEncoder({ label: "frame" });
    if (shadowDirty) this.shadow.encode(encoder, frame.casters, this.meshGroup, this.resources);
    this.gi.encodeProbes(encoder, this.frameGroup);
    this.gbuffer.encode(encoder, frame.draws, this.meshGroup, this.resources);
    this.gi.encodeScreen(encoder, this.frameGroup, this.sync.lightCount);
    if (traceable) this.reflections.encode(encoder, this.frameGroup, this.gi.parity);
    this.lighting.encode(encoder, this.frameGroup, this.gi.lightingGroup(this.reflections.views));
    const transparentDrawn = this.transparent.encode(encoder, frame.transparent, this.meshGroup, this.resources, this.lighting.view, this.gbuffer.depth, this.cameraPosition);
    this.output.encode(encoder, this.frameGroup, target);
    device.queue.submit([encoder.finish()]);
    this.lastFrame = { draws: frame.draws.length, casters: frame.casters.length, transparent: frame.transparent.length, transparentDrawn, reflections: { traced: traceable, size: this.reflections.size }, foreign: frame.foreign.length, foreignDrawn: Boolean(layer), lights: this.sync.lightCount, shadowDirty };
    return { settled: !converging && this.stillFrames >= SETTLE_FRAMES, foreign: frame.foreign };
  }

  stats() {
    return { frame: this.frameIndex, size: this.size, hdr: this.gpu.hdr, ...this.lastFrame, gi: this.gi.stats() };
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
    this.resources?.dispose();
    this.sync?.dispose();
    this.device.destroy();
  }
}
