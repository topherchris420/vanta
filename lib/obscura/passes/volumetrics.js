// Sunlight in the haze (shaders/volumetrics.js), at half resolution. The
// bridge says where the haze is and how thick: haze() -> { min, max,
// scattering (per metre), anisotropy, reach (metres), steps } or null for
// clear air, in which case the pass draws nothing and `view` is a single
// texel of no haze.
import volumetricsProgram from "../shaders/volumetrics.js";

const { HAZE_BYTES } = volumetricsProgram;

export class VolumetricsPass {
  constructor(device, module, frameLayout) {
    this.device = device;
    const compute = GPUShaderStage.COMPUTE;
    this.layout = device.createBindGroupLayout({
      label: "volumetrics",
      entries: [
        [0, { texture: { sampleType: "depth" } }],
        [1, { texture: { sampleType: "depth" } }],
        [2, { sampler: { type: "comparison" } }],
        [3, { storageTexture: { access: "write-only", format: "rgba16float" } }],
        [4, { buffer: { type: "uniform" } }],
      ].map(([binding, entry]) => ({ binding, visibility: compute, ...entry })),
    });
    // Compiled asynchronously; the engine awaits `compiled` before the first frame.
    this.compiled = device.createComputePipelineAsync({
      label: "cs_volumetrics",
      layout: device.createPipelineLayout({ bindGroupLayouts: [frameLayout, this.layout] }),
      compute: { module, entryPoint: "cs_volumetrics" },
    }).then((pipeline) => {
      this.pipeline = pipeline;
    });
    this.uniform = device.createBuffer({ size: HAZE_BYTES, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, label: "haze" });
    const clear = device.createTexture({ size: [1, 1], format: "rgba16float", usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST, label: "clear air" });
    // Half floats for (0, 0, 0, 1): no light scattered, all transmitted.
    device.queue.writeTexture({ texture: clear }, new Uint16Array([0, 0, 0, 0x3c00]), { bytesPerRow: 8 }, [1, 1]);
    this.clear = clear.createView();
    this.view = this.clear;
  }

  resize(width, height, gbuffer) {
    this.texture?.destroy();
    this.size = [Math.max(1, Math.ceil(width / 2)), Math.max(1, Math.ceil(height / 2))];
    this.texture = this.device.createTexture({ size: this.size, format: "rgba16float", usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING, label: "haze" });
    this.hazeView = this.texture.createView();
    this.depth = gbuffer.depth;
    this.group = null;
  }

  // Before encoding: the haze this frame. Returns the view the TAA pass
  // composites (the clear texel when there is no haze).
  update(haze, shadow) {
    this.active = Boolean(haze && haze.scattering > 0);
    if (!this.active) {
      this.view = this.clear;
      return this.view;
    }
    this.device.queue.writeBuffer(this.uniform, 0, new Float32Array([
      ...haze.min, haze.scattering,
      ...haze.max, haze.anisotropy ?? 0.6,
      haze.reach ?? 30, haze.steps ?? 24, 0, 0,
    ]));
    if (!this.group || this.shadowView !== shadow.view) {
      this.shadowView = shadow.view;
      this.group = this.device.createBindGroup({
        layout: this.layout,
        entries: [this.depth, shadow.view, shadow.sampler, this.hazeView, { buffer: this.uniform }].map((resource, binding) => ({ binding, resource })),
      });
    }
    this.view = this.hazeView;
    return this.view;
  }

  encode(encoder, frameGroup) {
    if (!this.active) return;
    const pass = encoder.beginComputePass({ label: "volumetrics" });
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(0, frameGroup);
    pass.setBindGroup(1, this.group);
    pass.dispatchWorkgroups(Math.ceil(this.size[0] / 8), Math.ceil(this.size[1] / 8));
    pass.end();
  }

  dispose() {
    this.texture?.destroy();
  }
}
