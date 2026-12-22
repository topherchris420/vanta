// Draws the finished picture onto the canvas through shaders/output.js.
import filmLib from "../film.js";

const { cameraUniform } = filmLib;

export class OutputPass {
  constructor(device, module, frameLayout, format, toneGrid) {
    this.device = device;
    this.layout = device.createBindGroupLayout({
      label: "output",
      entries: [
        { binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: {} },
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: {} },
        { binding: 2, visibility: GPUShaderStage.FRAGMENT, sampler: {} },
        { binding: 3, visibility: GPUShaderStage.FRAGMENT, texture: {} },
        { binding: 4, visibility: GPUShaderStage.FRAGMENT, texture: { viewDimension: "3d" } },
        { binding: 5, visibility: GPUShaderStage.FRAGMENT, buffer: { type: "uniform" } },
        { binding: 6, visibility: GPUShaderStage.FRAGMENT, buffer: { type: "uniform" } },
      ],
    });
    // The camera (lib/obscura/film.js): white balance, curve, grain, rods.
    this.cameraBuffer = device.createBuffer({ size: 80, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, label: "camera" });
    this.setCamera(cameraUniform(null, 0));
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
    this.toneGrid = toneGrid;
    this.develop = device.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, label: "develop" });
  }

  // balance: three rows of three (whiteBalance.js). tone: { highlights,
  // shadows, middle }, or null for none.
  setDevelop(balance, tone) {
    this.device.queue.writeBuffer(this.develop, 0, new Float32Array([
      ...balance.flatMap((row) => [...row, 0]),
      tone?.highlights ?? 0, tone?.shadows ?? 0, tone?.middle ?? 0.18, 0,
    ]));
  }

  // Point the pass at its inputs. The picture alternates between the
  // anti-aliasing's two textures, so a group is kept for each picture until
  // the bloom or the foreign layer changes.
  bind({ picture, bloom = this.black, foreign = this.black }) {
    if (!this.groups || this.bloomView !== bloom || this.foreignView !== foreign) {
      this.bloomView = bloom;
      this.foreignView = foreign;
      this.groups = new Map();
    }
    let group = this.groups.get(picture);
    if (!group) {
      group = this.device.createBindGroup({
        layout: this.layout,
        entries: [picture, bloom, this.sampler, foreign, this.toneGrid, { buffer: this.develop }, { buffer: this.cameraBuffer }].map((resource, binding) => ({ binding, resource })),
      });
      this.groups.set(picture, group);
    }
    this.group = group;
  }

  // The camera's uniform for the frames that follow (film.js cameraUniform).
  setCamera(values) {
    this.device.queue.writeBuffer(this.cameraBuffer, 0, values);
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
