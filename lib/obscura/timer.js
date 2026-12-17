// GPU timings per pass (lib/obscura/timings.js does the arithmetic). Where
// the device has the "timestamp-query" feature, each render or compute pass
// the engine encodes writes a timestamp as it begins and as it ends; the
// stamps are resolved into one of a few readback buffers and read when the
// GPU is done with them, a frame or two later. Without the feature, or while
// every readback buffer is still waiting, passes are encoded untouched.
import timingsLib from "./timings.js";

const { passDurations, smoothTimings } = timingsLib;
const PAIRS = 64;
const READBACKS = 3;

export class GpuTimer {
  constructor(device, enabled) {
    this.enabled = Boolean(enabled);
    this.timings = null;
    this.labels = null;
    if (!this.enabled) return;
    this.querySet = device.createQuerySet({ label: "timer", type: "timestamp", count: PAIRS * 2 });
    this.resolveBuffer = device.createBuffer({ label: "timer resolve", size: PAIRS * 16, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
    this.readbacks = Array.from({ length: READBACKS }, (_, index) => ({
      buffer: device.createBuffer({ label: `timer readback ${index}`, size: PAIRS * 16, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }),
      busy: false,
    }));
  }

  // Starts a frame: stamps are taken only if a readback buffer is free.
  begin() {
    this.labels = this.enabled && this.readbacks.some((readback) => !readback.busy) ? [] : null;
  }

  // The encoder, as a pass labelled `label` should use it: its render and
  // compute passes stamp their start and end while pairs are left.
  wrap(encoder, label) {
    if (!this.labels) return encoder;
    const stamp = (descriptor = {}) => {
      if (this.labels.length >= PAIRS) return descriptor;
      const pair = this.labels.push(label) - 1;
      return { ...descriptor, timestampWrites: { querySet: this.querySet, beginningOfPassWriteIndex: pair * 2, endOfPassWriteIndex: pair * 2 + 1 } };
    };
    return new Proxy(encoder, {
      get(target, property) {
        if (property === "beginRenderPass") return (descriptor) => target.beginRenderPass(stamp(descriptor));
        if (property === "beginComputePass") return (descriptor) => target.beginComputePass(stamp(descriptor));
        const value = target[property];
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
  }

  // After the frame's passes, before finish(): resolve its stamps.
  resolve(encoder) {
    if (!this.labels?.length) return;
    const readback = this.readbacks.find((candidate) => !candidate.busy);
    const bytes = this.labels.length * 16;
    encoder.resolveQuerySet(this.querySet, 0, this.labels.length * 2, this.resolveBuffer, 0);
    encoder.copyBufferToBuffer(this.resolveBuffer, 0, readback.buffer, 0, bytes);
    readback.busy = true;
    this.pending = { readback, labels: this.labels, bytes };
  }

  // After submit: read the stamps once the GPU has written them.
  collect() {
    const pending = this.pending;
    if (!pending) return;
    this.pending = null;
    const { readback, labels, bytes } = pending;
    readback.buffer.mapAsync(GPUMapMode.READ, 0, bytes).then(() => {
      if (this.disposed) return;
      const ticks = new BigInt64Array(readback.buffer.getMappedRange(0, bytes).slice(0));
      readback.buffer.unmap();
      readback.busy = false;
      this.timings = smoothTimings(this.timings, passDurations(labels, ticks));
    }).catch(() => {
      // The device went away; the engine reports that itself.
    });
  }

  dispose() {
    this.disposed = true;
    if (!this.enabled) return;
    this.querySet.destroy();
    this.resolveBuffer.destroy();
    for (const readback of this.readbacks) readback.buffer.destroy();
  }
}
