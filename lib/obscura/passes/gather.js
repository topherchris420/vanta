// Per-pixel diffuse global illumination (shaders/gather.js): trace, share
// paths, average over frames, filter. The lighting pass reads `view` and `guide`.
import gatherProgram from "../shaders/gather.js";

const { FILTER_PASSES } = gatherProgram;

export class GatherPass {
  constructor(device, modules, frameLayout, scene) {
    this.device = device;
    this.scene = scene;
    const compute = GPUShaderStage.COMPUTE;
    const tex = (sampleType = "unfilterable-float") => ({ texture: { sampleType } });
    const out = { storageTexture: { access: "write-only", format: "rgba16float" } };
    const layout = (label, entries) => device.createBindGroupLayout({ label, entries: entries.map((entry, binding) => ({ binding, visibility: compute, ...entry })) });
    const uints = { storageTexture: { access: "write-only", format: "rgba32uint" } };
    this.gatherInputs = layout("gather inputs", [tex(), tex("depth"), tex(), tex(), tex("uint"), tex("uint"), uints, uints, out]);
    this.reuseInputs = layout("gather reuse inputs", [tex(), tex("depth"), tex(), tex("uint"), tex("uint"), out]);
    this.accumulateInputs = layout("gather accumulate inputs", [tex(), tex(), tex(), tex(), tex(), tex(), out, out, out]);
    this.filterInputs = layout("gather filter inputs", [tex(), tex(), out, { buffer: { type: "uniform" } }]);
    const pipeline = (module, entryPoint, groups) => device.createComputePipelineAsync({
      label: entryPoint,
      layout: device.createPipelineLayout({ bindGroupLayouts: [frameLayout, ...groups] }),
      compute: { module, entryPoint },
    });
    this.compiled = Promise.all([
      pipeline(modules.gather, "cs_gather", [this.gatherInputs, scene.layout]),
      pipeline(modules.reuse, "cs_reuse", [this.reuseInputs, scene.layout]),
      pipeline(modules.accumulate, "cs_accumulate", [this.accumulateInputs]),
      pipeline(modules.filter, "cs_filter", [this.filterInputs]),
    ]).then((pipelines) => {
      [this.gatherPipeline, this.reusePipeline, this.accumulatePipeline, this.filterPipeline] = pipelines;
    });
    this.strides = Array.from({ length: FILTER_PASSES }, (_, i) => {
      const buffer = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, label: `gather stride ${i}` });
      device.queue.writeBuffer(buffer, 0, new Int32Array([1 << i, 0, 0, 0]));
      return buffer;
    });
  }

  resize(width, height, gbuffer) {
    const device = this.device;
    this.textures?.forEach((texture) => texture.destroy());
    this.size = [Math.max(1, Math.ceil(width / 2)), Math.max(1, Math.ceil(height / 2))];
    const target = (label, format = "rgba16float") => device.createTexture({ size: this.size, format, usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING, label });
    this.textures = ["raw", "prior", "history a", "history b", "guide a", "guide b", "ping", "pong"].map((label) => target(`gather ${label}`))
      .concat(["points a", "points b", "light a", "light b"].map((label) => target(`gather ${label}`, "rgba32uint")));
    const [raw, prior, historyA, historyB, guideA, guideB, ping, pong, pointsA, pointsB, lightA, lightB] = this.textures.map((texture) => texture.createView());
    const histories = [historyA, historyB];
    this.guides = [guideA, guideB];
    const group = (layout, resources) => device.createBindGroup({ layout, entries: resources.map((resource, binding) => ({ binding, resource })) });
    const points = [pointsA, pointsB];
    const light = [lightA, lightB];
    this.gatherGroups = [0, 1].map((parity) => group(this.gatherInputs, [
      gbuffer.normal, gbuffer.depth, gbuffer.motion, this.guides[1 - parity], points[1 - parity], light[1 - parity], points[parity], light[parity], prior,
    ]));
    this.reuseGroups = [0, 1].map((parity) => group(this.reuseInputs, [gbuffer.normal, gbuffer.depth, prior, points[parity], light[parity], raw]));
    this.accumulateGroups = [0, 1].map((parity) => group(this.accumulateInputs, [
      gbuffer.normal, gbuffer.motion, raw, prior, histories[1 - parity], this.guides[1 - parity], histories[parity], this.guides[parity], ping,
    ]));
    const targets = [ping, pong];
    this.filterGroups = [0, 1].map((parity) => this.strides.map((buffer, i) => group(this.filterInputs, [
      this.guides[parity], targets[i & 1], targets[1 - (i & 1)], { buffer },
    ])));
    // Where the last filter pass wrote.
    this.view = targets[FILTER_PASSES & 1];
  }

  encode(encoder, frameGroup, parity) {
    const pass = encoder.beginComputePass({ label: "gather" });
    const run = (pipeline, ...groups) => {
      pass.setPipeline(pipeline);
      groups.forEach((group, i) => pass.setBindGroup(i + 1, group));
      pass.dispatchWorkgroups(Math.ceil(this.size[0] / 8), Math.ceil(this.size[1] / 8));
    };
    pass.setBindGroup(0, frameGroup);
    run(this.gatherPipeline, this.gatherGroups[parity], this.scene.group);
    run(this.reusePipeline, this.reuseGroups[parity], this.scene.group);
    run(this.accumulatePipeline, this.accumulateGroups[parity]);
    for (const group of this.filterGroups[parity]) run(this.filterPipeline, group);
    pass.end();
  }

  dispose() {
    this.textures?.forEach((texture) => texture.destroy());
    this.strides.forEach((buffer) => buffer.destroy());
  }
}
