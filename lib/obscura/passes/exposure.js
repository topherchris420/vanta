// The light meter (shaders/exposure.js, lib/obscura/metering.js): each frame
// a histogram of the picture's luminance, copied to one of a few readback
// buffers and read when the GPU is done with it, a frame or two later. The
// engine adapts its exposure toward the latest reading.
import meteringLib from "../metering.js";
import whiteBalanceLib from "../whiteBalance.js";
import exposureProgram from "../shaders/exposure.js";

const { HIGHLIGHT_SHARE, HISTOGRAM, percentileLuminance, trimmedMean } = meteringLib;
const { GRID, LIGHT_TALLIES } = exposureProgram;
const { meteredLight } = whiteBalanceLib;
const BYTES = (HISTOGRAM.bins + LIGHT_TALLIES) * 4;
const READBACKS = 3;

export class ExposurePass {
  constructor(device, module, frameLayout) {
    this.device = device;
    const compute = GPUShaderStage.COMPUTE;
    this.layout = device.createBindGroupLayout({
      label: "exposure",
      entries: [
        { binding: 0, visibility: compute, texture: { sampleType: "unfilterable-float" } },
        { binding: 1, visibility: compute, buffer: { type: "storage" } },
        { binding: 2, visibility: compute, texture: { sampleType: "unfilterable-float" } },
        { binding: 3, visibility: compute, texture: { sampleType: "unfilterable-float" } },
      ],
    });
    // Compiled asynchronously; the engine awaits `compiled` before the first frame.
    this.compiled = device.createComputePipelineAsync({
      label: "cs_histogram",
      layout: device.createPipelineLayout({ bindGroupLayouts: [frameLayout, this.layout] }),
      compute: { module, entryPoint: "cs_histogram" },
    }).then((pipeline) => {
      this.pipeline = pipeline;
    });
    this.histogram = device.createBuffer({ size: BYTES, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST, label: "histogram" });
    this.readbacks = Array.from({ length: READBACKS }, (_, i) => ({
      buffer: device.createBuffer({ size: BYTES, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ, label: `histogram readback ${i}` }),
      busy: false,
    }));
    this.pending = null;
    // The latest reading: the picture's trimmed mean luminance in nits, or
    // null until there is one; `readings` counts them.
    this.metered = null;
    // And the luminance HIGHLIGHT_SHARE of it lies below, in nits.
    this.highlight = null;
    this.readings = 0;
    // The colour of the light in view (linear sRGB, unit luminance), or null.
    this.light = null;
  }

  // The picture to meter: the anti-aliased picture through the haze, as it
  // will be shown, drawn at the frame's exposure. It alternates between two
  // textures, so a group is kept for each.
  bind(picture, gbuffer) {
    this.groups ??= new Map();
    let group = this.groups.get(picture);
    if (!group) {
      group = this.device.createBindGroup({
        layout: this.layout,
        entries: [
          { binding: 0, resource: picture },
          { binding: 1, resource: { buffer: this.histogram } },
          { binding: 2, resource: gbuffer.albedo },
          { binding: 3, resource: gbuffer.normal },
        ],
      });
      this.groups.set(picture, group);
    }
    this.group = group;
  }

  // The pictures metered so far are gone (a resize).
  forget() {
    this.groups = new Map();
  }

  encode(encoder, frameGroup) {
    const readback = this.readbacks.find((candidate) => !candidate.busy);
    if (!readback) return;
    encoder.clearBuffer(this.histogram);
    const pass = encoder.beginComputePass({ label: "exposure" });
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(0, frameGroup);
    pass.setBindGroup(1, this.group);
    pass.dispatchWorkgroups(Math.ceil(GRID[0] / 16), Math.ceil(GRID[1] / 16));
    pass.end();
    encoder.copyBufferToBuffer(this.histogram, 0, readback.buffer, 0, BYTES);
    readback.busy = true;
    this.pending = readback;
  }

  // After the frame's submit: read this frame's histogram when it is ready.
  collect() {
    const readback = this.pending;
    if (!readback) return;
    this.pending = null;
    readback.buffer.mapAsync(GPUMapMode.READ).then(() => {
      if (this.disposed) return;
      const counts = new Uint32Array(readback.buffer.getMappedRange().slice(0));
      readback.buffer.unmap();
      readback.busy = false;
      const bins = counts.subarray(0, HISTOGRAM.bins);
      const metered = trimmedMean(bins);
      this.light = meteredLight(counts.subarray(HISTOGRAM.bins)) ?? this.light;
      if (metered !== null) {
        this.metered = metered;
        this.highlight = percentileLuminance(bins, HIGHLIGHT_SHARE);
        this.readings += 1;
      }
    }).catch(() => {
      // The device went away; the engine reports that itself.
    });
  }

  dispose() {
    this.disposed = true;
  }
}
