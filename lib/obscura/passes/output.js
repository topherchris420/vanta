// Draws the finished picture onto the canvas through shaders/output.js.
export class OutputPass {
  constructor(device, module, frameLayout, format) {
    this.device = device;
    this.layout = device.createBindGroupLayout({
      label: "output",
      entries: [
        { binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: {} },
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: {} },
        { binding: 2, visibility: GPUShaderStage.FRAGMENT, sampler: {} },
        { binding: 3, visibility: GPUShaderStage.FRAGMENT, texture: {} },
      ],
    });
    // Compiled asynchronously; the engine awaits `compiled` before the first frame.
    this.compiled = device.createRenderPipelineAsync({
      label: "output",
      layout: device.createPipelineLayout({ bindGroupLayouts: [frameLayout, this.layout] }),
      vertex: { module, entryPoint: "vs_main" },
      fragment: { module, entryPoint: "fs_main", targets: [{ format }] },
      primitive: { topology: "triangle-list" },
    }).then((pipeline) => {
      this.pipeline = pipeline;
    });
    this.sampler = device.createSampler({ minFilter: "linear", magFilter: "linear" });
    const black = device.createTexture({ size: [1, 1], format: "rgba16float", usage: GPUTextureUsage.TEXTURE_BINDING });
    this.black = black.createView();
  }

  // Point the pass at its inputs; rebuilds the bind group only on a change.
  bind({ picture = this.views?.picture, bloom = this.views?.bloom ?? this.black, foreign = this.views?.foreign ?? this.black } = {}) {
    const views = { picture, bloom, foreign };
    if (this.group && this.views.picture === picture && this.views.bloom === bloom && this.views.foreign === foreign) return;
    this.views = views;
    this.group = this.device.createBindGroup({
      layout: this.layout,
      entries: [
        { binding: 0, resource: picture },
        { binding: 1, resource: bloom },
        { binding: 2, resource: this.sampler },
        { binding: 3, resource: foreign },
      ],
    });
  }

  encode(encoder, frameGroup, target) {
    const pass = encoder.beginRenderPass({
      label: "output",
      colorAttachments: [{ view: target, loadOp: "clear", storeOp: "store", clearValue: [0, 0, 0, 1] }],
    });
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(0, frameGroup);
    pass.setBindGroup(1, this.group);
    pass.draw(3);
    pass.end();
  }
}
