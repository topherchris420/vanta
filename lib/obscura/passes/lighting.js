// Runs shaders/lighting.js over the G-buffer into the lit buffer (rgba16float).
export class LightingPass {
  // giLayout: group 3, the probe volume, AO, lamp visibility and the traced
  // reflections (passes/gi.js).
  constructor(device, module, frameLayout, giLayout) {
    this.device = device;
    const texture = (sampleType = "float") => ({ texture: { sampleType } });
    const compute = GPUShaderStage.COMPUTE;
    this.inputLayout = device.createBindGroupLayout({
      label: "lighting inputs",
      entries: [
        { binding: 0, visibility: compute, ...texture() },
        { binding: 1, visibility: compute, ...texture("unfilterable-float") },
        { binding: 2, visibility: compute, ...texture("unfilterable-float") },
        { binding: 3, visibility: compute, ...texture("unfilterable-float") },
        { binding: 4, visibility: compute, texture: { sampleType: "depth" } },
        { binding: 5, visibility: compute, storageTexture: { access: "write-only", format: "rgba16float" } },
        // Skin's diffuse light, for the skin pass (passes/skin.js).
        { binding: 6, visibility: compute, storageTexture: { access: "write-only", format: "rgba16float" } },
      ],
    });
    this.sceneLayout = device.createBindGroupLayout({
      label: "lighting scene",
      entries: [
        { binding: 0, visibility: compute, buffer: { type: "read-only-storage" } },
        { binding: 1, visibility: compute, texture: { sampleType: "depth" } },
        { binding: 2, visibility: compute, sampler: { type: "comparison" } },
        { binding: 3, visibility: compute, texture: {} },
        { binding: 4, visibility: compute, sampler: {} },
      ],
    });
    // Compiled asynchronously; the engine awaits `compiled` before the first frame.
    this.compiled = device.createComputePipelineAsync({
      label: "lighting",
      layout: device.createPipelineLayout({ bindGroupLayouts: [frameLayout, this.inputLayout, this.sceneLayout, giLayout] }),
      compute: { module, entryPoint: "cs_main" },
    }).then((pipeline) => {
      this.pipeline = pipeline;
    });
    this.linearSampler = device.createSampler({ minFilter: "linear", magFilter: "linear", mipmapFilter: "linear", addressModeU: "repeat", addressModeV: "clamp-to-edge" });
    this.sceneKey = null;
  }

  resize(width, height, gbuffer, skinView) {
    this.texture?.destroy();
    this.texture = this.device.createTexture({
      size: [width, height],
      format: "rgba16float",
      // Render attachment: the transparent pass draws over it.
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
      label: "lit",
    });
    this.view = this.texture.createView();
    this.size = [width, height];
    this.inputGroup = this.device.createBindGroup({
      layout: this.inputLayout,
      entries: [gbuffer.albedo, gbuffer.normal, gbuffer.emissive, gbuffer.motion, gbuffer.depth, this.view, skinView].map((resource, binding) => ({ binding, resource })),
    });
  }

  bindScene(lightBuffer, shadow, panorama) {
    const key = [lightBuffer, shadow.view, panorama];
    if (this.sceneKey && key.every((value, i) => value === this.sceneKey[i])) return;
    this.sceneKey = key;
    this.sceneGroup = this.device.createBindGroup({
      layout: this.sceneLayout,
      entries: [
        { binding: 0, resource: { buffer: lightBuffer } },
        { binding: 1, resource: shadow.view },
        { binding: 2, resource: shadow.sampler },
        { binding: 3, resource: panorama },
        { binding: 4, resource: this.linearSampler },
      ],
    });
  }

  encode(encoder, frameGroup, giGroup) {
    const pass = encoder.beginComputePass({ label: "lighting" });
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(0, frameGroup);
    pass.setBindGroup(1, this.inputGroup);
    pass.setBindGroup(2, this.sceneGroup);
    pass.setBindGroup(3, giGroup);
    pass.dispatchWorkgroups(Math.ceil(this.size[0] / 8), Math.ceil(this.size[1] / 8));
    pass.end();
  }
}
