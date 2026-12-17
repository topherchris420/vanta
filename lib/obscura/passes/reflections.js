// Traced reflections at half resolution (shaders/reflections.js): one ray a
// pixel through the GI scene's BVH, then temporal accumulation into one of
// two histories, the one the lighting pass reads this frame.
export class ReflectionPass {
  constructor(device, module, frameLayout) {
    this.device = device;
    const compute = GPUShaderStage.COMPUTE;
    const tex = (sampleType = "float") => ({ texture: { sampleType } });
    const out = { storageTexture: { access: "write-only", format: "rgba16float" } };
    const storage = { buffer: { type: "read-only-storage" } };
    const layout = (label, entries) => device.createBindGroupLayout({ label, entries: entries.map(([binding, entry]) => ({ binding, visibility: compute, ...entry })) });
    this.traceInputs = layout("reflection trace inputs", [[0, tex()], [1, tex("unfilterable-float")], [2, tex("depth")], [3, tex("unfilterable-float")], [4, out]]);
    this.accumulateInputs = layout("reflection accumulate inputs", [[1, tex("unfilterable-float")], [3, tex("unfilterable-float")], [5, tex("unfilterable-float")], [6, tex("unfilterable-float")], [7, out]]);
    this.sceneLayout = layout("reflection scene", [
      [0, { buffer: { type: "uniform" } }],
      [1, storage], [2, storage], [3, storage], [4, storage], [5, storage], [6, storage],
      [7, tex()], [8, tex()], [9, { sampler: {} }], [10, tex("depth")], [11, { sampler: { type: "comparison" } }], [12, tex()],
    ]);
    const pipeline = (entryPoint, groups) => device.createComputePipelineAsync({
      label: entryPoint,
      layout: device.createPipelineLayout({ bindGroupLayouts: [frameLayout, ...groups] }),
      compute: { module, entryPoint },
    });
    // Compiled asynchronously; the engine awaits `compiled` before the first frame.
    this.compiled = Promise.all([
      pipeline("cs_trace_reflections", [this.traceInputs, this.sceneLayout]),
      pipeline("cs_accumulate_reflections", [this.accumulateInputs]),
    ]).then(([trace, accumulate]) => {
      this.tracePipeline = trace;
      this.accumulatePipeline = accumulate;
    });
    this.linearSampler = device.createSampler({ minFilter: "linear", magFilter: "linear", mipmapFilter: "linear", addressModeU: "repeat", addressModeV: "clamp-to-edge" });
    this.sceneKey = null;
  }

  resize(width, height, gbuffer) {
    const device = this.device;
    this.textures?.forEach((texture) => texture.destroy());
    this.size = [Math.max(1, Math.ceil(width / 2)), Math.max(1, Math.ceil(height / 2))];
    const target = (label) => device.createTexture({ size: this.size, format: "rgba16float", usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING, label });
    this.textures = [target("reflection raw"), target("reflection a"), target("reflection b")];
    const [raw, a, b] = this.textures.map((texture) => texture.createView());
    this.views = [a, b];
    this.traceGroup = device.createBindGroup({
      layout: this.traceInputs,
      entries: [gbuffer.albedo, gbuffer.normal, gbuffer.depth, gbuffer.motion, raw].map((resource, binding) => ({ binding, resource })),
    });
    // Frame by frame, each history is read while the other is written.
    this.accumulateGroups = [0, 1].map((parity) => device.createBindGroup({
      layout: this.accumulateInputs,
      entries: [[1, gbuffer.normal], [3, gbuffer.motion], [5, raw], [6, this.views[1 - parity]], [7, this.views[parity]]].map(([binding, resource]) => ({ binding, resource })),
    }));
  }

  // scene: the GI pass's sceneResources(); and the lamps, shadow map, sky.
  bindScene(scene, lightBuffer, shadow, panorama) {
    const key = [scene.nodes, scene.states, scene.irradiance, lightBuffer, shadow.view, panorama];
    if (this.sceneKey && key.every((value, i) => value === this.sceneKey[i])) return;
    this.sceneKey = key;
    const buffer = (b) => ({ buffer: b });
    this.sceneGroup = this.device.createBindGroup({
      layout: this.sceneLayout,
      entries: [
        [0, buffer(scene.uniform)], [1, buffer(scene.nodes)], [2, buffer(scene.positions)], [3, buffer(scene.records)],
        [4, buffer(scene.capsules)], [5, buffer(lightBuffer)], [6, buffer(scene.states)],
        [7, scene.irradiance], [8, scene.distance], [9, this.linearSampler], [10, shadow.view], [11, shadow.sampler], [12, panorama],
      ].map(([binding, resource]) => ({ binding, resource })),
    });
  }

  encode(encoder, frameGroup, parity) {
    const pass = encoder.beginComputePass({ label: "reflections" });
    pass.setBindGroup(0, frameGroup);
    pass.setPipeline(this.tracePipeline);
    pass.setBindGroup(1, this.traceGroup);
    pass.setBindGroup(2, this.sceneGroup);
    pass.dispatchWorkgroups(Math.ceil(this.size[0] / 8), Math.ceil(this.size[1] / 8));
    pass.setPipeline(this.accumulatePipeline);
    pass.setBindGroup(1, this.accumulateGroups[parity]);
    pass.dispatchWorkgroups(Math.ceil(this.size[0] / 8), Math.ceil(this.size[1] / 8));
    pass.end();
  }

  dispose() {
    this.textures?.forEach((texture) => texture.destroy());
  }
}
