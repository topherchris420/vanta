// Bloom (shaders/bloom.js): the anti-aliased picture halved LEVELS times,
// then built back up, each level at its weight (setWeights). The top of the
// chain (half resolution) is what the output pass adds.
import bloomProgram from "../shaders/bloom.js";

const { LEVELS } = bloomProgram;

export class BloomPass {
  constructor(device, module, frameLayout) {
    this.device = device;
    const compute = GPUShaderStage.COMPUTE;
    const out = { storageTexture: { access: "write-only", format: "rgba16float" } };
    const layout = (label, entries) => device.createBindGroupLayout({ label, entries: entries.map(([binding, entry]) => ({ binding, visibility: compute, ...entry })) });
    this.downLayout = layout("bloom down", [[0, { texture: {} }], [1, { sampler: {} }], [2, out]]);
    this.upLayout = layout("bloom up", [[0, { texture: {} }], [1, { sampler: {} }], [2, out], [3, { texture: { sampleType: "unfilterable-float" } }], [4, { buffer: { type: "uniform" } }]]);
    // One small uniform per step up: (own weight, source weight).
    this.weightBuffers = Array.from({ length: LEVELS - 1 }, (_, i) => device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, label: `bloom weights ${i}` }));
    this.weights = null;
    const pipeline = (entryPoint, groupLayout) => device.createComputePipelineAsync({
      label: entryPoint,
      layout: device.createPipelineLayout({ bindGroupLayouts: [frameLayout, groupLayout] }),
      compute: { module, entryPoint },
    });
    // Compiled asynchronously; the engine awaits `compiled` before the first frame.
    this.compiled = Promise.all([pipeline("cs_down", this.downLayout), pipeline("cs_up", this.upLayout)]).then(([down, up]) => {
      this.downPipeline = down;
      this.upPipeline = up;
    });
    this.sampler = device.createSampler({ minFilter: "linear", magFilter: "linear", addressModeU: "clamp-to-edge", addressModeV: "clamp-to-edge" });
  }

  resize(width, height) {
    [...(this.down ?? []), ...(this.up ?? [])].forEach((level) => level.texture.destroy());
    const level = (w, h, label) => {
      const texture = this.device.createTexture({
        size: [Math.max(1, w), Math.max(1, h)],
        format: "rgba16float",
        usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
        label,
      });
      return { texture, view: texture.createView(), size: [texture.width, texture.height] };
    };
    this.down = [];
    let [w, h] = [width, height];
    for (let i = 0; i < LEVELS; i += 1) {
      w = Math.ceil(w / 2);
      h = Math.ceil(h / 2);
      this.down.push(level(w, h, `bloom down ${i}`));
    }
    // up[i] is built from up[i + 1] (the bottom level is down's own).
    this.up = this.down.slice(0, -1).map((d, i) => level(d.size[0], d.size[1], `bloom up ${i}`));
    this.source = null;
    this.view = this.up[0].view;
  }

  // weights[i]: the share of the picture level i spreads (LEVELS of them).
  // Written only when they change.
  setWeights(weights) {
    if (this.weights && weights.every((w, i) => w === this.weights[i])) return;
    this.weights = weights.slice();
    for (let i = 0; i < LEVELS - 1; i += 1) {
      const source = i === LEVELS - 2 ? weights[LEVELS - 1] : 1;
      this.device.queue.writeBuffer(this.weightBuffers[i], 0, new Float32Array([weights[i], source, 0, 0]));
    }
  }

  // source: the anti-aliased picture this frame.
  encode(encoder, frameGroup, source) {
    const device = this.device;
    if (this.source !== source) {
      this.source = source;
      const group = (layout, entries) => device.createBindGroup({ layout, entries: entries.map((resource, binding) => ({ binding, resource })) });
      this.downGroups = this.down.map((level, i) => group(this.downLayout, [i === 0 ? source : this.down[i - 1].view, this.sampler, level.view]));
      this.upGroups = this.up.map((level, i) => group(this.upLayout, [
        i === this.up.length - 1 ? this.down[i + 1].view : this.up[i + 1].view, this.sampler, level.view, this.down[i].view, { buffer: this.weightBuffers[i] },
      ]));
    }
    const pass = encoder.beginComputePass({ label: "bloom" });
    pass.setBindGroup(0, frameGroup);
    pass.setPipeline(this.downPipeline);
    this.down.forEach((level, i) => {
      pass.setBindGroup(1, this.downGroups[i]);
      pass.dispatchWorkgroups(Math.ceil(level.size[0] / 8), Math.ceil(level.size[1] / 8));
    });
    pass.setPipeline(this.upPipeline);
    for (let i = this.up.length - 1; i >= 0; i -= 1) {
      pass.setBindGroup(1, this.upGroups[i]);
      pass.dispatchWorkgroups(Math.ceil(this.up[i].size[0] / 8), Math.ceil(this.up[i].size[1] / 8));
    }
    pass.end();
    return this.view;
  }

  dispose() {
    this.weightBuffers.forEach((buffer) => buffer.destroy());
    [...(this.down ?? []), ...(this.up ?? [])].forEach((level) => level.texture.destroy());
  }
}
