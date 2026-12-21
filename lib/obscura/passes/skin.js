// Runs shaders/skin.js between lighting and the transparent pass: the skin
// target (written by lighting) blurred along x into a second target, then
// along y and added over the lit picture. Two rgba16float targets at the
// lighting's size; with no skin on screen both passes find nothing to do.
export class SkinPass {
  constructor(device, modules, frameLayout) {
    this.device = device;
    const compute = GPUShaderStage.COMPUTE;
    const fragment = GPUShaderStage.FRAGMENT;
    this.blurLayout = device.createBindGroupLayout({
      label: "skin blur",
      entries: [
        { binding: 0, visibility: compute, texture: { sampleType: "unfilterable-float" } },
        { binding: 1, visibility: compute, texture: { sampleType: "depth" } },
        { binding: 2, visibility: compute, storageTexture: { access: "write-only", format: "rgba16float" } },
      ],
    });
    this.compositeLayout = device.createBindGroupLayout({
      label: "skin composite",
      entries: [
        { binding: 0, visibility: fragment, texture: { sampleType: "unfilterable-float" } },
        { binding: 1, visibility: fragment, texture: { sampleType: "depth" } },
        { binding: 2, visibility: fragment, texture: { sampleType: "unfilterable-float" } },
      ],
    });
    const blur = device.createComputePipelineAsync({
      label: "skin blur",
      layout: device.createPipelineLayout({ bindGroupLayouts: [frameLayout, this.blurLayout] }),
      compute: { module: modules.blur, entryPoint: "cs_blur" },
    });
    const composite = device.createRenderPipelineAsync({
      label: "skin composite",
      layout: device.createPipelineLayout({ bindGroupLayouts: [frameLayout, this.compositeLayout] }),
      vertex: { module: modules.composite, entryPoint: "vs_main" },
      fragment: {
        module: modules.composite,
        entryPoint: "fs_composite",
        targets: [{
          format: "rgba16float",
          blend: { color: { srcFactor: "one", dstFactor: "one", operation: "add" }, alpha: { srcFactor: "zero", dstFactor: "one", operation: "add" } },
        }],
      },
      primitive: { topology: "triangle-list" },
    });
    // Compiled asynchronously; the engine awaits `compiled` before the first frame.
    this.compiled = Promise.all([blur, composite]).then(([blurPipeline, compositePipeline]) => {
      this.blurPipeline = blurPipeline;
      this.compositePipeline = compositePipeline;
    });
  }

  // Before the lighting pass's own resize: it writes into this.view.
  resize(width, height, gbuffer) {
    this.texture?.destroy();
    this.blurredTexture?.destroy();
    const target = (label) => this.device.createTexture({
      size: [width, height],
      format: "rgba16float",
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
      label,
    });
    this.texture = target("skin");
    this.blurredTexture = target("skin blurred");
    this.view = this.texture.createView();
    this.blurredView = this.blurredTexture.createView();
    this.size = [width, height];
    this.blurGroup = this.device.createBindGroup({
      layout: this.blurLayout,
      entries: [this.view, gbuffer.depth, this.blurredView].map((resource, binding) => ({ binding, resource })),
    });
    this.compositeGroup = this.device.createBindGroup({
      layout: this.compositeLayout,
      entries: [this.blurredView, gbuffer.depth, gbuffer.albedo].map((resource, binding) => ({ binding, resource })),
    });
  }

  encode(encoder, frameGroup, litView) {
    const blur = encoder.beginComputePass({ label: "skin blur" });
    blur.setPipeline(this.blurPipeline);
    blur.setBindGroup(0, frameGroup);
    blur.setBindGroup(1, this.blurGroup);
    blur.dispatchWorkgroups(Math.ceil(this.size[0] / 8), Math.ceil(this.size[1] / 8));
    blur.end();
    const composite = encoder.beginRenderPass({
      label: "skin composite",
      colorAttachments: [{ view: litView, loadOp: "load", storeOp: "store" }],
    });
    composite.setPipeline(this.compositePipeline);
    composite.setBindGroup(0, frameGroup);
    composite.setBindGroup(1, this.compositeGroup);
    composite.draw(3);
    composite.end();
  }
}
