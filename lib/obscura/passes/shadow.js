// The sun's shadow map, fitted to the scene as the sun sees it. The studio
// is enclosed and the sun low, so one 4096 x 2048 map covers every room at
// under a centimetre a texel, and it serves the GI rays as well as the
// camera. It is redrawn only when the sun turns or a moving caster moves.
import { DEPTH_FORMAT, drawList, warmVariants } from "./gbuffer.js";
import { SKIN_LAYOUT, VERTEX_LAYOUT } from "../resources.js";

const SIZE = [4096, 2048];

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const normalize = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

// Column-major view-projection for a sun along `direction` (pointing toward
// the sun) covering `receivers` (a box) and anything between it and the sun
// in `casters` (spheres: [x, y, z, r]). Depth runs 0 (sunward) to 1.
export function fitSunShadow(direction, receivers, casters, size = SIZE) {
  const f = normalize(direction.map((v) => -v));
  const up = Math.abs(f[1]) > 0.99 ? [0, 0, 1] : [0, 1, 0];
  const r = normalize(cross(f, up));
  const u = cross(r, f);
  const corners = [];
  for (const x of [receivers.min[0], receivers.max[0]]) {
    for (const y of [receivers.min[1], receivers.max[1]]) {
      for (const z of [receivers.min[2], receivers.max[2]]) corners.push([x, y, z]);
    }
  }
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const p of corners) {
    const lx = dot(p, r), ly = dot(p, u), lz = dot(p, f);
    x0 = Math.min(x0, lx); x1 = Math.max(x1, lx);
    y0 = Math.min(y0, ly); y1 = Math.max(y1, ly);
    z0 = Math.min(z0, lz); z1 = Math.max(z1, lz);
  }
  for (const [cx, cy, cz, radius] of casters) {
    const lx = cx * r[0] + cy * r[1] + cz * r[2];
    const ly = cx * u[0] + cy * u[1] + cz * u[2];
    // A caster matters only if its shadow can land on the receivers.
    if (lx + radius < x0 || lx - radius > x1 || ly + radius < y0 || ly - radius > y1) continue;
    z0 = Math.min(z0, cx * f[0] + cy * f[1] + cz * f[2] - radius);
  }
  const margin = 0.05;
  x0 -= margin; x1 += margin; y0 -= margin; y1 += margin; z0 -= margin; z1 += margin;
  const ax = 2 / (x1 - x0), ay = 2 / (y1 - y0), az = 1 / (z1 - z0);
  const m = new Float32Array(16);
  m[0] = ax * r[0]; m[4] = ax * r[1]; m[8] = ax * r[2]; m[12] = -ax * x0 - 1;
  m[1] = ay * u[0]; m[5] = ay * u[1]; m[9] = ay * u[2]; m[13] = -ay * y0 - 1;
  m[2] = az * f[0]; m[6] = az * f[1]; m[10] = az * f[2]; m[14] = -az * z0;
  m[15] = 1;
  const width = x1 - x0, height = y1 - y0;
  return { matrix: m, width, height, depth: z1 - z0, texel: Math.max(width / size[0], height / size[1]) };
}

export class ShadowPass {
  constructor(device, module, meshLayout, materialLayout) {
    this.device = device;
    this.module = module;
    this.plainLayout = device.createPipelineLayout({ bindGroupLayouts: [meshLayout] });
    this.alphaLayout = device.createPipelineLayout({ bindGroupLayouts: [meshLayout, materialLayout] });
    this.pipelines = new Map();
    this.texture = device.createTexture({ size: SIZE, format: DEPTH_FORMAT, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING, label: "sun shadow" });
    this.view = this.texture.createView();
    this.sampler = device.createSampler({ compare: "less", minFilter: "linear", magFilter: "linear" });
    this.signature = "";
    this.fit = null;
  }

  // Both faces cast whatever the material's culling, so the variants are
  // skinned x alpha-tested x winding.
  descriptor({ skinned, alpha, frontFace }) {
    return {
      label: `shadow ${skinned}:${alpha}:${frontFace}`,
      layout: alpha ? this.alphaLayout : this.plainLayout,
      vertex: {
        module: this.module,
        entryPoint: skinned ? "vs_shadow_skinned" : "vs_shadow_static",
        buffers: skinned ? [VERTEX_LAYOUT, SKIN_LAYOUT] : [VERTEX_LAYOUT],
      },
      fragment: alpha ? { module: this.module, entryPoint: "fs_shadow_alpha", targets: [] } : undefined,
      // Both faces cast: thin parts (shades, leaves) have no back to rely on.
      primitive: { topology: "triangle-list", cullMode: "none", frontFace },
      depthStencil: { format: DEPTH_FORMAT, depthWriteEnabled: true, depthCompare: "less", depthBias: 2, depthBiasSlopeScale: 1.5 },
    };
  }

  pipeline({ skinned, alpha, frontFace }) {
    const variant = { skinned, alpha, frontFace };
    const key = Object.values(variant).join(":");
    let pipeline = this.pipelines.get(key);
    if (!pipeline) {
      pipeline = this.device.createRenderPipeline(this.descriptor(variant));
      this.pipelines.set(key, pipeline);
    }
    return pipeline;
  }

  // Every variant, compiled asynchronously before the first frame.
  warm() {
    const variants = [false, true].flatMap((skinned) => [false, true].flatMap((alpha) => ["ccw", "cw"].map((frontFace) => ({ skinned, alpha, frontFace }))));
    return warmVariants(this.device, this.pipelines, variants, (variant) => this.descriptor(variant));
  }

  // Whether the map must be redrawn: the sun moved, or a moving caster did.
  update(direction, receivers, casters, isStatic) {
    const parts = [direction.map((v) => v.toFixed(5)).join(",")];
    for (const draw of casters) {
      if (isStatic(draw.object)) continue;
      const e = draw.object.matrixWorld.elements;
      parts.push(`${draw.object.id}:${(e[12] + e[13] * 3 + e[14] * 7 + e[0] + e[5] * 2 + e[10] * 5 + e[8] * 11).toFixed(4)}`);
    }
    parts.push(casters.length);
    const signature = parts.join("|");
    const dirty = signature !== this.signature || !this.fit;
    if (!this.fit || parts[0] !== this.signature.split("|")[0]) {
      const spheres = casters.map((draw) => {
        const sphere = draw.object.geometry.boundingSphere.clone().applyMatrix4(draw.object.matrixWorld);
        return [sphere.center.x, sphere.center.y, sphere.center.z, sphere.radius];
      });
      this.fit = fitSunShadow(direction, receivers, spheres);
    }
    this.signature = signature;
    return dirty;
  }

  encode(encoder, casters, meshBindGroup, resources) {
    const pass = encoder.beginRenderPass({
      label: "sun shadow",
      colorAttachments: [],
      depthStencilAttachment: { view: this.view, depthLoadOp: "clear", depthStoreOp: "store", depthClearValue: 1 },
    });
    pass.setBindGroup(0, meshBindGroup);
    const plain = casters.filter((draw) => !draw.alpha);
    const alpha = casters.filter((draw) => draw.alpha);
    drawList(pass, plain, (draw) => this.pipeline(draw), resources, false);
    drawList(pass, alpha, (draw) => this.pipeline(draw), resources, true);
    pass.end();
  }
}
