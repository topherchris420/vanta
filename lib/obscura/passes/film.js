// The long exposure (shaders/film.js): a running mean of traced paths kept
// in two 32-bit float textures, read and written in turn, and the picture
// developed from it, which stands in for the lit picture downstream.
import filmPlan from "../filmPlan.js";

const { createPace, exposedCell } = filmPlan;
// Still frames before the exposure opens: a glance around never starts it.
const OPENS_AFTER = 6;
// The live picture counts as this many samples; fewer when the lens is
// open, as the live picture has no depth of field.
const PRIOR = { closed: 24, open: 3 };
// What a pixel remembers while something in view moves. What moves starts its
// own pixels again; elsewhere only its shadow changes, and that blurs along
// its path, as it would on film.
const MOVING_MEMORY = 256;

export class FilmPass {
  // samples: paths a pixel gathers before the picture is finished; stride:
  // hold the pace (a check on a slow machine) instead of finding it.
  constructor(device, module, frameLayout, scene, { samples = 384, stride = null } = {}) {
    this.device = device;
    this.scene = scene;
    this.samples = samples;
    this.fixedStride = stride;
    this.pace = createPace();
    this.key = null;
    this.frames = 0;
    this.taken = 0;
    const compute = GPUShaderStage.COMPUTE;
    const tex = (sampleType = "unfilterable-float") => ({ texture: { sampleType } });
    const out = (format) => ({ storageTexture: { access: "write-only", format } });
    this.layout = device.createBindGroupLayout({
      label: "film",
      entries: [tex(), tex(), tex(), tex(), tex("depth"), tex(), tex(), out("rgba32float"), out("rgba16float"), { buffer: { type: "uniform" } }]
        .map((entry, binding) => ({ binding, visibility: compute, ...entry })),
    });
    // Compiled asynchronously; the engine awaits `compiled` before the first frame.
    this.compiled = device.createComputePipelineAsync({
      label: "cs_film",
      layout: device.createPipelineLayout({ bindGroupLayouts: [frameLayout, this.layout, scene.layout] }),
      compute: { module, entryPoint: "cs_film" },
    }).then((pipeline) => {
      this.pipeline = pipeline;
    });
    this.uniform = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, label: "film" });
  }

  resize(width, height, gbuffer, lit) {
    this.size = [width, height];
    this.inputs = [gbuffer.albedo, gbuffer.normal, gbuffer.emissive, gbuffer.motion, gbuffer.depth, lit];
    this.release();
  }

  // The textures are made when an exposure first opens, not before.
  allocate() {
    if (this.textures) return;
    const device = this.device;
    const target = (format, label, usage = 0) => device.createTexture({ size: this.size, format, usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING | usage, label });
    // Render attachment: the transparent pass draws over the developed one.
    this.textures = [target("rgba32float", "film a"), target("rgba32float", "film b"), target("rgba16float", "developed", GPUTextureUsage.RENDER_ATTACHMENT)];
    const [a, b, developed] = this.textures.map((texture) => texture.createView());
    this.view = developed;
    this.groups = [[a, b], [b, a]].map(([from, to]) => device.createBindGroup({
      layout: this.layout,
      entries: [...this.inputs, from, to, developed, { buffer: this.uniform }].map((resource, binding) => ({ binding, resource })),
    }));
  }

  release() {
    this.textures?.forEach((texture) => texture.destroy());
    this.textures = null;
    this.close();
  }

  close() {
    this.frames = 0;
    this.taken = 0;
  }

  // Decides this frame. key: what the exposure depends on, besides the
  // camera; a change starts it again. Returns whether to expose.
  plan({ stillFrames, key, lens, moving, ms, frame }) {
    const joined = key.join("|");
    if (stillFrames < OPENS_AFTER || joined !== this.key) this.close();
    this.key = joined;
    if (stillFrames < OPENS_AFTER) {
      this.open = false;
      return false;
    }
    this.open = true;
    this.allocate();
    const stride = this.fixedStride ?? (this.frames > 0 ? this.pace.next(ms) : this.pace.stride);
    const words = new Uint32Array(8);
    const floats = new Float32Array(words.buffer);
    words.set([stride, exposedCell(frame, stride), this.samples, moving ? MOVING_MEMORY : this.samples]);
    floats.set([lens ? PRIOR.open : PRIOR.closed, this.frames === 0 ? 1 : 0, lens ? 1 : 0], 4);
    this.device.queue.writeBuffer(this.uniform, 0, words);
    this.frames += 1;
    this.taken = Math.min(this.samples, this.taken + 1 / (stride * stride));
    return true;
  }

  get finished() {
    return this.taken >= this.samples;
  }

  encode(encoder, frameGroup) {
    const pass = encoder.beginComputePass({ label: "film" });
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(0, frameGroup);
    pass.setBindGroup(1, this.groups[this.frames & 1]);
    pass.setBindGroup(2, this.scene.group);
    pass.dispatchWorkgroups(Math.ceil(this.size[0] / 8), Math.ceil(this.size[1] / 8));
    pass.end();
  }

  dispose() {
    this.release();
    this.uniform.destroy();
  }
}
