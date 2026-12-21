// Draws every opaque native surface into the G-buffer (see shaders/gbuffer.js
// for what each target holds) with reversed-Z depth.
import { SKIN_LAYOUT, VERTEX_LAYOUT } from "../resources.js";

export const GBUFFER_FORMATS = ["rgba8unorm-srgb", "rgba16float", "rgba16float", "rgba16float"];
export const DEPTH_FORMAT = "depth32float";

export class GBufferPass {
  constructor(device, module, meshLayout, materialLayout) {
    this.device = device;
    this.module = module;
    this.layout = device.createPipelineLayout({ bindGroupLayouts: [meshLayout, materialLayout] });
    this.pipelines = new Map();
    this.targets = null;
  }

  descriptor({ skinned, cull, frontFace, interior }) {
    return {
      label: `gbuffer ${skinned}:${cull}:${frontFace}:${interior}`,
      layout: this.layout,
      vertex: {
        module: this.module,
        entryPoint: skinned ? "vs_skinned" : "vs_static",
        buffers: skinned ? [VERTEX_LAYOUT, SKIN_LAYOUT] : [VERTEX_LAYOUT],
      },
      fragment: {
        module: this.module,
        entryPoint: "fs_main",
        targets: GBUFFER_FORMATS.map((format) => ({ format })),
        // A window's room behind its glass (shaders/interior.js): compiled
        // into window materials' pipelines only.
        constants: { INTERIOR: interior ? 1 : 0 },
      },
      primitive: { topology: "triangle-list", cullMode: cull, frontFace },
      depthStencil: { format: DEPTH_FORMAT, depthWriteEnabled: true, depthCompare: "greater" },
    };
  }

  pipeline({ skinned, cull, frontFace, material }) {
    const interior = Boolean(material?.userData?.interior);
    const key = `${skinned}:${cull}:${frontFace}:${interior}`;
    let pipeline = this.pipelines.get(key);
    if (!pipeline) {
      pipeline = this.device.createRenderPipeline(this.descriptor({ skinned, cull, frontFace, interior }));
      this.pipelines.set(key, pipeline);
    }
    return pipeline;
  }

  // Every pipeline variant the scene can ask for, compiled before the first
  // frame and off the GPU process's main thread, so the page keeps drawing.
  warm() {
    return warmVariants(this.device, this.pipelines, gbufferVariants(), (variant) => this.descriptor(variant));
  }

  resize(width, height) {
    this.targets?.textures.forEach((texture) => texture.destroy());
    const usage = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING;
    const textures = GBUFFER_FORMATS.map((format, i) => this.device.createTexture({ size: [width, height], format, usage, label: `gbuffer ${i}` }));
    const depth = this.device.createTexture({ size: [width, height], format: DEPTH_FORMAT, usage, label: "depth" });
    textures.push(depth);
    this.targets = {
      textures,
      views: textures.map((texture) => texture.createView()),
      width,
      height,
    };
  }

  get albedo() { return this.targets.views[0]; }
  get normal() { return this.targets.views[1]; }
  get emissive() { return this.targets.views[2]; }
  get motion() { return this.targets.views[3]; }
  get depth() { return this.targets.views[4]; }

  encode(encoder, draws, meshBindGroup, resources) {
    const pass = encoder.beginRenderPass({
      label: "gbuffer",
      colorAttachments: this.targets.views.slice(0, 4).map((view) => ({ view, loadOp: "clear", storeOp: "store", clearValue: [0, 0, 0, 0] })),
      depthStencilAttachment: { view: this.depth, depthLoadOp: "clear", depthStoreOp: "store", depthClearValue: 0 },
    });
    pass.setBindGroup(0, meshBindGroup);
    drawList(pass, draws, (draw) => this.pipeline(draw), resources, true);
    pass.end();
  }
}

// Windows are never skinned.
const gbufferVariants = () =>
  [false, true].flatMap((skinned) =>
    ["back", "front", "none"].flatMap((cull) =>
      ["ccw", "cw"].flatMap((frontFace) => (skinned ? [false] : [false, true]).map((interior) => ({ skinned, cull, frontFace, interior })))
    )
  );

// Compiles each variant asynchronously into `pipelines`, keyed as the pass
// keys it at draw time.
export function warmVariants(device, pipelines, variants, descriptor, key = (v) => Object.values(v).join(":")) {
  return Promise.all(variants.map(async (variant) => {
    pipelines.set(key(variant), await device.createRenderPipelineAsync(descriptor(variant)));
  }));
}

// Shared by the G-buffer and the shadow pass: sort by pipeline and
// material, then issue indexed or plain draws with the object as instance.
export function drawList(pass, draws, pipelineFor, resources, bindMaterials) {
  const sorted = [...draws].sort((a, b) =>
    a.skinned - b.skinned || a.cull.localeCompare(b.cull) || a.frontFace.localeCompare(b.frontFace) || a.materialIndex - b.materialIndex
  );
  let currentPipeline = null;
  let currentMaterial = -1;
  let currentGeometry = null;
  for (const draw of sorted) {
    const pipeline = pipelineFor(draw);
    if (!pipeline) continue;
    if (pipeline !== currentPipeline) {
      pass.setPipeline(pipeline);
      currentPipeline = pipeline;
      currentMaterial = -1;
      currentGeometry = null;
    }
    if (bindMaterials && draw.materialIndex !== currentMaterial) {
      const group = resources.bindGroupFor(draw.material);
      if (!group) continue;
      pass.setBindGroup(1, group);
      currentMaterial = draw.materialIndex;
    }
    if (draw.geometry !== currentGeometry) {
      pass.setVertexBuffer(0, draw.geometry.vertex);
      if (draw.skinned) pass.setVertexBuffer(1, draw.geometry.skin);
      if (draw.geometry.index) pass.setIndexBuffer(draw.geometry.index, draw.geometry.indexFormat);
      currentGeometry = draw.geometry;
    }
    if (draw.geometry.index) pass.drawIndexed(draw.count, 1, draw.start, 0, draw.objectIndex);
    else pass.draw(draw.count, 1, draw.start, draw.objectIndex);
  }
}
