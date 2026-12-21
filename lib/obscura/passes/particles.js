// Lit motes (shaders/particles.js), drawn additively into the lit picture.
// The bridge hands over particles() -> Float32Array of 8 floats a mote:
// (x, y, z, radius in metres, albedo r, g, b, opacity), or null.
import { DEPTH_FORMAT } from "./gbuffer.js";

const FLOATS = 8;

export class ParticlePass {
  constructor(device, module, frameLayout) {
    this.device = device;
    this.layout = device.createBindGroupLayout({
      label: "particles",
      entries: [
        { binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: "read-only-storage" } },
        { binding: 1, visibility: GPUShaderStage.VERTEX, texture: { sampleType: "depth" } },
        { binding: 2, visibility: GPUShaderStage.VERTEX, sampler: { type: "comparison" } },
        { binding: 3, visibility: GPUShaderStage.VERTEX, buffer: { type: "read-only-storage" } },
      ],
    });
    // Compiled asynchronously; the engine awaits `compiled` before the first frame.
    this.compiled = device.createRenderPipelineAsync({
      label: "particles",
      layout: device.createPipelineLayout({ bindGroupLayouts: [frameLayout, this.layout] }),
      vertex: { module, entryPoint: "vs_particle" },
      fragment: {
        module,
        entryPoint: "fs_particle",
        targets: [{ format: "rgba16float", blend: { color: { srcFactor: "one", dstFactor: "one" }, alpha: { srcFactor: "zero", dstFactor: "one" } } }],
      },
      primitive: { topology: "triangle-list" },
      depthStencil: { format: DEPTH_FORMAT, depthWriteEnabled: false, depthCompare: "greater" },
    }).then((pipeline) => {
      this.pipeline = pipeline;
    });
    this.capacity = 0;
    this.count = 0;
  }

  // Before encoding: this frame's motes, lit by the sun's shadow map and the
  // scene's lamps (sceneSync's light buffer). Returns how many will be drawn.
  update(data, shadow, lights) {
    this.count = data ? Math.floor(data.length / FLOATS) : 0;
    if (!this.count) return 0;
    if (this.count > this.capacity) {
      this.buffer?.destroy();
      this.capacity = Math.max(64, 2 ** Math.ceil(Math.log2(this.count)));
      this.buffer = this.device.createBuffer({ size: this.capacity * FLOATS * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, label: "particles" });
      this.group = null;
    }
    this.device.queue.writeBuffer(this.buffer, 0, data.buffer, data.byteOffset, this.count * FLOATS * 4);
    if (!this.group || this.shadowView !== shadow.view || this.lights !== lights) {
      this.shadowView = shadow.view;
      this.lights = lights;
      this.group = this.device.createBindGroup({
        layout: this.layout,
        entries: [{ buffer: this.buffer }, shadow.view, shadow.sampler, { buffer: lights }].map((resource, binding) => ({ binding, resource })),
      });
    }
    return this.count;
  }

  encode(encoder, frameGroup, target, depth) {
    if (!this.count) return;
    const pass = encoder.beginRenderPass({
      label: "particles",
      colorAttachments: [{ view: target, loadOp: "load", storeOp: "store" }],
      depthStencilAttachment: { view: depth, depthReadOnly: true },
    });
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(0, frameGroup);
    pass.setBindGroup(1, this.group);
    pass.draw(6, this.count);
    pass.end();
  }

  dispose() {
    this.buffer?.destroy();
  }
}
