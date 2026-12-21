// Builds the bilateral grid local tone mapping reads (shaders/localTone.js).
import localToneProgram from "../shaders/localTone.js";

const { CELLS, GRID, STEP } = localToneProgram;

export class LocalTonePass {
  constructor(device, module, frameLayout) {
    this.device = device;
    const compute = GPUShaderStage.COMPUTE;
    this.layout = device.createBindGroupLayout({
      label: "local tone",
      entries: [
        { binding: 0, visibility: compute, texture: { sampleType: "unfilterable-float" } },
        { binding: 1, visibility: compute, buffer: { type: "storage" } },
        { binding: 2, visibility: compute, storageTexture: { access: "write-only", format: "rgba16float", viewDimension: "3d" } },
      ],
    });
    const layout = device.createPipelineLayout({ bindGroupLayouts: [frameLayout, this.layout] });
    this.compiled = Promise.all(["cs_splat", "cs_blur"].map((entryPoint) => device.createComputePipelineAsync({ label: entryPoint, layout, compute: { module, entryPoint } })))
      .then((pipelines) => {
        this.pipelines = pipelines;
      });
    this.cells = device.createBuffer({ size: CELLS * 8, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, label: "local tone cells" });
    this.texture = device.createTexture({
      size: [GRID.width, GRID.height, GRID.depth], dimension: "3d", format: "rgba16float",
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING, label: "local tone grid",
    });
    this.view = this.texture.createView();
    this.groups = new Map();
  }

  // The pictures seen so far are gone (a resize).
  forget() {
    this.groups = new Map();
  }

  encode(encoder, frameGroup, picture, size) {
    let group = this.groups.get(picture);
    if (!group) {
      group = this.device.createBindGroup({ layout: this.layout, entries: [picture, { buffer: this.cells }, this.view].map((resource, binding) => ({ binding, resource })) });
      this.groups.set(picture, group);
    }
    encoder.clearBuffer(this.cells);
    const pass = encoder.beginComputePass({ label: "local tone" });
    pass.setBindGroup(0, frameGroup);
    pass.setBindGroup(1, group);
    pass.setPipeline(this.pipelines[0]);
    pass.dispatchWorkgroups(Math.ceil(size[0] / STEP / 8), Math.ceil(size[1] / STEP / 8));
    pass.setPipeline(this.pipelines[1]);
    pass.dispatchWorkgroups(Math.ceil(GRID.width / 4), Math.ceil(GRID.height / 4), Math.ceil(GRID.depth / 4));
    pass.end();
  }

  dispose() {
    this.cells.destroy();
    this.texture.destroy();
  }
}
