// Temporal anti-aliasing (shaders/taa.js): the lit picture, seen through the
// haze, blended into a history that alternates between two textures. The
// one written this frame is the picture the meter, bloom and output read.
export class TaaPass {
  constructor(device, module, frameLayout) {
    this.device = device;
    const compute = GPUShaderStage.COMPUTE;
    const tex = (sampleType = "float") => ({ texture: { sampleType } });
    this.layout = device.createBindGroupLayout({
      label: "taa",
      entries: [
        [0, tex("unfilterable-float")], [1, tex("unfilterable-float")], [2, tex("depth")], [3, tex()], [4, { sampler: {} }], [5, tex()],
        [6, { storageTexture: { access: "write-only", format: "rgba16float" } }],
      ].map(([binding, entry]) => ({ binding, visibility: compute, ...entry })),
    });
    // Compiled asynchronously; the engine awaits `compiled` before the first frame.
    this.compiled = device.createComputePipelineAsync({
      label: "cs_taa",
      layout: device.createPipelineLayout({ bindGroupLayouts: [frameLayout, this.layout] }),
      compute: { module, entryPoint: "cs_taa" },
    }).then((pipeline) => {
      this.pipeline = pipeline;
    });
    this.sampler = device.createSampler({ minFilter: "linear", magFilter: "linear", addressModeU: "clamp-to-edge", addressModeV: "clamp-to-edge" });
    this.groups = null;
  }

  resize(width, height) {
    this.textures?.forEach((texture) => texture.destroy());
    this.size = [width, height];
    this.textures = [0, 1].map((i) => this.device.createTexture({
      size: [width, height],
      format: "rgba16float",
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
      label: `taa ${i}`,
    }));
    this.views = this.textures.map((texture) => texture.createView());
    this.groups = null;
    // Nothing to blend with until a frame has been drawn at this size.
    this.valid = false;
  }

  // inputs: { lit, motion, depth, fog } views; rebuilt when one changes.
  bind(inputs) {
    const key = [inputs.lit, inputs.motion, inputs.depth, inputs.fog];
    if (this.groups && this.key.every((value, i) => value === key[i])) return;
    this.key = key;
    this.groups = [0, 1].map((parity) => this.device.createBindGroup({
      layout: this.layout,
      entries: [
        inputs.lit, inputs.motion, inputs.depth, this.views[1 - parity], this.sampler, inputs.fog, this.views[parity],
      ].map((resource, binding) => ({ binding, resource })),
    }));
  }

  // Writes views[parity]; returns it.
  encode(encoder, frameGroup, parity) {
    const pass = encoder.beginComputePass({ label: "taa" });
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(0, frameGroup);
    pass.setBindGroup(1, this.groups[parity]);
    pass.dispatchWorkgroups(Math.ceil(this.size[0] / 8), Math.ceil(this.size[1] / 8));
    pass.end();
    this.valid = true;
    return this.views[parity];
  }

  dispose() {
    this.textures?.forEach((texture) => texture.destroy());
  }
}
