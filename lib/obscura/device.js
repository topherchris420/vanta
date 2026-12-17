// The GPU, the canvas, and what happens when either goes away.
//
// Obscura asks for a high-performance adapter and the few optional features
// it can use. The canvas is configured for HDR (rgba16float, extended tone
// mapping) when the display can show it, otherwise 8-bit. Validation errors
// and device loss are reported, never thrown into the page's frame loop.

const OPTIONAL_FEATURES = ["timestamp-query", "float32-filterable", "rg11b10ufloat-renderable"];

export async function openDevice({ canvas, hdr = false, onError } = {}) {
  if (!navigator.gpu) throw new Error("WebGPU is not available.");
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
  if (!adapter) throw new Error("No WebGPU adapter.");
  const features = OPTIONAL_FEATURES.filter((feature) => adapter.features.has(feature));
  const limits = {};
  // The BVH and triangle records are large storage buffers.
  for (const name of ["maxStorageBufferBindingSize", "maxBufferSize"]) {
    limits[name] = Math.min(adapter.limits[name], 512 * 1024 * 1024);
  }
  limits.maxStorageBuffersPerShaderStage = Math.min(adapter.limits.maxStorageBuffersPerShaderStage, 10);
  const device = await adapter.requestDevice({ requiredFeatures: features, requiredLimits: limits });
  device.addEventListener("uncapturederror", (event) => onError?.(event.error));

  const context = canvas.getContext("webgpu");
  if (!context) throw new Error("No WebGPU canvas context.");
  const preferred = navigator.gpu.getPreferredCanvasFormat();
  let format = preferred;
  let extended = false;
  if (hdr) {
    try {
      context.configure({ device, format: "rgba16float", alphaMode: "opaque", toneMapping: { mode: "extended" } });
      format = "rgba16float";
      extended = true;
    } catch {
      extended = false;
    }
  }
  if (!extended) context.configure({ device, format: preferred, alphaMode: "opaque" });

  return { adapter, device, context, format, hdr: extended, features: new Set(features) };
}

// Run `create` inside a validation scope and reject with the first error,
// so a broken pipeline fails the engine's start instead of a later frame.
export async function validated(device, create) {
  device.pushErrorScope("validation");
  device.pushErrorScope("internal");
  device.pushErrorScope("out-of-memory");
  let value;
  let thrown = null;
  try {
    value = await create();
  } catch (error) {
    thrown = error;
  }
  const errors = (await Promise.all([device.popErrorScope(), device.popErrorScope(), device.popErrorScope()])).filter(Boolean);
  if (thrown) throw thrown;
  if (errors.length) throw new Error(errors.map((error) => error.message).join("\n"));
  return value;
}

// Compile a WGSL program, rejecting with the compiler's messages on error.
export async function compile(device, program, label) {
  const module = device.createShaderModule({ code: program.code, label });
  const info = await module.getCompilationInfo();
  const errors = info.messages.filter((message) => message.type === "error");
  if (errors.length) {
    const lines = program.code.split("\n");
    const detail = errors.map((message) => `${label}:${message.lineNum}:${message.linePos} ${message.message}\n  ${lines[message.lineNum - 1] ?? ""}`);
    throw new Error(detail.join("\n"));
  }
  return module;
}
